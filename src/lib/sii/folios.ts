/** Lectura del archivo de folios (CAF) que el SII entrega a cada emisor. Sin base de datos. */

/** Las boletas electrónicas: 39 afecta a IVA y 41 exenta. */
export const TIPOS_BOLETA = [
  { tipo: 39, nombre: "Boleta electrónica afecta" },
  { tipo: 41, nombre: "Boleta electrónica exenta" },
] as const;

/** Facturas y sus notas: salen por otro canal del SII que las boletas. */
export const TIPOS_FACTURA = [
  { tipo: 33, nombre: "Factura electrónica afecta" },
  { tipo: 34, nombre: "Factura electrónica exenta" },
  { tipo: 61, nombre: "Nota de crédito electrónica" },
  { tipo: 56, nombre: "Nota de débito electrónica" },
] as const;

/** Todo lo que se puede emitir: sirve para nombrar folios y documentos. */
export const TIPOS_DTE = [...TIPOS_BOLETA, ...TIPOS_FACTURA];

export const esFactura = (tipo: number) => TIPOS_FACTURA.some((t) => t.tipo === tipo);

export const nombreTipoBoleta = (tipo: number) => TIPOS_DTE.find((t) => t.tipo === tipo)?.nombre ?? `Documento ${tipo}`;

export type Caf = {
  /** RUT del emisor al que el SII le entregó los folios. */
  rut: string;
  tipo: number;
  desde: number;
  hasta: number;
  /** Fecha de autorización (AAAA-MM-DD). */
  fecha: string;
  /** Según la llave del SII con que se firmaron (IDK 100 pruebas, 300 producción); null si es otra. */
  ambiente: "certificacion" | "produccion" | null;
};

/** Los datos del CAF; null si el archivo no tiene la forma de un archivo de folios completo. */
export function leerCaf(xml: string): Caf | null {
  const uno = (etiqueta: string, dentro = xml) => dentro.match(new RegExp(`<${etiqueta}>\\s*([^<]*?)\\s*</${etiqueta}>`))?.[1] ?? null;
  const rango = xml.match(/<RNG>([\s\S]*?)<\/RNG>/)?.[1];
  // Sin la firma del SII y la llave del emisor no sirve para timbrar.
  if (!/<AUTORIZACION[\s>]/.test(xml) || !/<FRMA[\s>]/.test(xml) || !/<RSASK[\s>]/.test(xml) || !rango) return null;

  const rut = uno("RE");
  const tipo = Number(uno("TD"));
  const desde = Number(uno("D", rango));
  const hasta = Number(uno("H", rango));
  const fecha = uno("FA");
  if (!rut || !fecha || !Number.isInteger(tipo) || !Number.isInteger(desde) || !Number.isInteger(hasta) || desde < 1 || hasta < desde) return null;
  const llave = uno("IDK");
  const ambiente = llave === "100" ? "certificacion" : llave === "300" ? "produccion" : null;
  return { rut: rut.toUpperCase(), tipo, desde, hasta, fecha, ambiente };
}

/** Folios que quedan por usar de un tramo. */
export const foliosDisponibles = (f: { hasta: number; siguiente: number }) => Math.max(0, f.hasta - f.siguiente + 1);

/** Cuando quedan tantos folios o menos, se avisa para pedir más. */
export const FOLIOS_BAJOS = 20;
