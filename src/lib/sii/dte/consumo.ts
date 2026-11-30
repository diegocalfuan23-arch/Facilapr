import { firmar, type Firmante } from "@/lib/sii/dte/firma";
import { el, NS_SII, NS_XSI, rutSii, sello } from "@/lib/sii/dte/xml";

/**
 * El reporte de consumo de folios (ConsumoFolio_v10.xsd). Para las boletas reales el SII lo eliminó en 2022, pero la
 * certificación todavía lo pide: se descarga y se sube en el ambiente de pruebas.
 */

const ID = "ConsumoFolios";

export type ParaConsumo = { tipo: 39 | 41; folio: number; fecha: string; neto?: number; iva?: number; exento?: number; total: number };

/** Los folios seguidos, juntos: 1, 2, 3 y 7 son «1 a 3» y «7 a 7». */
function rangos(folios: number[]) {
  const salida: { desde: number; hasta: number }[] = [];
  for (const folio of [...folios].sort((a, b) => a - b)) {
    const ultimo = salida.at(-1);
    if (ultimo && folio === ultimo.hasta + 1) ultimo.hasta = folio;
    else salida.push({ desde: folio, hasta: folio });
  }
  return salida;
}

export function armarConsumo(
  documentos: ParaConsumo[],
  datos: {
    rutEmisor: string;
    rutEnvia: string;
    resolucion: { fecha: string; numero: number };
    /** 1 la primera vez; sube si hay que volver a mandar el mismo día. */
    secuencia: number;
    firmante: Firmante;
    ahora?: Date;
  }
) {
  const rutEmisor = rutSii(datos.rutEmisor);
  const rutEnvia = rutSii(datos.rutEnvia);
  if (!rutEmisor || !rutEnvia) throw new Error("Revisa el RUT del comité y el de quien envía.");
  if (documentos.length === 0) throw new Error("No hay boletas que informar.");
  const fechas = documentos.map((d) => d.fecha).sort();
  const suma = (lista: ParaConsumo[], campo: "exento" | "total") => lista.reduce((s, d) => s + (d[campo] ?? 0), 0);

  const resumenes = ([39, 41] as const)
    .map((tipo) => {
      const lista = documentos.filter((d) => d.tipo === tipo);
      if (lista.length === 0) return "";
      const afecta = tipo === 39;
      const exento = suma(lista, "exento");
      // El IVA del resumen es el 19 % de su neto: se calcula sobre la suma, porque juntar los redondeos de cada boleta
      // lo descuadra en pesos y el SII lo acepta «con reparos».
      const conIva = suma(lista, "total") - exento;
      const neto = Math.round(conIva / 1.19);
      const usados = rangos(lista.map((d) => d.folio))
        .map((r) => `<RangoUtilizados>${el("Inicial", r.desde)}${el("Final", r.hasta)}</RangoUtilizados>`)
        .join("");
      return `<Resumen>${el("TipoDocumento", tipo)}${el("MntNeto", afecta ? neto : null)}${el(
        "MntIva",
        afecta ? conIva - neto : null
      )}${el("TasaIVA", afecta ? 19 : null)}${el("MntExento", exento || null)}${el("MntTotal", suma(lista, "total"))}${el("FoliosEmitidos", lista.length)}${el(
        "FoliosAnulados",
        0
      )}${el("FoliosUtilizados", lista.length)}${usados}</Resumen>`;
    })
    .filter(Boolean)
    .join("\n");

  const caratula = `<Caratula version="1.0">${el("RutEmisor", rutEmisor)}${el("RutEnvia", rutEnvia)}${el("FchResol", datos.resolucion.fecha)}${el(
    "NroResol",
    datos.resolucion.numero
  )}${el("FchInicio", fechas[0])}${el("FchFinal", fechas.at(-1))}${el("SecEnvio", datos.secuencia)}${el("TmstFirmaEnv", sello(datos.ahora))}</Caratula>`;

  const documento = `<DocumentoConsumoFolios ID="${ID}">\n${caratula}\n${resumenes}\n</DocumentoConsumoFolios>`;
  const firma = firmar(documento, ID, datos.firmante, [`xmlns="${NS_SII}"`, `xmlns:xsi="${NS_XSI}"`]);
  const xml = `<?xml version="1.0" encoding="ISO-8859-1"?>\n<ConsumoFolios xmlns="${NS_SII}" xmlns:xsi="${NS_XSI}" xsi:schemaLocation="${NS_SII} ConsumoFolio_v10.xsd" version="1.0">\n${documento}\n${firma}\n</ConsumoFolios>`;
  return { xml, bytes: Buffer.from(xml, "latin1") };
}
