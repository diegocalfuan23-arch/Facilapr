import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, siiDocumentos, socios } from "@/lib/db/schema";

/**
 * Lo que está por salir al SII, para mirarlo antes: una boleta aceptada solo se corrige con nota de crédito, así que
 * este es el último momento para descartar sin ella.
 */
export type Revision = { cuantas: number; total: number; raras: { folio: number; socio: string; monto: number; motivo: string }[] };

export async function revisionPorEnviar(aprId: string, ambiente: string): Promise<Revision> {
  const docs = await db
    .select({
      folio: siiDocumentos.folio,
      monto: siiDocumentos.monto,
      socio: socios.nombre,
      socioId: boletas.socioId,
      periodo: boletas.periodo,
      montoBoleta: boletas.montoTotal,
      estadoBoleta: boletas.estado,
    })
    .from(siiDocumentos)
    .leftJoin(boletas, eq(boletas.id, siiDocumentos.boletaId))
    .leftJoin(socios, eq(socios.id, boletas.socioId))
    .where(and(eq(siiDocumentos.aprId, aprId), eq(siiDocumentos.ambiente, ambiente), inArray(siiDocumentos.tipo, [39, 41]), inArray(siiDocumentos.estado, ["FIRMADA", "ENVIANDO"])));

  const ids = [...new Set(docs.flatMap((d) => (d.socioId ? [d.socioId] : [])))];
  const anteriores = ids.length
    ? await db
        .select({ socioId: boletas.socioId, periodo: boletas.periodo, monto: boletas.montoTotal })
        .from(boletas)
        .where(and(inArray(boletas.socioId, ids), ne(boletas.estado, "ANULADA")))
    : [];

  const raras = docs.flatMap((d) => {
    const previa = anteriores
      .filter((a) => a.socioId === d.socioId && d.periodo !== null && a.periodo < d.periodo)
      .sort((a, b) => b.periodo.localeCompare(a.periodo))[0];
    const motivo =
      // Las del set de certificación no son de ninguna boleta del comité.
      d.socioId === null
        ? null
        : d.estadoBoleta === "ANULADA" || d.montoBoleta !== d.monto
          ? "La boleta cambió"
          : d.monto <= 0
            ? "En cero"
            : previa && previa.monto > 0 && d.monto > previa.monto * 2
              ? `Antes $${previa.monto.toLocaleString("es-CL")}`
              : null;
    return motivo ? [{ folio: d.folio, socio: d.socio ?? "Socio", monto: d.monto, motivo }] : [];
  });

  return { cuantas: docs.length, total: docs.reduce((s, d) => s + d.monto, 0), raras };
}
