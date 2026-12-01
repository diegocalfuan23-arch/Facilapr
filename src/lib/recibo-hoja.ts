import { formatearPeriodo } from "@/lib/boletas";
import { formatearRut } from "@/lib/formato";
import type { ReciboDatos } from "@/lib/recibo";

/** Cómo se escriben en la hoja del agua los datos del cobro: lo usan el recibo y la boleta electrónica. */

export const pesos = (n: number) => `$${n.toLocaleString("es-CL")}`;

export function datosDelCliente(socio: ReciboDatos["socio"]): [string, string][] {
  return [
    ["Nombre", socio.nombre],
    ...(socio.rut ? ([["R.U.T.", formatearRut(socio.rut)]] as [string, string][]) : []),
    ...(socio.direccion ? ([["Dirección", socio.direccion]] as [string, string][]) : []),
  ];
}

/** «Nov», «Dic»… para las barras del gráfico. */
export const mesesDelGrafico = (historial: ReciboDatos["historial"]) => historial.map((h) => ({ mes: formatearPeriodo(h.periodo).slice(0, 3), m3: h.m3 }));

export function pieDelCliente(r: Pick<ReciboDatos, "socio" | "ruta">) {
  return [
    `Tipo de cliente: ${r.socio.tipo === "USUARIO" ? "Usuario" : "Socio"}`,
    `Tarifa: ${r.socio.uso === "COMERCIAL" ? "Comercial" : "Residencial"}`,
    ...(r.ruta ? [`Ruta: ${r.ruta}`] : []),
  ];
}
