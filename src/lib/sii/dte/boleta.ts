import { firmar, type Firmante } from "@/lib/sii/dte/firma";
import { timbrar, type CafCompleto } from "@/lib/sii/dte/timbre";
import { el, NS_SII, rutSii, sello, texto } from "@/lib/sii/dte/xml";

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
   * La parte que paga la municipalidad (Ley 18.778): las líneas van con el precio completo, esto se descuenta y el
   * total queda en lo que paga el socio. El subsidio se le factura aparte a la municipalidad.
   */
  subsidio?: number;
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

/** `servicio` es el precio completo; `total`, lo que paga el socio, y sobre eso van el neto, el IVA o lo exento. */
export function totales({ tipo, items, subsidio = 0 }: Pick<DatosBoleta, "tipo" | "items" | "subsidio">): Totales {
  const servicio = items.reduce((s, i) => s + i.monto, 0);
  const total = servicio - subsidio;
  if (tipo === 41) return { servicio, exento: total, total };
  const exento = items.reduce((s, i) => s + (i.exento ? i.monto : 0), 0);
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

  const detalle = d.items
    .map(
      (i, n) =>
        `<Detalle>${el("NroLinDet", n + 1)}${el("IndExe", d.tipo === 41 || i.exento ? 1 : null)}${el("NmbItem", texto(i.nombre, 80))}${el(
          "QtyItem",
          i.cantidad
        )}${el("UnmdItem", texto(i.unidad ?? "", 4))}${el("PrcItem", i.precio)}${el("MontoItem", i.monto)}</Detalle>`
    )
    .join("\n");

  const descuento = d.subsidio
    ? `\n<DscRcgGlobal>${el("NroLinDR", 1)}${el("TpoMov", "D")}${el("GlosaDR", "Subsidio municipal")}${el("TpoValor", "$")}${el(
        "ValorDR",
        d.subsidio
      )}${el("IndExeDR", d.tipo === 41 ? 1 : null)}</DscRcgGlobal>`
    : "";

  const referencia = d.referencia
    ? `\n<Referencia>${el("NroLinRef", 1)}${el("CodRef", "SET")}${el("RazonRef", texto(d.referencia, 90))}</Referencia>`
    : "";

  const documento = `<Documento ID="${id}">\n${encabezado}\n${detalle}${descuento}${referencia}\n${timbre}\n${el("TmstFirma", ahoraSii)}\n</Documento>`;
  // La boleta se firma como documento suelto (solo con el espacio de nombres del SII): así la revisa el SII al
  // sacarla del sobre. Es lo primero a confirmar en la certificación.
  const firma = firmar(documento, id, firmante, [`xmlns="${NS_SII}"`]);

  return { id, tipo: d.tipo, folio: d.folio, total: t.total, timbre, xml: `<DTE version="1.0">\n${documento}\n${firma}\n</DTE>` };
}
