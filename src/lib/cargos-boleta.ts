/** Cargos y descuentos adicionales de una boleta (multas, cuota de incorporación…). Sin base de datos. */

export const CONCEPTOS_MAX = 60;
export const MONTO_CARGO_MAX = 10_000_000;

export type CargoLinea = { concepto: string; monto: number };

/** Lo que suman los cargos (los positivos) y lo que restan los descuentos (los negativos, como número positivo). */
export function partirCargos(cargos: CargoLinea[]) {
  const sumas = cargos.filter((c) => c.monto > 0);
  const descuentos = cargos.filter((c) => c.monto < 0);
  return {
    sumas,
    descuentos,
    cargosTotal: sumas.reduce((s, c) => s + c.monto, 0),
    descuentosTotal: descuentos.reduce((s, c) => s - c.monto, 0),
  };
}
