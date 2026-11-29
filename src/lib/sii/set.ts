/**
 * Lee el set de pruebas que el SII le entrega a cada comité para certificarse, tal como viene pegado: los casos
 * («CASO-1») y bajo cada uno sus líneas («nombre  cantidad  precio»). Sin base de datos.
 */

export type LineaDeSet = { nombre: string; monto: number; cantidad: number; precio: number; unidad?: string; exento?: boolean };
export type CasoDeSet = { numero: string; items: LineaDeSet[] };

const MAXIMO_DE_CASOS = 50;
/** La boleta impresa admite hasta 8 líneas. */
const MAXIMO_DE_LINEAS = 8;

const CASO = /^CASO[\s-]*(\d+(?:-\d+)?)\b/i;
/** El nombre puede traer números («item exento 2»): la cantidad y el precio son los dos últimos. */
const LINEA = /^(.*?\S)\s+(\d{1,6}(?:,\d{1,3})?)\s+\$?\s*(\d{1,3}(?:\.\d{3})+|\d{1,9})$/;
const UNIDAD = /unidad\s+de\s+medida\s+en\s+([A-Za-z0-9]{1,4})\b/i;

export function leerSet(texto: string) {
  const casos: CasoDeSet[] = [];
  const errores: string[] = [];
  let caso: CasoDeSet | null = null;

  for (const cruda of texto.split(/\r?\n/)) {
    const linea = cruda.trim();
    // Desde aquí el archivo trae instrucciones y ejemplos («<RazonRef> CASO-1»), no casos.
    if (/^observaciones\s+generales/i.test(linea)) break;
    const nuevo = linea.match(CASO);
    if (nuevo) {
      caso = { numero: nuevo[1], items: [] };
      casos.push(caso);
      continue;
    }
    // Lo anterior al primer caso son los títulos del archivo.
    if (!caso || !linea) continue;

    const unidad = linea.match(UNIDAD);
    if (unidad) {
      for (const item of caso.items) item.unidad = unidad[1];
      continue;
    }
    const partes = linea.match(LINEA);
    if (partes) {
      const cantidad = Number(partes[2].replace(",", "."));
      const precio = Number(partes[3].replaceAll(".", ""));
      const monto = Math.round(cantidad * precio);
      if (monto > 0) {
        caso.items.push({ nombre: partes[1], cantidad, precio, monto, ...(/exent[oa]/i.test(partes[1]) ? { exento: true } : {}) });
        continue;
      }
    }
    // Encabezados de la tabla, separadores y observaciones sin cifras no son líneas.
    if (/\d/.test(linea) && !/^observaci/i.test(linea)) errores.push(`CASO ${caso.numero}: no entendí «${linea.slice(0, 60)}»`);
  }

  if (casos.length > MAXIMO_DE_CASOS) errores.push(`Son más de ${MAXIMO_DE_CASOS} casos.`);
  if (new Set(casos.map((c) => c.numero)).size !== casos.length) errores.push("Hay casos repetidos.");
  for (const c of casos) {
    if (c.items.length === 0) errores.push(`CASO ${c.numero}: sin líneas.`);
    if (c.items.length > MAXIMO_DE_LINEAS) errores.push(`CASO ${c.numero}: más de ${MAXIMO_DE_LINEAS} líneas.`);
  }
  return { casos, errores };
}
