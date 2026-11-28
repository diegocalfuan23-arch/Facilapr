import { and, asc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiConfigs, siiDocumentos } from "@/lib/db/schema";
import { descifrarSii } from "@/lib/sii/seguridad";
import { abrirCertificado } from "@/lib/sii/dte/certificado";
import { armarSobre } from "@/lib/sii/dte/sobre";
import { consultarEnvio, enviarSobre, pedirToken, type Ambiente, type EstadoEnvio } from "@/lib/sii/conexion";

/**
 * Mandar las boletas firmadas al SII y recoger su respuesta. Por ahora solo al ambiente de pruebas: pasar a
 * producción necesita la resolución del comité.
 */
const AMBIENTE: Ambiente = "certificacion";

/** El SII recomienda 50 boletas por envío. */
const POR_ENVIO = 50;
/** Cuántos envíos se consultan de una vez. */
const POR_CONSULTA = 20;
/** Una boleta «enviando» por más de esto quedó de una petición cortada: se puede volver a tomar. */
const ABANDONO = 5 * 60_000;

/** El certificado abierto y el token, o por qué no se puede. */
async function conectar(aprId: string) {
  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, aprId) });
  if (!config?.rutEmisor) return { ok: false as const, error: "Completa los datos del emisor." };
  if (!config.certificado || !config.certificadoClave) return { ok: false as const, error: "Falta el certificado digital." };
  const certificado = abrirCertificado(Buffer.from(descifrarSii(config.certificado), "base64"), descifrarSii(config.certificadoClave));
  if (!certificado.ok) return certificado;
  if (!certificado.vigente) return { ok: false as const, error: "El certificado digital no está vigente." };
  const token = await pedirToken(AMBIENTE, certificado.firmante);
  if (!token.ok) return token;
  return { ok: true as const, config, rutEmisor: config.rutEmisor, certificado, token: token.token };
}

export type ResultadoEnvio = { ok: true; enviadas: number; quedan: number } | { ok: false; error: string };

export async function enviarPendientes(aprId: string): Promise<ResultadoEnvio> {
  // Sin la fecha que el SII entrega al inscribirse no hay nada válido que mandar: así no sale un envío con un RUT inventado.
  const inscrito = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, aprId), columns: { resolucionFecha: true } });
  const resolucionFecha = inscrito?.resolucionFecha;
  if (!resolucionFecha) return { ok: false, error: "Falta la fecha de resolución que entrega el SII (en Datos del emisor)." };
  const c = await conectar(aprId);
  if (!c.ok) return c;
  const rutEnvia = c.certificado.rut ?? c.config.representanteRut;
  if (!rutEnvia) return { ok: false, error: "Falta el RUT del dueño del certificado." };

  const libres = () =>
    and(
      eq(siiDocumentos.aprId, aprId),
      or(eq(siiDocumentos.estado, "FIRMADA"), and(eq(siiDocumentos.estado, "ENVIANDO"), lt(siiDocumentos.updatedAt, new Date(Date.now() - ABANDONO))))
    );
  const candidatas = await db
    .select({ id: siiDocumentos.id })
    .from(siiDocumentos)
    .where(libres())
    .orderBy(asc(siiDocumentos.tipo), asc(siiDocumentos.folio))
    .limit(POR_ENVIO);
  if (candidatas.length === 0) return { ok: false, error: "No hay boletas por enviar." };

  // Se marcan antes de mandarlas: si dos personas envían a la vez, cada boleta sale una sola vez.
  const tomadas = await db
    .update(siiDocumentos)
    .set({ estado: "ENVIANDO", intentos: sql`${siiDocumentos.intentos} + 1`, updatedAt: new Date() })
    .where(and(libres(), inArray(siiDocumentos.id, candidatas.map((d) => d.id))))
    .returning();
  if (tomadas.length === 0) return { ok: false, error: "Otra persona las está enviando." };
  tomadas.sort((a, b) => a.tipo - b.tipo || a.folio - b.folio);
  const estas = inArray(siiDocumentos.id, tomadas.map((d) => d.id));

  const devolver = async (error: string) => {
    await db.update(siiDocumentos).set({ estado: "FIRMADA", error, updatedAt: new Date() }).where(estas);
    return { ok: false as const, error };
  };

  let sobre: ReturnType<typeof armarSobre>;
  try {
    sobre = armarSobre(
      tomadas.map((d) => ({ id: `T${d.tipo}F${d.folio}`, tipo: d.tipo as 39 | 41, folio: d.folio, total: d.monto, xml: d.xml, timbre: "" })),
      {
        rutEmisor: c.rutEmisor,
        rutEnvia,
        resolucion: { fecha: resolucionFecha, numero: c.config.resolucionNumero ?? 0 },
        firmante: c.certificado.firmante,
      }
    );
  } catch (e) {
    return devolver(e instanceof Error ? e.message : "No se pudo armar el envío.");
  }

  const respuesta = await enviarSobre(AMBIENTE, c.token, {
    rutEnvia,
    rutEmisor: c.rutEmisor,
    bytes: sobre.bytes,
    nombre: `boletas-${tomadas[0].tipo}-${tomadas[0].folio}.xml`,
  });
  if (!respuesta.ok) return devolver(respuesta.error);

  await db.update(siiDocumentos).set({ estado: "ENVIADA", trackId: respuesta.trackId, error: null, updatedAt: new Date() }).where(estas);
  const [{ quedan }] = await db.select({ quedan: sql<number>`count(*)::int` }).from(siiDocumentos).where(libres());
  return { ok: true, enviadas: tomadas.length, quedan };
}

/** El SII todavía está revisando el sobre. */
const EN_PROCESO = new Set(["REC", "SOK", "CRT", "FOK", "PRD"]);
/** El sobre se procesó y cada boleta tiene su resultado. */
const PROCESADO = new Set(["EPR", "RPR"]);

type Detalle = NonNullable<EstadoEnvio["detalle_rep_rech"]>[number];

const explicar = (d: Detalle) =>
  [d.descripcion, ...(d.error ?? []).map((e) => [e.descripcion, e.detalle].filter(Boolean).join(" "))].filter(Boolean).join(" · ").slice(0, 500);

/** En qué queda una boleta según la respuesta de su envío; null si todavía no se sabe. */
export function resultadoDe(r: EstadoEnvio, tipo: number, folio: number): { estado: "ACEPTADA" | "RECHAZADA"; error: string | null } | null {
  if (EN_PROCESO.has(r.estado)) return null;
  const detalles = r.detalle_rep_rech ?? [];
  if (!PROCESADO.has(r.estado)) {
    // Se rechazó el sobre entero: ninguna boleta quedó recibida.
    const motivo = detalles.map(explicar).filter(Boolean).join(" · ");
    return { estado: "RECHAZADA", error: `Envío rechazado (${r.estado})${motivo ? `: ${motivo}` : ""}`.slice(0, 500) };
  }
  const propio = detalles.find((d) => d.tipo === tipo && d.folio === folio);
  if (propio) {
    if (propio.estado === "RCH") return { estado: "RECHAZADA", error: explicar(propio) || "Rechazada" };
    return { estado: "ACEPTADA", error: propio.estado === "DOK" ? null : explicar(propio) || "Aceptada con reparos" };
  }
  // No viene nombrada: se da por aceptada solo si todas las rechazadas de su tipo sí vienen nombradas.
  const cuenta = r.estadistica?.find((e) => e.tipo === tipo);
  const nombradas = detalles.filter((d) => d.tipo === tipo && d.estado === "RCH").length;
  return cuenta && cuenta.rechazados <= nombradas ? { estado: "ACEPTADA", error: null } : null;
}

export type ResultadoConsulta = { ok: true; aceptadas: number; rechazadas: number; enProceso: number } | { ok: false; error: string };

export async function consultarEnvios(aprId: string): Promise<ResultadoConsulta> {
  const enviadas = await db
    .select({ id: siiDocumentos.id, tipo: siiDocumentos.tipo, folio: siiDocumentos.folio, trackId: siiDocumentos.trackId })
    .from(siiDocumentos)
    .where(and(eq(siiDocumentos.aprId, aprId), eq(siiDocumentos.estado, "ENVIADA")))
    .orderBy(asc(siiDocumentos.updatedAt));
  const envios = [...new Set(enviadas.flatMap((d) => (d.trackId ? [d.trackId] : [])))].slice(0, POR_CONSULTA);
  if (envios.length === 0) return { ok: false, error: "No hay envíos esperando respuesta." };

  const c = await conectar(aprId);
  if (!c.ok) return c;

  let aceptadas = 0;
  let rechazadas = 0;
  for (const trackId of envios) {
    const r = await consultarEnvio(AMBIENTE, c.token, c.rutEmisor, trackId);
    if (!r.ok) return r;
    for (const d of enviadas.filter((x) => x.trackId === trackId)) {
      const nuevo = resultadoDe(r.respuesta, d.tipo, d.folio);
      if (!nuevo) continue;
      await db
        .update(siiDocumentos)
        .set({ ...nuevo, updatedAt: new Date() })
        .where(and(eq(siiDocumentos.id, d.id), eq(siiDocumentos.estado, "ENVIADA")));
      if (nuevo.estado === "ACEPTADA") aceptadas++;
      else rechazadas++;
    }
  }
  return { ok: true, aceptadas, rechazadas, enProceso: enviadas.length - aceptadas - rechazadas };
}
