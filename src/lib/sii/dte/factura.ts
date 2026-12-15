import { firmar, type Firmante } from "@/lib/sii/dte/firma";
import { timbrar, type CafCompleto } from "@/lib/sii/dte/timbre";
import { el, rutSii, sello, texto } from "@/lib/sii/dte/xml";

/**
 * La factura electrónica (33 afecta, 34 exenta) y sus notas de crédito (61) y débito (56), según el formato del SII
 * (esquema DTE_v10). A diferencia de la boleta, los montos de las líneas van SIN IVA y el receptor lleva giro.
 */

const IVA = 0.19;

export type EmisorFactura = {
  rut: string;
  razonSocial: string;
  giro: string;
  /** Código de actividad económica (el SII lo exige en la factura). */
  acteco: number;
  direccion: string;
  comuna: string;
  ciudad?: string;
  telefono?: string;
  correo?: string;
};

export type ReferenciaFactura = {
  /** «SET» en el set de pruebas; si no, el tipo del documento que se referencia (33, 61…). */
  tipo: string;
  folio: string | number;
  fecha: string;
  /** Solo en notas: 1 anula el documento, 2 corrige el texto, 3 corrige los montos. */
  codigo?: 1 | 2 | 3;
  razon?: string;
};

export type LineaFactura = {
  nombre: string;
  cantidad: number;
  /** Precio unitario sin IVA. */
  precio: number;
  unidad?: string;
  exento?: boolean;
  /** Descuento de la línea, en porcentaje (0–100). */
  descuentoPct?: number;
};

export type DatosFactura = {
  tipo: 33 | 34 | 56 | 61;
  folio: number;
  /** Fechas «AAAA-MM-DD». */
  fecha: string;
  vencimiento?: string;
  /** 1 contado, 2 crédito, 3 sin costo. */
  formaPago?: 1 | 2 | 3;
  receptor: { rut: string; razonSocial: string; giro: string; direccion: string; comuna: string; ciudad?: string; correo?: string };
  items: LineaFactura[];
  /** Descuento global sobre lo afecto, en porcentaje. */
  descuentoGlobalPct?: number;
  referencias?: ReferenciaFactura[];
};

export type FacturaFirmada = { id: string; tipo: DatosFactura["tipo"]; folio: number; total: number; xml: string; timbre: string };

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const pesos = (n: number) => Math.round(n);

/** El bruto de una línea: cantidad por precio, en pesos enteros. */
const brutoLinea = (l: LineaFactura) => pesos(l.cantidad * l.precio);
/** El descuento de una línea, calculado sobre su bruto. El SII valida MontoItem = bruto − descuento con estos redondeos. */
export const descuentoLinea = (l: LineaFactura) => (l.descuentoPct ? pesos((brutoLinea(l) * l.descuentoPct) / 100) : 0);
/** El monto de una línea, sin IVA y con su descuento. */
export const montoLinea = (l: LineaFactura) => brutoLinea(l) - descuentoLinea(l);

export function totalesFactura({ tipo, items, descuentoGlobalPct = 0 }: Pick<DatosFactura, "tipo" | "items" | "descuentoGlobalPct">) {
  const exentas = tipo === 34;
  const exento = items.filter((i) => exentas || i.exento).reduce((s, i) => s + montoLinea(i), 0);
  const brutoAfecto = items.filter((i) => !exentas && !i.exento).reduce((s, i) => s + montoLinea(i), 0);
  const descuentoGlobal = pesos((brutoAfecto * descuentoGlobalPct) / 100);
  const neto = brutoAfecto - descuentoGlobal;
  const iva = pesos(neto * IVA);
  return { exento, neto, iva, descuentoGlobal, total: neto + iva + exento };
}

export function generarFactura(
  d: DatosFactura,
  { emisor, caf, firmante, ahora = new Date() }: { emisor: EmisorFactura; caf: CafCompleto; firmante: Firmante; ahora?: Date }
): FacturaFirmada {
  const rutEmisor = rutSii(emisor.rut);
  const rutReceptor = rutSii(d.receptor.rut);
  if (!rutEmisor) throw new Error("El RUT del emisor no es válido.");
  if (!rutReceptor) throw new Error(`Falta el RUT de ${d.receptor.razonSocial}.`);
  if (!texto(d.receptor.razonSocial, 100) || !texto(d.receptor.giro, 40) || !texto(d.receptor.direccion, 70) || !texto(d.receptor.comuna, 20))
    throw new Error("El receptor necesita razón social, giro, dirección y comuna.");
  if (!texto(emisor.giro, 80) || !texto(emisor.direccion, 70) || !texto(emisor.comuna, 20) || !Number.isInteger(emisor.acteco))
    throw new Error("Faltan datos del emisor (giro, actividad, dirección o comuna).");
  if (![d.fecha, ...(d.vencimiento ? [d.vencimiento] : []), ...(d.referencias ?? []).map((r) => r.fecha)].every((f) => FECHA.test(f)))
    throw new Error("Las fechas van como AAAA-MM-DD.");
  if (d.items.length === 0 || d.items.length > 60) throw new Error("La factura lleva entre 1 y 60 líneas.");
  if (!d.items.every((i) => texto(i.nombre, 80) && i.cantidad > 0 && i.precio >= 0 && (i.descuentoPct ?? 0) >= 0 && (i.descuentoPct ?? 0) <= 100))
    throw new Error("Cada línea lleva nombre, cantidad y precio sin IVA.");
  if (d.items.some((i) => i.precio === 0) && !(d.tipo === 56 || d.tipo === 61)) throw new Error("Solo una nota puede llevar una línea en cero.");

  const t = totalesFactura(d);
  // Una nota que solo corrige un texto (el giro, por ejemplo) o que anula otra nota va en cero.
  if (t.total < 0 || (t.total === 0 && !(d.tipo === 56 || d.tipo === 61))) throw new Error("El total debe ser mayor que cero.");

  const ahoraSii = sello(ahora);
  const id = `T${d.tipo}F${d.folio}`;
  const timbre = timbrar(
    { rutEmisor, tipo: d.tipo, folio: d.folio, fecha: d.fecha, rutReceptor, nombreReceptor: d.receptor.razonSocial, total: t.total, primerItem: d.items[0].nombre, sello: ahoraSii },
    caf
  );

  // El orden de los elementos es el del esquema: cambiarlo hace que el SII rechace el envío.
  const encabezado = `<Encabezado><IdDoc>${el("TipoDTE", d.tipo)}${el("Folio", d.folio)}${el("FchEmis", d.fecha)}${el("FmaPago", d.formaPago ?? 1)}${el(
    "FchVenc",
    d.vencimiento
  )}</IdDoc><Emisor>${el("RUTEmisor", rutEmisor)}${el("RznSoc", texto(emisor.razonSocial, 100))}${el("GiroEmis", texto(emisor.giro, 80))}${el(
    "Telefono",
    texto(emisor.telefono ?? "", 20)
  )}${el("CorreoEmisor", texto(emisor.correo ?? "", 80))}${el("Acteco", emisor.acteco)}${el("DirOrigen", texto(emisor.direccion, 70))}${el(
    "CmnaOrigen",
    texto(emisor.comuna, 20)
  )}${el("CiudadOrigen", texto(emisor.ciudad ?? "", 20))}</Emisor><Receptor>${el("RUTRecep", rutReceptor)}${el(
    "RznSocRecep",
    texto(d.receptor.razonSocial, 100)
  )}${el("GiroRecep", texto(d.receptor.giro, 40))}${el("CorreoRecep", texto(d.receptor.correo ?? "", 80))}${el(
    "DirRecep",
    texto(d.receptor.direccion, 70)
  )}${el("CmnaRecep", texto(d.receptor.comuna, 20))}${el("CiudadRecep", texto(d.receptor.ciudad ?? "", 20))}</Receptor><Totales>${el("MntNeto", t.neto || null)}${el("MntExe", t.exento || null)}${el("TasaIVA", t.neto ? "19" : null)}${el("IVA", t.neto ? t.iva : null)}${el("MntTotal", t.total)}</Totales></Encabezado>`;

  const detalle = d.items
    .map(
      (i, n) =>
        // Una línea en cero (nota que corrige un texto) va sin cantidad ni precio: el SII los rechaza en cero.
        `<Detalle>${el("NroLinDet", n + 1)}${el("IndExe", d.tipo === 34 || i.exento ? 1 : null)}${el("NmbItem", texto(i.nombre, 80))}${
          i.precio > 0
            ? `${el("QtyItem", i.cantidad)}${el("UnmdItem", texto(i.unidad ?? "", 4))}${el("PrcItem", i.precio)}${el("DescuentoPct", i.descuentoPct || null)}${el("DescuentoMonto", descuentoLinea(i) || null)}`
            : ""
        }${el("MontoItem", montoLinea(i))}</Detalle>`
    )
    .join("\n");

  const global = t.descuentoGlobal
    ? `\n<DscRcgGlobal>${el("NroLinDR", 1)}${el("TpoMov", "D")}${el("TpoValor", "%")}${el("ValorDR", d.descuentoGlobalPct)}</DscRcgGlobal>`
    : "";

  const referencias = (d.referencias ?? [])
    .map(
      (r, n) =>
        `\n<Referencia>${el("NroLinRef", n + 1)}${el("TpoDocRef", texto(r.tipo, 3))}${el("FolioRef", texto(String(r.folio), 18))}${el("FchRef", r.fecha)}${el(
          "CodRef",
          r.codigo
        )}${el("RazonRef", texto(r.razon ?? "", 90))}</Referencia>`
    )
    .join("");

  const documento = `<Documento ID="${id}">\n${encabezado}\n${detalle}${global}${referencias}\n${timbre}\n${el("TmstFirma", ahoraSii)}\n</Documento>`;
  // Igual que la boleta: se firma sin espacios de nombres, porque el SII revisa el `<DTE>` sacado del sobre.
  const firma = firmar(documento, id, firmante, []);

  return { id, tipo: d.tipo, folio: d.folio, total: t.total, timbre, xml: `<DTE version="1.0">\n${documento}\n${firma}\n</DTE>` };
}
