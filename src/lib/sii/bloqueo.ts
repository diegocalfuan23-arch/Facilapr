import { and, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiDocumentos } from "@/lib/db/schema";

/**
 * Una boleta con documento del SII no se edita, se anula ni se borra: lo que dice el documento ya no se puede cambiar.
 * Primero hay que anularlo en Boletas SII. Una rechazada no cuenta: el SII no la recibió.
 */
const VIGENTES = ["FIRMADA", "ENVIANDO", "ENVIADA", "ACEPTADA"];

/** De las boletas dadas, las que tienen un documento vigente, con su folio. */
export async function documentosVigentes(boletaIds: string[]) {
  if (boletaIds.length === 0) return new Map<string, number>();
  const filas = await db
    .select({ boletaId: siiDocumentos.boletaId, folio: siiDocumentos.folio })
    .from(siiDocumentos)
    .where(and(inArray(siiDocumentos.boletaId, boletaIds), inArray(siiDocumentos.estado, VIGENTES)));
  return new Map(filas.map((f) => [f.boletaId!, f.folio]));
}

/** Por qué no se puede cambiar esta boleta; null si se puede. */
export async function bloqueoSii(boletaId: string) {
  const folio = (await documentosVigentes([boletaId])).get(boletaId);
  return folio === undefined ? null : `Esta boleta tiene el documento del SII N° ${folio}. Para cambiarla, primero anúlalo en Boletas SII.`;
}
