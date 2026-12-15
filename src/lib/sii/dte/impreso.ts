import bwipjs from "bwip-js/node";
import { totales, type DatosBoleta, type Emisor } from "@/lib/sii/dte/boleta";
import { montoLinea, totalesFactura, type DatosFactura, type EmisorFactura } from "@/lib/sii/dte/factura";
import { rutSii } from "@/lib/sii/dte/xml";
import { hojaAguaPdf, type HojaAgua } from "@/lib/hoja-agua";
import { formatearPeriodo } from "@/lib/boletas";
import { resumenDeudaAnterior, type ReciboDatos } from "@/lib/recibo";
import { mesesDelGrafico, pieDelCliente } from "@/lib/recibo-hoja";
import { formatearTelefono } from "@/lib/formato";

/**
 * La boleta impresa (PDF), según el manual de muestras impresas del SII: una página, todo en texto salvo el timbre,
 * que va como imagen PNG de un código PDF417 con sus leyendas debajo. Se dibuja con la hoja del agua.
 */

const clp = (n: number) => `$${n.toLocaleString("es-CL")}`;
const fecha = (iso: string) => iso.split("-").reverse().join("/");
const rutConPuntos = (rut: string) => {
  const [cuerpo, dv] = (rutSii(rut) ?? rut).split("-");
  return `${Number(cuerpo).toLocaleString("es-CL")}-${dv}`;
};

/** El código de barras del timbre: PDF417 con corrección de errores 5 sobre los bytes del TED en ISO-8859-1. */
export function codigoDelTimbre(timbre: string): Promise<Buffer> {
  // `binarytext`: cada carácter es un byte, tal como se firmó. Las columnas dan una proporción cercana a 2,5 a 1.
  const opciones = { bcid: "pdf417", text: timbre, binarytext: true, eclevel: 5, columns: 15, scale: 4, paddingwidth: 0, paddingheight: 0 };
  // Los tipos de la librería no conocen las opciones propias de PDF417 ni distinguen la variante con promesa.
  return bwipjs.toBuffer(opciones) as unknown as Promise<Buffer>;
}

export async function boletaPdf(...datos: Parameters<typeof hojaDeBoleta>) {
  return hojaAguaPdf(await hojaDeBoleta(...datos));
}

/** Lo que lleva la hoja de la boleta electrónica: la usan el PDF y la vista en pantalla. */
export async function hojaDeBoleta(
  boleta: DatosBoleta,
  {
    emisor,
    timbre,
    resolucion,
    prueba,
    cobro,
  }: {
    emisor: Emisor;
    timbre: string;
    resolucion: { fecha: string; numero: number };
    /** Si es una muestra: la cruza con «PRUEBA SIN VALOR» y anota este texto abajo. */
    prueba?: string;
    /** Lo que el comité sabe de este cobro (lecturas, deuda, cómo pagar…). No es parte del documento tributario. */
    cobro?: ReciboDatos | null;
  }
): Promise<HojaAgua> {
  // En la hoja caben ocho líneas; el agua usa dos o tres.
  if (boleta.items.length > 8) throw new Error("La boleta impresa admite hasta 8 líneas.");
  const t = totales(boleta);
  const deuda = cobro ? resumenDeudaAnterior(cobro) : null;
  const pagado = cobro?.montoPagado ?? 0;
  const aPagar = Math.max(0, t.total - pagado) + (deuda?.suma ?? 0);
  const afecta = boleta.tipo === 39;
  const { receptor } = boleta;

  // Con subsidio, la ley pide mostrar por separado el precio total, lo subsidiado y lo que paga el socio.
  const montos: [string, string][] = [
    ...(boleta.subsidio || boleta.descuento
      ? ([
          ["Total servicio", clp(t.servicio)],
          ...(boleta.subsidio ? [["Subsidio municipal", `-${clp(boleta.subsidio)}`]] : []),
          ...(boleta.descuento ? [["Descuentos", `-${clp(boleta.descuento)}`]] : []),
        ] as [string, string][])
      : []),
    ...((afecta
      ? [["Neto", clp(t.neto!)], ["IVA 19 %", clp(t.iva!)], ...(t.exento ? [["Exento", clp(t.exento)]] : [])]
      : [["Exento", clp(t.exento!)]]) as [string, string][]),
    ["Total boleta", clp(t.total)],
    ...(pagado > 0 ? ([["Pagado", `-${clp(pagado)}`]] as [string, string][]) : []),
    ...(deuda ? deuda.lineas.map((l) => [`Saldo anterior ${l.etiqueta}`, clp(l.monto)] as [string, string]) : []),
  ];

  return {
    titulo: `Boleta electrónica N° ${boleta.folio}`,
    comite: {
      nombre: emisor.razonSocial,
      lineas: [emisor.giro, `${emisor.direccion}, ${emisor.comuna}`, ...(cobro?.comite.telefono ? [`Fono ${formatearTelefono(cobro.comite.telefono)}`] : [])],
      logo: cobro?.comite.logo ?? null,
    },
    recuadro: [`R.U.T.: ${rutConPuntos(emisor.rut)}`, afecta ? "BOLETA ELECTRÓNICA" : "BOLETA NO AFECTA O EXENTA", ...(afecta ? [] : ["ELECTRÓNICA"]), `N° ${boleta.folio}`],
    tributario: true,
    cliente: [
      ["Nombre", receptor.nombre],
      ["R.U.T.", rutConPuntos(receptor.rut)],
      ["Dirección", [receptor.direccion, receptor.comuna].filter(Boolean).join(", ")],
    ],
    numeroServicio: receptor.numeroCliente ?? null,
    periodo: cobro ? formatearPeriodo(cobro.periodo) : null,
    fechas: [
      ["Emisión", fecha(boleta.fecha)],
      ...(boleta.referencia ? ([["Referencia", boleta.referencia]] as [string, string][]) : []),
      ...(boleta.periodoDesde && boleta.periodoHasta ? ([["Desde", fecha(boleta.periodoDesde)], ["Hasta", fecha(boleta.periodoHasta)]] as [string, string][]) : []),
    ],
    lecturas: cobro
      ? [
          ...(cobro.lecturaAnterior !== null ? ([["Lectura anterior", String(cobro.lecturaAnterior)]] as [string, string][]) : []),
          ...(cobro.lecturaActual !== null ? ([["Lectura actual", String(cobro.lecturaActual)]] as [string, string][]) : []),
          ...(cobro.consumoM3 !== null ? ([["Consumo del período", `${cobro.consumoM3} m³`]] as [string, string][]) : []),
        ]
      : [],
    historial: cobro ? mesesDelGrafico(cobro.historial) : [],
    detalle: [
      ...boleta.items.map((item) => ({
        nombre: item.nombre,
        columnas:
          item.cantidad !== undefined
            ? `${item.cantidad.toLocaleString("es-CL")} ${item.unidad ?? ""}${item.precio !== undefined ? ` × $${item.precio.toLocaleString("es-CL", { maximumFractionDigits: 2 })}` : ""}`.trim()
            : undefined,
        monto: clp(item.monto),
      })),
      ...(boleta.subsidio ? [{ nombre: "Subsidio municipal", monto: `-${clp(boleta.subsidio)}` }] : []),
      ...(boleta.descuento ? [{ nombre: "Descuentos", monto: `-${clp(boleta.descuento)}` }] : []),
    ],
    comoPagar: cobro?.comite.infoPago?.trim() || null,
    nota: cobro?.comite.notaSocios?.trim() || null,
    aviso: cobro?.avisoCorte ?? null,
    totales: montos,
    // Pagada, en vez de $0; vencida, con la salida que tiene el socio.
    totalAPagar: ["TOTAL A PAGAR", cobro?.estado === "PAGADA" && aPagar === 0 ? "PAGADA" : clp(aPagar)],
    vencimiento: boleta.servicio === 3 ? null : fecha(boleta.vencimiento),
    estado: cobro?.estado === "VENCIDA" ? "Vencida · puede repactar" : null,
    timbre: {
      png: await codigoDelTimbre(timbre),
      leyendas: ["Timbre Electrónico SII", `Res. ${resolucion.numero} de ${resolucion.fecha.slice(0, 4)} - Verifique documento: www.sii.cl`],
    },
    portal: null,
    pie: cobro ? pieDelCliente(cobro) : [],
    notas: [...(prueba !== undefined ? [prueba] : []), "Generado con Facilapr · facilapr.cl"],
    marca: prueba !== undefined ? "PRUEBA SIN VALOR" : null,
  };
}

const TITULO_FACTURA: Record<number, { corto: string; recuadro: string[] }> = {
  33: { corto: "Factura electrónica", recuadro: ["FACTURA ELECTRÓNICA"] },
  34: { corto: "Factura no afecta o exenta electrónica", recuadro: ["FACTURA NO AFECTA O EXENTA", "ELECTRÓNICA"] },
  56: { corto: "Nota de débito electrónica", recuadro: ["NOTA DE DÉBITO ELECTRÓNICA"] },
  61: { corto: "Nota de crédito electrónica", recuadro: ["NOTA DE CRÉDITO ELECTRÓNICA"] },
};

export async function facturaPdf(...datos: Parameters<typeof hojaDeFactura>) {
  return hojaAguaPdf(await hojaDeFactura(...datos));
}

/** La factura o nota impresa: la misma hoja de la boleta, con el receptor como empresa y los montos netos. */
export async function hojaDeFactura(
  d: DatosFactura,
  { emisor, timbre, resolucion, prueba }: { emisor: EmisorFactura; timbre: string; resolucion: { fecha: string; numero: number }; prueba?: string }
): Promise<HojaAgua> {
  if (d.items.length > 8) throw new Error("El documento impreso admite hasta 8 líneas.");
  const t = totalesFactura(d);
  const nombre = TITULO_FACTURA[d.tipo] ?? { corto: `Documento ${d.tipo}`, recuadro: [`DOCUMENTO ${d.tipo}`] };
  const { receptor } = d;

  const totalesPie: [string, string][] = [
    ...(t.descuentoGlobal ? ([["Descuento", `-${clp(t.descuentoGlobal)}`]] as [string, string][]) : []),
    ...(t.neto ? ([["Neto", clp(t.neto)], ["IVA 19 %", clp(t.iva)]] as [string, string][]) : []),
    ...(t.exento ? ([["Exento", clp(t.exento)]] as [string, string][]) : []),
  ];
  const referencias = (d.referencias ?? []).filter((r) => r.tipo !== "SET").map((r) => ["Referencia", `${TITULO_FACTURA[Number(r.tipo)]?.corto ?? `Documento ${r.tipo}`} N° ${r.folio} del ${fecha(r.fecha)}`] as [string, string]);

  return {
    titulo: `${nombre.corto} N° ${d.folio}`,
    comite: { nombre: emisor.razonSocial, lineas: [emisor.giro, `${emisor.direccion}, ${emisor.comuna}`], logo: null },
    recuadro: [`R.U.T.: ${rutConPuntos(emisor.rut)}`, ...nombre.recuadro, `N° ${d.folio}`],
    tributario: true,
    cliente: [
      ["Señor(es)", receptor.razonSocial],
      ["R.U.T.", rutConPuntos(receptor.rut)],
      ["Giro", receptor.giro],
      ["Dirección", [receptor.direccion, receptor.comuna].filter(Boolean).join(", ")],
    ],
    numeroServicio: null,
    periodo: null,
    fechas: [["Emisión", fecha(d.fecha)], ...(d.vencimiento ? ([["Vencimiento", fecha(d.vencimiento)]] as [string, string][]) : []), ...referencias],
    lecturas: [],
    historial: [],
    detalle: d.items.map((i) => ({
      nombre: i.nombre,
      columnas: i.cantidad !== 1 || i.descuentoPct ? `${i.cantidad.toLocaleString("es-CL")} × ${clp(i.precio)}${i.descuentoPct ? ` −${i.descuentoPct} %` : ""}` : undefined,
      monto: clp(montoLinea(i)),
    })),
    comoPagar: null,
    nota: null,
    aviso: null,
    totales: totalesPie,
    totalAPagar: [d.tipo === 61 ? "TOTAL" : "TOTAL A PAGAR", clp(t.total)],
    vencimiento: null,
    estado: null,
    timbre: {
      png: await codigoDelTimbre(timbre),
      leyendas: ["Timbre Electrónico SII", `Res. ${resolucion.numero} de ${resolucion.fecha.slice(0, 4)} - Verifique documento: www.sii.cl`],
    },
    portal: null,
    pie: [],
    notas: [...(prueba !== undefined ? [prueba] : []), "Generado con Facilapr · facilapr.cl"],
    marca: prueba !== undefined ? "PRUEBA SIN VALOR" : null,
  };
}
