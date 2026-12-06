import { db } from "@/lib/db";
import { rendicionesGeneradas } from "@/lib/db/schema";
import type { PeriodoRendicion } from "@/lib/rendicion-periodo";

export type FormatoRendicion = "PDF" | "EXCEL";

/**
 * Anota que alguien bajó la rendición de un período. Un fallo aquí nunca debe impedir la descarga: el historial es un
 * apoyo, no parte del documento.
 */
export async function anotarRendicion(
  aprId: string,
  quien: { name: string; rol?: string | null },
  periodo: PeriodoRendicion,
  formato: FormatoRendicion
) {
  await db
    .insert(rendicionesGeneradas)
    .values({ aprId, tipo: periodo.tipo, anio: periodo.anio, numero: periodo.numero, formato, persona: quien.name, rol: quien.rol ?? "ADMIN" })
    .catch(() => {});
}
