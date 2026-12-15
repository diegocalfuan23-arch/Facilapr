import type { FacturaFirmada } from "@/lib/sii/dte/factura";
import { firmar, type Firmante } from "@/lib/sii/dte/firma";
import { el, NS_SII, NS_XSI, rutSii, sello } from "@/lib/sii/dte/xml";

/** El sobre (EnvioDTE) con que se mandan facturas y notas al SII. Igual que el de boletas, con otro esquema. */

const MAXIMO = 2000;
const RUT_SII = "60803000-K";
const ID_SOBRE = "SetDoc";

export function armarSobreDte(
  documentos: FacturaFirmada[],
  datos: { rutEmisor: string; rutEnvia: string; resolucion: { fecha: string; numero: number }; firmante: Firmante; ahora?: Date }
) {
  if (documentos.length === 0 || documentos.length > MAXIMO) throw new Error(`Un sobre lleva entre 1 y ${MAXIMO} documentos.`);
  const rutEmisor = rutSii(datos.rutEmisor);
  const rutEnvia = rutSii(datos.rutEnvia);
  if (!rutEmisor || !rutEnvia) throw new Error("Revisa el RUT del emisor y el de quien envía.");

  const subtotales = [33, 34, 56, 61]
    .map((tipo) => {
      const n = documentos.filter((b) => b.tipo === tipo).length;
      return n > 0 ? `<SubTotDTE>${el("TpoDTE", tipo)}${el("NroDTE", n)}</SubTotDTE>` : "";
    })
    .join("");

  const caratula = `<Caratula version="1.0">${el("RutEmisor", rutEmisor)}${el("RutEnvia", rutEnvia)}${el("RutReceptor", RUT_SII)}${el(
    "FchResol",
    datos.resolucion.fecha
  )}<NroResol>${datos.resolucion.numero}</NroResol>${el("TmstFirmaEnv", sello(datos.ahora))}${subtotales}</Caratula>`;

  const conjunto = `<SetDTE ID="${ID_SOBRE}">\n${caratula}\n${documentos.map((b) => b.xml).join("\n")}\n</SetDTE>`;
  const firma = firmar(conjunto, ID_SOBRE, datos.firmante, [`xmlns="${NS_SII}"`, `xmlns:xsi="${NS_XSI}"`]);

  const xml = `<?xml version="1.0" encoding="ISO-8859-1"?>\n<EnvioDTE xmlns="${NS_SII}" xmlns:xsi="${NS_XSI}" version="1.0" xsi:schemaLocation="${NS_SII} EnvioDTE_v10.xsd">\n${conjunto}\n${firma}\n</EnvioDTE>`;
  return { xml, bytes: Buffer.from(xml, "latin1") };
}
