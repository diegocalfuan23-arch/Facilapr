import { and, asc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiConfigs, siiDocumentos } from "@/lib/db/schema";
import { descifrarSii } from "@/lib/sii/seguridad";
import { abrirCertificado } from "@/lib/sii/dte/certificado";
import { armarSobreDte } from "@/lib/sii/dte/sobre-dte";
import { ambienteDe } from "@/lib/sii/conexion";
import { consultarEnvioDte, enviarSobreDte, pedirTokenDte } from "@/lib/sii/conexion-dte";
import type { FotoFactura } from "@/lib/sii/factura-emision";

/**
 * Mandar al SII las facturas y notas firmadas (canal de factura electrónica) y recoger su respuesta. Cada documento va en
 * su propio sobre: así la respuesta del SII se asigna sin dudas a un solo documento. No hay reintento automático: lo
 * decide quien aprieta «Enviar».
 */

const TIPOS = [33, 34, 56, 61];
/** Cuántos documentos se mandan por pasada. */
const POR_PASADA = 10;
/** Un documento «enviando» por más de esto quedó de una petición cortada. */
const ABANDONO = 5 * 60_000;

async function conectar(aprId: string) {
  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, aprId) });
  if (!config?.rutEmisor) return { ok: false as const, error: "Completa los datos del emisor." };
  if (!config.certificado || !config.certificadoClave) return { ok: false as const, error: "Falta el certificado digital." };
  // En el ambiente de pruebas la carátula lleva la resolución fija del SII para certificarse (22-08-2014, número 0). En producción,
  // la que el SII entregó al comité.
  const ambiente = ambienteDe(config.ambiente);
  const resolucion = ambiente === "certificacion" ? { fecha: "2014-08-22", numero: 0 } : { fecha: config.resolucionFecha ?? "", numero: config.resolucionNumero ?? 0 };
  if (!resolucion.fecha) return { ok: false as const, error: "Falta la fecha de resolución que entrega el SII (en Datos del emisor)." };
  const certificado = abrirCertificado(Buffer.from(descifrarSii(config.certificado), "base64"), descifrarSii(config.certificadoClave));
  if (!certificado.ok) return certificado;
  if (!certificado.vigente) return { ok: false as const, error: "El certificado digital no está vigente." };
  const rutEnvia = certificado.rut ?? config.representanteRut;
  if (!rutEnvia) return { ok: false as const, error: "Falta el RUT del dueño del certificado." };
  const token = await pedirTokenDte(ambiente, certificado.firmante);
  if (!token.ok) return token;
  return { ok: true as const, config, ambiente, rutEmisor: config.rutEmisor, rutEnvia, certificado, token: token.token, resolucion };
}

export type ResultadoEnvioDte = { ok: true; enviadas: number; quedan: number } | { ok: false; error: string };

/**
 * Manda las facturas y notas sin enviar. Con `juntas`, todas van en un solo sobre (el set de pruebas se envía así); si no,
 * cada documento va en el suyo.
 */
export async function enviarFacturasPendientes(aprId: string, { solo, juntas }: { solo?: string[]; juntas?: boolean } = {}): Promise<ResultadoEnvioDte> {
  const actual = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, aprId), columns: { ambiente: true } });
  const ambiente = ambienteDe(actual?.ambiente);
  const libres = () =>
    and(
      eq(siiDocumentos.aprId, aprId),
      eq(siiDocumentos.ambiente, ambiente),
      inArray(siiDocumentos.tipo, TIPOS),
      solo ? inArray(siiDocumentos.id, solo) : undefined,
      or(eq(siiDocumentos.estado, "FIRMADA"), and(eq(siiDocumentos.estado, "ENVIANDO"), lt(siiDocumentos.updatedAt, new Date(Date.now() - ABANDONO))))
    );
  const candidatos = await db.select({ id: siiDocumentos.id }).from(siiDocumentos).where(libres()).orderBy(asc(siiDocumentos.tipo), asc(siiDocumentos.folio)).limit(juntas ? 500 : POR_PASADA);
  if (candidatos.length === 0) return { ok: false, error: "No hay facturas por enviar." };

  const c = await conectar(aprId);
  if (!c.ok) {
    await db
      .update(siiDocumentos)
      .set({ intentos: sql`${siiDocumentos.intentos} + 1`, error: c.error, updatedAt: new Date() })
      .where(and(libres(), inArray(siiDocumentos.id, candidatos.map((d) => d.id))));
    return { ok: false, error: c.error };
  }

  // Se marcan antes de mandarlas: si dos personas envían a la vez, cada documento sale una sola vez.
  const tomados = await db
    .update(siiDocumentos)
    .set({ estado: "ENVIANDO", intentos: sql`${siiDocumentos.intentos} + 1`, updatedAt: new Date() })
    .where(and(libres(), inArray(siiDocumentos.id, candidatos.map((d) => d.id))))
    .returning();
  if (tomados.length === 0) return { ok: false, error: "Otra persona las está enviando." };

  if (juntas) {
    // En el orden en que se pidieron (los casos del set van en su orden).
    const orden = new Map((solo ?? []).map((id, n) => [id, n]));
    tomados.sort((a, b) => (orden.get(a.id) ?? 0) - (orden.get(b.id) ?? 0) || a.tipo - b.tipo || a.folio - b.folio);
    const devolverTodas = async (error: string) => {
      await db.update(siiDocumentos).set({ estado: "FIRMADA", error, updatedAt: new Date() }).where(and(inArray(siiDocumentos.id, tomados.map((d) => d.id)), eq(siiDocumentos.estado, "ENVIANDO")));
      return { ok: false as const, error };
    };
    try {
      const sobre = armarSobreDte(
        tomados.map((d) => ({ id: `T${d.tipo}F${d.folio}`, tipo: d.tipo as 33 | 34 | 56 | 61, folio: d.folio, total: d.monto, xml: d.xml, timbre: "" })),
        { rutEmisor: c.rutEmisor, rutEnvia: c.rutEnvia, resolucion: c.resolucion, firmante: c.certificado.firmante }
      );
      const r = await enviarSobreDte(c.ambiente, c.token, { rutEnvia: c.rutEnvia, rutEmisor: c.rutEmisor, bytes: sobre.bytes, nombre: "set-facturas.xml" });
      if (!r.ok) return devolverTodas(r.error);
      await db.update(siiDocumentos).set({ estado: "ENVIADA", trackId: r.trackId, error: null, updatedAt: new Date() }).where(inArray(siiDocumentos.id, tomados.map((d) => d.id)));
      return { ok: true, enviadas: tomados.length, quedan: 0 };
    } catch (e) {
      return devolverTodas(e instanceof Error ? e.message : "No se pudo armar el envío.");
    }
  }

  let enviadas = 0;
  let ultimoError: string | null = null;
  for (const d of tomados) {
    const devolver = (error: string) => db.update(siiDocumentos).set({ estado: "FIRMADA", error, updatedAt: new Date() }).where(and(eq(siiDocumentos.id, d.id), eq(siiDocumentos.estado, "ENVIANDO")));
    try {
      const foto = d.datos as FotoFactura;
      const sobre = armarSobreDte([{ id: `T${d.tipo}F${d.folio}`, tipo: d.tipo as 33 | 34 | 56 | 61, folio: d.folio, total: d.monto, xml: d.xml, timbre: "" }], {
        rutEmisor: c.rutEmisor,
        rutEnvia: c.rutEnvia,
        resolucion: c.resolucion,
        firmante: c.certificado.firmante,
      });
      const r = await enviarSobreDte(c.ambiente, c.token, { rutEnvia: c.rutEnvia, rutEmisor: c.rutEmisor, bytes: sobre.bytes, nombre: `dte-${d.tipo}-${d.folio}.xml` });
      if (!r.ok) {
        ultimoError = r.error;
        await devolver(r.error);
        continue;
      }
      await db.update(siiDocumentos).set({ estado: "ENVIADA", trackId: r.trackId, error: null, updatedAt: new Date() }).where(eq(siiDocumentos.id, d.id));
      enviadas++;
    } catch (e) {
      ultimoError = e instanceof Error ? e.message : "No se pudo armar el envío.";
      await devolver(ultimoError);
    }
  }
  const [{ quedan }] = await db.select({ quedan: sql<number>`count(*)::int` }).from(siiDocumentos).where(libres());
  if (enviadas === 0 && ultimoError) return { ok: false, error: ultimoError };
  return { ok: true, enviadas, quedan };
}

export type ResultadoConsultaDte =
  | { ok: true; aceptadas: number; rechazadas: number; enProceso: number; crudo: string[] }
  | { ok: false; error: string };

/** Pregunta al SII por lo enviado y actualiza cada documento. Una nota de crédito aceptada anula el documento que corrige. */
export async function consultarFacturas(aprId: string): Promise<ResultadoConsultaDte> {
  const actual = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, aprId), columns: { ambiente: true } });
  const ambiente = ambienteDe(actual?.ambiente);
  const enviados = await db
    .select()
    .from(siiDocumentos)
    .where(and(eq(siiDocumentos.aprId, aprId), eq(siiDocumentos.ambiente, ambiente), inArray(siiDocumentos.tipo, TIPOS), eq(siiDocumentos.estado, "ENVIADA")))
    .orderBy(asc(siiDocumentos.updatedAt))
    .limit(20);
  if (enviados.length === 0) return { ok: false, error: "No hay envíos esperando respuesta." };

  const c = await conectar(aprId);
  if (!c.ok) return c;

  let aceptadas = 0;
  let rechazadas = 0;
  const crudo: string[] = [];
  // Varios documentos pueden ir en el mismo envío (el set de pruebas): se pregunta una vez por envío.
  const envios = [...new Set(enviados.flatMap((d) => (d.trackId ? [d.trackId] : [])))];
  for (const trackId of envios) {
    const r = await consultarEnvioDte(c.ambiente, c.token, c.rutEmisor, trackId);
    if (!r.ok) return r;
    const { estado, glosa, resultado, detalle } = r.respuesta;
    const suyos = enviados.filter((d) => d.trackId === trackId);
    crudo.push(`Envío ${trackId} · ${estado}${glosa ? ` (${glosa})` : ""}${detalle.length ? ` · ${detalle.map((x) => `tipo ${x.tipo}: ${x.aceptados} aceptadas, ${x.rechazados} rechazadas, ${x.reparos} reparos`).join("; ")}` : ""} · ${suyos.length} ${suyos.length === 1 ? "documento" : "documentos"}`);
    if (resultado === "en-proceso" || resultado === "desconocido") continue;
    for (const d of suyos) {
      // El SII cuenta por tipo de documento: si el tipo trae rechazos, sus documentos se marcan rechazados.
      const rechazado = resultado === "rechazado" && (detalle.length === 0 || detalle.some((x) => x.tipo === d.tipo && x.rechazados > 0) || !detalle.some((x) => x.rechazados > 0));
      if (!rechazado) {
        await db.update(siiDocumentos).set({ estado: "ACEPTADA", error: null, updatedAt: new Date() }).where(and(eq(siiDocumentos.id, d.id), eq(siiDocumentos.estado, "ENVIADA")));
        aceptadas++;
        // Una nota de crédito aceptada deja anulado el documento que corrige, y se anota su folio.
        const anulaId = (d.datos as FotoFactura).anulaId;
        if (d.tipo === 61 && anulaId)
          await db.update(siiDocumentos).set({ estado: "ANULADA", notaCredito: d.folio, updatedAt: new Date() }).where(and(eq(siiDocumentos.id, anulaId), eq(siiDocumentos.aprId, aprId)));
      } else {
        await db
          .update(siiDocumentos)
          .set({ estado: "RECHAZADA", error: (glosa ?? `El SII lo rechazó (${estado}).`).slice(0, 500), updatedAt: new Date() })
          .where(and(eq(siiDocumentos.id, d.id), eq(siiDocumentos.estado, "ENVIADA")));
        rechazadas++;
      }
    }
  }
  return { ok: true, aceptadas, rechazadas, enProceso: enviados.length - aceptadas - rechazadas, crudo };
}
