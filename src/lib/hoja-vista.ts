import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiDocumentos } from "@/lib/db/schema";
import type { HojaAgua } from "@/lib/hoja-agua";
import type { ReciboDatos } from "@/lib/recibo";
import { hojaDeRecibo } from "@/lib/recibo-pdf";
import { hojaDocumento } from "@/lib/sii/entrega";

/** La hoja de cobro para verla en pantalla: lo mismo que el PDF, con las imágenes ya como direcciones. */
export type HojaVista = Omit<HojaAgua, "timbre" | "portal"> & {
  timbre: { src: string; leyendas: string[] } | null;
  portal: { src: string; direccion: string } | null;
};

const png = (b: Buffer) => `data:image/png;base64,${b.toString("base64")}`;

/**
 * La boleta electrónica del cobro si se indica su documento (tiene que ser de ese comité y de esa boleta); si no hay o
 * no se puede dibujar, su recibo.
 */
export async function hojaDelCobro(aprId: string, cobro: ReciboDatos, documentoId?: string): Promise<HojaVista> {
  let hoja: HojaAgua | null = null;
  const [documento] = await db
    .select()
    .from(siiDocumentos)
    .where(
      and(
        eq(siiDocumentos.aprId, aprId),
        eq(siiDocumentos.boletaId, cobro.id),
        documentoId ? eq(siiDocumentos.id, documentoId) : and(eq(siiDocumentos.ambiente, "produccion"), eq(siiDocumentos.estado, "ACEPTADA")),
        ne(siiDocumentos.estado, "ANULADA")
      )
    )
    .orderBy(desc(siiDocumentos.createdAt))
    .limit(1);
  if (documento) {
    try {
      hoja = await hojaDocumento(documento, cobro);
    } catch (e) {
      console.error("SII: no se pudo mostrar la boleta", cobro.id, e instanceof Error ? e.message : "");
    }
  }
  const h = hoja ?? hojaDeRecibo(cobro);
  return {
    ...h,
    timbre: h.timbre ? { src: png(h.timbre.png), leyendas: h.timbre.leyendas } : null,
    portal: h.portal ? { src: png(h.portal.png), direccion: h.portal.direccion } : null,
  };
}
