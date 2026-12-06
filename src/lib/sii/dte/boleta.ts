import { firmar, type Firmante } from "@/lib/sii/dte/firma";
import { timbrar, type CafCompleto } from "@/lib/sii/dte/timbre";
import { el, rutSii, sello, texto } from "@/lib/sii/dte/xml";

/**
 * Una boleta electrónica de agua (39 afecta, 41 exenta), según el «Formato Boletas Electrónicas de Ventas y
 * Servicios» 4.2 del SII y su esquema EnvioBOLETA_v11. El agua es un «servicio periódico domiciliario»: exige
 * vencimiento, dirección del servicio y un receptor identificado.
 */

const SERVICIO_PERIODICO_DOMICILIARIO = 2;
const IVA = 0.19;

export type Emisor = {
  rut: string;
  razonSocial: string;
  giro: string;
  direccion: string;
  comuna: string;
};

export type DatosBoleta = {
  tipo: 39 | 41;
  folio: number;
  /** Fechas «AAAA-MM-DD». */
  fecha: string;
  vencimiento: string;
  periodoDesde?: string;
  periodoHasta?: string;
  receptor: { rut: string; nombre: string; direccion: string; comuna?: string; numeroCliente?: string };
  /** Montos en pesos y, en la afecta, con IVA incluido. */
  /** `exento`: una línea exenta dentro de una boleta afecta. */
  items: { nombre: string; monto: number; cantidad?: number; precio?: number; unidad?: string; exento?: boolean }[];
  /** 2 (el agua, periódico y domiciliario) o 3, una venta cualquiera, sin vencimiento. Solo el set de pruebas usa 3. */
  servicio?: 2 | 3;
  /** El caso del set de pruebas al que responde («CASO-1»). Las boletas reales no lo llevan. */
  referencia?: string;
  /**
   * La parte que paga la municipalidad (Ley 18.778): se descuenta de las líneas y el total queda en lo que paga el
   * socio. El impreso muestra el total, el subsidio y lo que se paga. El subsidio se le factura aparte a la municipalidad.
   */
  subsidio?: number;
  /** Descuentos que el comité le hizo al socio (no la municipalidad): se rebajan de las líneas igual que el subsidio. */
  descuento?: number;
};

export type BoletaFirmada = {
  id: string;
  tipo: 39 | 41;
  folio: number;
  total: number;
  /** El elemento `<DTE>` completo. */
  xml: string;
  /** El timbre, para el código de barras del documento impreso. */
  timbre: string;
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const entero = (n: number) => Number.isInteger(n) && n >= 0;

type Totales = { servicio: number; total: number; neto?: number; iva?: number; exento?: number };

/**
 * Cuánto del subsidio se rebaja en cada línea: en proporción a su precio y sin dejar ninguna bajo cero. Va por línea
 * porque el SII suma el detalle de la boleta sin mirar un descuento global, y la acepta «con reparos».
 */
export function rebajas(items: Pick<DatosBoleta["items"][number], "monto">[], subsidio = 0) {
  const servicio = items.reduce((s, i) => s + i.monto, 0);
  if (subsidio <= 0 || servicio <= 0) return items.map(() => 0);
  const partes = items.map((i) => Math.min(i.monto, Math.floor((subsidio * i.monto) / servicio)));
  // Los pesos que quedaron por el redondeo, de a uno donde quepan.
  let resto = Math.min(subsidio, servicio) - partes.reduce((s, p) => s + p, 0);
  for (let n = 0; resto > 0; n = (n + 1) % items.length) {
    if (partes[n] < items[n].monto) {
      partes[n]++;
      resto--;
    }
  }
  return partes;
}

/** `servicio` es el precio completo; `total`, lo que paga el socio, y sobre eso van el neto, el IVA o lo exento. */
export function totales({ tipo, items, subsidio = 0, descuento = 0 }: Pick<DatosBoleta, "tipo" | "items" | "subsidio" | "descuento">): Totales {
  const servicio = items.reduce((s, i) => s + i.monto, 0);
  const total = servicio - subsidio - descuento;
  if (tipo === 41) return { servicio, exento: total, total };
  const rebaja = rebajas(items, subsidio + descuento);
  const exento = items.reduce((s, i, n) => s + (i.exento ? i.monto - rebaja[n] : 0), 0);
  const afecto = total - exento;
  const neto = Math.round(afecto / (1 + IVA));
  return { servicio, neto, iva: afecto - neto, ...(exento ? { exento } : {}), total };
}

export function generarBoleta(
  d: DatosBoleta,
  { emisor, caf, firmante, ahora = new Date() }: { emisor: Emisor; caf: CafCompleto; firmante: Firmante; ahora?: Date }
): BoletaFirmada {
  const rutEmisor = rutSii(emisor.rut);
  const rutReceptor = rutSii(d.receptor.rut);
  const direccion = texto(d.receptor.direccion, 70);
  if (!rutEmisor) throw new Error("El RUT del comité no es válido.");
  if (!rutReceptor) throw new Error(`Falta el RUT de ${d.receptor.nombre}.`);
  if (!direccion) throw new Error(`Falta la dirección de ${d.receptor.nombre}.`);
  if (![d.fecha, d.vencimiento].every((f) => FECHA.test(f))) throw new Error("Las fechas van como AAAA-MM-DD.");
  if (d.items.length === 0 || d.items.length > 1000) throw new Error("La boleta lleva entre 1 y 1.000 líneas.");
  if (!d.items.every((i) => entero(i.monto) && texto(i.nombre, 80))) throw new Error("Cada línea lleva nombre y un monto en pesos enteros.");

  if (!entero(d.subsidio ?? 0)) throw new Error("El subsidio va en pesos enteros.");
  if (!entero(d.descuento ?? 0)) throw new Error("El descuento va en pesos enteros.");
  const t = totales(d);
  if (t.total <= 0) throw new Error("El total de la boleta debe ser mayor que cero.");

  const ahoraSii = sello(ahora);
  const id = `T${d.tipo}F${d.folio}`;
  const timbre = timbrar(
    {
      rutEmisor,
      tipo: d.tipo,
      folio: d.folio,
      fecha: d.fecha,
      rutReceptor,
      nombreReceptor: d.receptor.nombre,
      total: t.total,
      primerItem: d.items[0].nombre,
      sello: ahoraSii,
    },
    caf
  );

  // El orden de los elementos es el del esquema: cambiarlo hace que el SII rechace el envío.
  const servicio = d.servicio ?? SERVICIO_PERIODICO_DOMICILIARIO;
  const periodico = servicio === SERVICIO_PERIODICO_DOMICILIARIO;
  const encabezado = `<Encabezado><IdDoc>${el("TipoDTE", d.tipo)}${el("Folio", d.folio)}${el("FchEmis", d.fecha)}${el("IndServicio", servicio)}${el(
    "PeriodoDesde",
    periodico ? d.periodoDesde : null
  )}${el("PeriodoHasta", periodico ? d.periodoHasta : null)}${el("FchVenc", periodico ? d.vencimiento : null)}</IdDoc><Emisor>${el(
    "RUTEmisor",
    rutEmisor
  )}${el("RznSocEmisor", texto(emisor.razonSocial, 100))}${el("GiroEmisor", texto(emisor.giro, 80))}${el(
    "DirOrigen",
    texto(emisor.direccion, 70)
  )}${el("CmnaOrigen", texto(emisor.comuna, 20))}</Emisor><Receptor>${el("RUTRecep", rutReceptor)}${el(
    "CdgIntRecep",
    texto(d.receptor.numeroCliente ?? "", 20)
  )}${el("RznSocRecep", texto(d.receptor.nombre, 100))}${el("DirRecep", direccion)}${el(
    "CmnaRecep",
    texto(d.receptor.comuna ?? "", 20)
  )}</Receptor><Totales>${el("MntNeto", t.neto)}${el("MntExe", t.exento)}${el("IVA", t.iva)}${el("MntTotal", t.total)}</Totales></Encabezado>`;

  const rebaja = rebajas(d.items, (d.subsidio ?? 0) + (d.descuento ?? 0));
  const detalle = d.items
    .map((i, n) => {
      // Una línea con rebaja dice de dónde sale su valor: cantidad por precio, menos el descuento.
      const cantidad = i.cantidad ?? (rebaja[n] ? 1 : undefined);
      const precio = i.precio ?? (rebaja[n] ? i.monto : undefined);
      return `<Detalle>${el("NroLinDet", n + 1)}${el("IndExe", d.tipo === 41 || i.exento ? 1 : null)}${el("NmbItem", texto(i.nombre, 80))}${el(
        "QtyItem",
        cantidad
      )}${el("UnmdItem", texto(i.unidad ?? "", 4))}${el("PrcItem", precio)}${el("DescuentoMonto", rebaja[n] || null)}${el("MontoItem", i.monto - rebaja[n])}</Detalle>`;
    })
    .join("\n");

  const referencia = d.referencia
    ? `\n<Referencia>${el("NroLinRef", 1)}${el("CodRef", "SET")}${el("RazonRef", texto(d.referencia, 90))}</Referencia>`
    : "";

  const documento = `<Documento ID="${id}">\n${encabezado}\n${detalle}${referencia}\n${timbre}\n${el("TmstFirma", ahoraSii)}\n</Documento>`;
  // La boleta se firma sin ningún espacio de nombres: el SII la revisa como el texto `<DTE>` sacado del sobre, que no
  // declara ninguno. Con el del SII rechaza con «Firma DTE Incorrecta».
  const firma = firmar(documento, id, firmante, []);

  return { id, tipo: d.tipo, folio: d.folio, total: t.total, timbre, xml: `<DTE version="1.0">\n${documento}\n${firma}\n</DTE>` };
}
