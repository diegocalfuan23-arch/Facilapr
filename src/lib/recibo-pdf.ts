import { formatearPeriodo, saldo } from "@/lib/boletas";
import { formatearRut, formatearTelefono } from "@/lib/formato";
import { hojaAguaPdf, type HojaAgua } from "@/lib/hoja-agua";
import { resumenDeudaAnterior, type ReciboDatos } from "@/lib/recibo";
import { datosDelCliente, mesesDelGrafico, pieDelCliente, pesos } from "@/lib/recibo-hoja";

export { dibujarLogo, nombreEnEncabezado, seguro } from "@/lib/pdf-comun";

/**
 * El recibo de agua en PDF. Es el comprobante de cobro del comité, no un documento tributario. Se dibuja con la misma
 * hoja que la boleta electrónica.
 */

const fecha = new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "2-digit", year: "numeric" });

const ESTADO_TEXTO = {
  PENDIENTE: "Pendiente de pago",
  PAGADA: "Pagada",
  VENCIDA: "Vencida",
  ANULADA: "Anulada",
} as const;

export const generarReciboPdf = (r: ReciboDatos): Promise<Uint8Array> => hojaAguaPdf(hojaDeRecibo(r));

/** Lo que lleva la hoja del recibo: la usan el PDF y la vista en pantalla. */
export function hojaDeRecibo(r: ReciboDatos): HojaAgua {
  const anterior = resumenDeudaAnterior(r);
  const porPagar = r.estado === "ANULADA" ? r.montoTotal : saldo(r.montoTotal, r.montoPagado);
  const conDesglose = r.cargoFijo !== null && r.valorM3 !== null && r.consumoM3 !== null;
  const cargosNeto = r.cargos.reduce((s, c) => s + c.monto, 0);

  return {
    titulo: `Recibo de agua ${formatearPeriodo(r.periodo)} - ${r.socio.nombre}`,
    comite: {
      nombre: r.comite.nombre,
      lineas: [
        r.comite.razonSocial,
        [r.comite.direccion, r.comite.comuna].filter(Boolean).join(", "),
        r.comite.telefono ? `Fono ${formatearTelefono(r.comite.telefono)}` : null,
      ].filter((l): l is string => Boolean(l)),
      logo: r.comite.logo,
    },
    recuadro: [r.comite.rut ? `R.U.T.: ${formatearRut(r.comite.rut)}` : "COMPROBANTE DE COBRO", "RECIBO DE AGUA", `N° ${r.id.slice(-8).toUpperCase()}`],
    tributario: false,
    cliente: datosDelCliente(r.socio),
    numeroServicio: r.socio.numeroCliente,
    periodo: formatearPeriodo(r.periodo),
    fechas: [["Emisión", fecha.format(r.fechaEmision)]],
    lecturas: [
      ...(r.lecturaAnterior !== null ? ([["Lectura anterior", String(r.lecturaAnterior)]] as [string, string][]) : []),
      ...(r.lecturaActual !== null ? ([["Lectura actual", String(r.lecturaActual)]] as [string, string][]) : []),
      ...(r.consumoM3 !== null ? ([["Consumo del período", `${r.consumoM3} m³`]] as [string, string][]) : []),
    ],
    historial: mesesDelGrafico(r.historial),
    detalle: [
      ...(conDesglose
        ? [
            { nombre: "Cargo fijo", monto: pesos(r.cargoFijo!) },
            { nombre: "Consumo de agua", columnas: `${r.consumoM3} m³ × ${pesos(r.valorM3!)}`, monto: pesos(r.consumoM3! * r.valorM3!) },
          ]
        : [{ nombre: "Servicio de agua potable", monto: pesos(r.montoTotal + r.montoSubsidio - cargosNeto) }]),
      ...r.cargos.map((c) => ({ nombre: c.concepto, monto: c.monto < 0 ? `-${pesos(-c.monto)}` : pesos(c.monto) })),
      ...(r.montoSubsidio > 0 ? [{ nombre: "Subsidio municipal", monto: `-${pesos(r.montoSubsidio)}` }] : []),
    ],
    comoPagar: r.comite.infoPago?.trim() || null,
    nota: r.comite.notaSocios?.trim() || null,
    aviso: r.estado === "ANULADA" ? "RECIBO ANULADO" : r.avisoCorte,
    totales: [
      ["Total del período", pesos(r.montoTotal)],
      ...(r.montoPagado > 0 ? ([["Pagado", `-${pesos(r.montoPagado)}`]] as [string, string][]) : []),
      ...(anterior ? anterior.lineas.map((l) => [`Deuda ${l.etiqueta}`, pesos(l.monto)] as [string, string]) : []),
    ],
    totalAPagar: ["TOTAL A PAGAR", pesos(anterior ? anterior.totalAPagar : porPagar)],
    vencimiento: fecha.format(r.fechaVencimiento),
    estado: ESTADO_TEXTO[r.estado],
    timbre: null,
    portal: r.portal ? { png: Buffer.from(r.portal.qr.split(",")[1], "base64"), direccion: r.portal.corta } : null,
    pie: pieDelCliente(r),
    notas: ["Comprobante de cobro del comité. No es un documento tributario del SII.", "Generado con Facilapr · facilapr.cl"],
    marca: null,
  };
}
