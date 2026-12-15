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
  if (!config.resolucionFecha) return { ok: false as const, error: "Falta la fecha de resolución que entrega el SII (en Datos del emisor)." };
  const certificado = abrirCertificado(Buffer.from(descifrarSii(config.certificado), "base64"), descifrarSii(config.certificadoClave));
  if (!certificado.ok) return certificado;
  if (!certificado.vigente) return { ok: false as const, error: "El certificado digital no está vigente." };
  const rutEnvia = certificado.rut ?? config.representanteRut;
  if (!rutEnvia) return { ok: false as const, error: "Falta el RUT del dueño del certificado." };
  const ambiente = ambienteDe(config.ambiente);
  const token = await pedirTokenDte(ambiente, certificado.firmante);
  if (!token.ok) return token;
  return { ok: true as const, config, ambiente, rutEmisor: config.rutEmisor, rutEnvia, certificado, token: token.token, resolucionFecha: config.resolucionFecha };
}

export type ResultadoEnvioDte = { ok: true; enviadas: number; quedan: number } | { ok: false; error: string };

/** Manda las facturas y notas sin enviar. */
export async function enviarFacturasPendientes(aprId: string): Promise<ResultadoEnvioDte> {
  const actual = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, aprId), columns: { ambiente: true } });
  const ambiente = ambienteDe(actual?.ambiente);
  const libres = () =>
    and(
      eq(siiDocumentos.aprId, aprId),
      eq(siiDocumentos.ambiente, ambiente),
      inArray(siiDocumentos.tipo, TIPOS),
      or(eq(siiDocumentos.estado, "FIRMADA"), and(eq(siiDocumentos.estado, "ENVIANDO"), lt(siiDocumentos.updatedAt, new Date(Date.now() - ABANDONO))))
    );
  const candidatos = await db.select({ id: siiDocumentos.id }).from(siiDocumentos).where(libres()).orderBy(asc(siiDocumentos.tipo), asc(siiDocumentos.folio)).limit(POR_PASADA);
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

  let enviadas = 0;
  let ultimoError: string | null = null;
  for (const d of tomados) {
    const devolver = (error: string) => db.update(siiDocumentos).set({ estado: "FIRMADA", error, updatedAt: new Date() }).where(and(eq(siiDocumentos.id, d.id), eq(siiDocumentos.estado, "ENVIANDO")));
    try {
      const foto = d.datos as FotoFactura;
      const sobre = armarSobreDte([{ id: `T${d.tipo}F${d.folio}`, tipo: d.tipo as 33 | 34 | 56 | 61, folio: d.folio, total: d.monto, xml: d.xml, timbre: "" }], {
        rutEmisor: c.rutEmisor,
        rutEnvia: c.rutEnvia,
        resolucion: { fecha: c.resolucionFecha, numero: foto.resolucion.numero },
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
  for (const d of enviados) {
    if (!d.trackId) continue;
    const r = await consultarEnvioDte(c.ambiente, c.token, c.rutEmisor, d.trackId);
    if (!r.ok) return r;
    const { estado, glosa, resultado, detalle } = r.respuesta;
    crudo.push(`${d.tipo} N° ${d.folio} · envío ${d.trackId} · ${estado}${glosa ? ` (${glosa})` : ""}${detalle.length ? ` · ${detalle.map((x) => `tipo ${x.tipo}: ${x.aceptados} aceptadas, ${x.rechazados} rechazadas, ${x.reparos} reparos`).join("; ")}` : ""}`);
    if (resultado === "aceptado") {
      await db.update(siiDocumentos).set({ estado: "ACEPTADA", error: null, updatedAt: new Date() }).where(and(eq(siiDocumentos.id, d.id), eq(siiDocumentos.estado, "ENVIADA")));
      aceptadas++;
      // Una nota de crédito aceptada deja anulado el documento que corrige, y se anota su folio.
      const anulaId = (d.datos as FotoFactura).anulaId;
      if (d.tipo === 61 && anulaId)
        await db.update(siiDocumentos).set({ estado: "ANULADA", notaCredito: d.folio, updatedAt: new Date() }).where(and(eq(siiDocumentos.id, anulaId), eq(siiDocumentos.aprId, aprId)));
    } else if (resultado === "rechazado") {
      await db
        .update(siiDocumentos)
        .set({ estado: "RECHAZADA", error: (glosa ?? `El SII lo rechazó (${estado}).`).slice(0, 500), updatedAt: new Date() })
        .where(and(eq(siiDocumentos.id, d.id), eq(siiDocumentos.estado, "ENVIADA")));
      rechazadas++;
    }
  }
  return { ok: true, aceptadas, rechazadas, enProceso: enviados.length - aceptadas - rechazadas, crudo };
}
