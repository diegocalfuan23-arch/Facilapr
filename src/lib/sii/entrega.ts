import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiDocumentos } from "@/lib/db/schema";
import type { ReciboDatos } from "@/lib/recibo";
import { boletaPdf, facturaPdf, hojaDeBoleta, hojaDeFactura } from "@/lib/sii/dte/impreso";
import { esFotoFactura } from "@/lib/sii/factura-emision";
import type { FotoDocumento } from "@/lib/sii/emision";

/** Imprimir un documento emitido, y decidir cuándo es ese el PDF que recibe el socio en vez del recibo. */

type Documento = typeof siiDocumentos.$inferSelect;

/** Lo que decide si una muestra lleva marca: lo de pruebas no vale nunca; lo real, mientras el SII no lo reciba, tampoco. */
const avisoDe = (documento: Documento) =>
  documento.ambiente !== "produccion"
    ? "Ambiente de pruebas del SII."
    : documento.estado === "FIRMADA" || documento.estado === "ENVIANDO" || documento.estado === "ENVIADA" || documento.estado === "RECHAZADA"
      ? "Sin aceptar por el SII."
      : documento.estado === "ANULADA"
        ? "Anulada."
        : undefined;

/** Los datos de una factura o nota, listos para dibujar; null si no trae timbre o no es una factura. */
function partesDeFactura(documento: Documento): Parameters<typeof hojaDeFactura> | null {
  const timbre = documento.xml.match(/<TED[\s>][\s\S]*?<\/TED>/)?.[0];
  if (!timbre || !esFotoFactura(documento.datos)) return null;
  const foto = documento.datos;
  return [foto.factura, { emisor: foto.emisor, timbre, resolucion: foto.resolucion, prueba: avisoDe(documento) }];
}

/** Lo firmado y lo que se sabe del cobro, listo para dibujar. Null si el documento no trae timbre. */
async function partesDe(documento: Documento, cobro: ReciboDatos | null): Promise<Parameters<typeof hojaDeBoleta> | null> {
  const timbre = documento.xml.match(/<TED[\s>][\s\S]*?<\/TED>/)?.[0];
  if (!timbre) return null;
  const foto = documento.datos as FotoDocumento;
  // Una factura o una nota no se imprime como boleta de agua.
  if (!foto.boleta) return null;
  return [foto.boleta, {
    emisor: foto.emisor,
    timbre,
    resolucion: foto.resolucion,
    cobro,
    // Lo de pruebas no vale nunca; lo real, mientras el SII no lo reciba, tampoco.
    prueba:
      documento.ambiente !== "produccion"
        ? "Ambiente de pruebas del SII."
        : documento.estado === "FIRMADA" || documento.estado === "ENVIANDO" || documento.estado === "ENVIADA" || documento.estado === "RECHAZADA"
          ? "Sin aceptar por el SII."
          : documento.estado === "ANULADA"
            ? "Anulada."
            : undefined,
  }];
}

/** La boleta en PDF, con lo que se firmó. */
export async function imprimirDocumento(documento: Documento, cobro: ReciboDatos | null) {
  const factura = partesDeFactura(documento);
  if (factura) return facturaPdf(...factura);
  const partes = await partesDe(documento, cobro);
  return partes ? boletaPdf(...partes) : null;
}

/** La misma boleta, como datos para verla en pantalla. */
export async function hojaDocumento(documento: Documento, cobro: ReciboDatos | null) {
  const factura = partesDeFactura(documento);
  if (factura) return hojaDeFactura(...factura);
  const partes = await partesDe(documento, cobro);
  return partes ? hojaDeBoleta(...partes) : null;
}

/**
 * La boleta electrónica de un cobro, si el comité la emitió de verdad y el SII ya la aceptó: es el documento que le
 * corresponde recibir al socio. Null si no la hay (las de pruebas no se entregan) o si no se pudo imprimir; entonces
 * va el recibo del comité.
 */
export async function boletaElectronicaDe(cobro: ReciboDatos) {
  try {
    const [documento] = await db
      .select()
      .from(siiDocumentos)
      .where(and(eq(siiDocumentos.boletaId, cobro.id), eq(siiDocumentos.ambiente, "produccion"), eq(siiDocumentos.estado, "ACEPTADA")))
      .orderBy(desc(siiDocumentos.createdAt))
      .limit(1);
    if (!documento) return null;
    const pdf = await imprimirDocumento(documento, cobro);
    return pdf ? { pdf, folio: documento.folio } : null;
  } catch (e) {
    console.error("SII: no se pudo entregar la boleta electrónica", cobro.id, e instanceof Error ? e.message : "");
    return null;
  }
}
