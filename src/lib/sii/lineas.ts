/** Qué lleva en la boleta electrónica cada boleta del comité, y cuáles todavía no se pueden emitir. Sin base de datos. */

import { formatearPeriodo, OBSERVACION_CORTADO } from "@/lib/boletas";
import type { DatosBoleta } from "@/lib/sii/dte/boleta";
import { rutSii, texto } from "@/lib/sii/dte/xml";
import { partirCargos, type CargoLinea } from "@/lib/cargos-boleta";

export type BoletaPorEmitir = {
  periodo: string;
  montoTotal: number;
  montoSubsidio: number;
  /** Lo que suman (+) o restan (−) los cargos y descuentos adicionales; `montoTotal` ya lo trae incluido. */
  montoCargos: number;
  /** Esos cargos y descuentos, uno por uno. */
  cargos: CargoLinea[];
  cargoFijo: number | null;
  valorM3: number | null;
  consumoM3: number | null;
  observacion: string | null;
  socio: { nombre: string; rut: string | null; direccion: string | null; numeroCliente: string | null; pideFactura: boolean };
};

/** Por qué esta boleta no se emite; null si se puede. Se revisa antes de gastar un folio. */
export function motivoParaNoEmitir(b: BoletaPorEmitir): string | null {
  // Una deuda de antes puede tener ya su documento: emitirla la declararía dos veces.
  if (b.observacion === "Deuda anterior") return "Es una deuda anterior";
  // El cargo fijo de un socio cortado queda como deuda: emitirlo al SII lo decide el comité con su contador.
  if (b.observacion === OBSERVACION_CORTADO) return "Servicio cortado";
  // A quien pide factura le corresponde ese documento: una boleta declararía la venta con el equivocado.
  if (b.socio.pideFactura) return "Pide factura";
  // El socio no paga nada: no hay venta que declararle a él, solo la factura a la municipalidad.
  if (b.montoTotal <= 0) return b.montoSubsidio > 0 ? "El subsidio cubre todo" : "Monto en cero";
  if (!b.socio.rut || !rutSii(b.socio.rut)) return "Falta el RUT";
  if (!texto(b.socio.direccion ?? "", 70)) return "Falta la dirección";
  return null;
}

/**
 * El detalle, con el precio completo (el subsidio y los descuentos se rebajan aparte): cargo fijo y consumo cuando lo
 * suman, más una línea por cada cargo adicional (multa, cuota…); si el monto se escribió a mano, una sola línea de agua.
 */
export function lineasDeBoleta(b: BoletaPorEmitir): DatosBoleta["items"] {
  const consumo = `Consumo de agua ${formatearPeriodo(b.periodo)}`;
  const { cargoFijo, valorM3, consumoM3 } = b;
  const { sumas, cargosTotal, descuentosTotal } = partirCargos(b.cargos);
  // Lo que cuesta el agua sola: el total más lo que pone la municipalidad y lo que se descontó, menos lo que se cargó.
  const completo = b.montoTotal + b.montoSubsidio + descuentosTotal - cargosTotal;
  const adicionales = sumas.map((c) => ({ nombre: c.concepto, monto: c.monto }));
  if (cargoFijo !== null && valorM3 !== null && consumoM3 !== null && consumoM3 >= 0 && cargoFijo + consumoM3 * valorM3 === completo) {
    return [
      ...(cargoFijo > 0 ? [{ nombre: "Cargo fijo", monto: cargoFijo }] : []),
      // Sin consumo no hay cantidad que mostrar: el SII no acepta cantidades en cero.
      ...(consumoM3 > 0 && valorM3 > 0 ? [{ nombre: consumo, monto: consumoM3 * valorM3, cantidad: consumoM3, precio: valorM3, unidad: "m3" }] : []),
      ...adicionales,
    ];
  }
  return [...(completo > 0 ? [{ nombre: consumo, monto: completo }] : []), ...adicionales];
}
