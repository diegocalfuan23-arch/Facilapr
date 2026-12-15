/**
 * Lee el set de pruebas de factura que el SII entrega al certificarse (Set Básico o Set Factura Exenta), tal como viene
 * pegado: cada «CASO 5238852-1» con su documento, sus líneas y, en las notas, el caso que corrigen. Sin base de datos.
 * Los libros de ventas y de compras del mismo archivo se ignoran.
 */

export type LineaDeCaso = { nombre: string; cantidad: number; precio?: number; descuentoPct?: number; exento?: boolean };
export type CasoFactura = {
  /** «5238852-1»: el número de atención y el del caso. */
  id: string;
  atencion: string;
  nroCaso: number;
  tipo: 33 | 34 | 56 | 61;
  items: LineaDeCaso[];
  descuentoGlobalPct?: number;
  /** En una nota: el caso que corrige, con el código de referencia (1 anula, 2 corrige texto, 3 corrige montos) y su razón. */
  ref?: { caso: string; codRef: 1 | 2 | 3; razon: string };
};

const MAXIMO_DE_CASOS = 40;
const SET = /^SET\s+(.+?)\s*-\s*N[ÚU]MERO\s+DE\s+ATENCI[ÓO]N\s*:\s*(\d+)/i;
const CASO = /^CASO\s+(\d+)-(\d+)\b/i;
/** El nombre puede traer números («ITEM 2 AFECTO»): al final van la cantidad, el precio y el descuento, en ese orden. */
const LINEA = /^(.*?\S)\s+(\d[\d.]*)(?:\s+(\d[\d.]*))?(?:\s+(\d+(?:,\d+)?)\s*%)?\s*$/;

const numero = (s: string) => Number(s.replaceAll(".", ""));

function tipoDe(documento: string): CasoFactura["tipo"] | null {
  const d = documento.toUpperCase();
  if (d.includes("NOTA DE CREDITO") || d.includes("NOTA DE CRÉDITO")) return 61;
  if (d.includes("NOTA DE DEBITO") || d.includes("NOTA DE DÉBITO")) return 56;
  if (d.includes("FACTURA") && (d.includes("EXENTA") || d.includes("NO AFECTA"))) return 34;
  if (d.includes("FACTURA") && !d.includes("COMPRA")) return 33;
  return null;
}

/** 1 anula, 3 corrige montos (devolución, descuento…) y 2 corrige un texto (el giro, la dirección…). */
function codigoDe(razon: string): 1 | 2 | 3 {
  const r = razon.toUpperCase();
  if (r.includes("ANULA")) return 1;
  if (r.includes("MONTO") || r.includes("DEVOLUCION") || r.includes("DEVOLUCIÓN") || r.includes("DESCUENTO")) return 3;
  if (r.includes("CORRIGE")) return 2;
  return 3;
}

export function leerSetFactura(texto: string) {
  const casos: CasoFactura[] = [];
  const errores: string[] = [];
  let conjunto: string | null = null;
  let caso: CasoFactura | null = null;
  let razon: string | null = null;
  let referencia: string | null = null;

  const cerrar = () => {
    if (!caso) return;
    if (referencia && razon) caso.ref = { caso: referencia, codRef: codigoDe(razon), razon: razon.trim() };
    else if (caso.tipo === 56 || caso.tipo === 61) errores.push(`CASO ${caso.id}: una nota sin referencia ni razón.`);
    if ((caso.tipo === 33 || caso.tipo === 34) && caso.items.length === 0) errores.push(`CASO ${caso.id}: sin líneas.`);
  };

  for (const cruda of texto.split(/\r?\n/)) {
    const linea = cruda.trim();
    const nuevoSet = linea.match(SET);
    if (nuevoSet) {
      cerrar();
      caso = null;
      // Solo el básico y el de factura exenta tienen casos que emitir; los libros se arman aparte.
      conjunto = /LIBRO|EXPORTACI|LIQUIDACI|COMPRA|GU[ÍI]A/i.test(nuevoSet[1]) ? null : nuevoSet[2];
      continue;
    }
    if (!conjunto) continue;

    const nuevo = linea.match(CASO);
    if (nuevo) {
      cerrar();
      caso = { id: `${nuevo[1]}-${nuevo[2]}`, atencion: nuevo[1], nroCaso: Number(nuevo[2]), tipo: 33, items: [] };
      casos.push(caso);
      razon = null;
      referencia = null;
      continue;
    }
    if (!caso || !linea || /^=+$/.test(linea) || /^-+$/.test(linea)) continue;

    const documento = linea.match(/^DOCUMENTO\s+(.+)$/i);
    if (documento) {
      const tipo = tipoDe(documento[1]);
      if (!tipo) errores.push(`CASO ${caso.id}: no conozco el documento «${documento[1].trim()}».`);
      else caso.tipo = tipo;
      continue;
    }
    const ref = linea.match(/^REFERENCIA\s+.*?CASO\s+(\d+-\d+)/i);
    if (ref) {
      referencia = ref[1];
      continue;
    }
    const motivo = linea.match(/^RAZON\s+REFERENCIA\s+(.+)$/i);
    if (motivo) {
      razon = motivo[1];
      continue;
    }
    const global = linea.match(/^DESCUENTO\s+GLOBAL\b.*?(\d+(?:,\d+)?)\s*%/i);
    if (global) {
      caso.descuentoGlobalPct = Number(global[1].replace(",", "."));
      continue;
    }
    // Encabezados de la tabla.
    if (/^ITEM\s+CANTIDAD/i.test(linea)) continue;

    const partes = linea.match(LINEA);
    if (partes) {
      const [, nombre, cantidad, precio, descuento] = partes;
      caso.items.push({
        nombre: nombre.trim(),
        cantidad: numero(cantidad),
        ...(precio ? { precio: numero(precio) } : {}),
        ...(descuento ? { descuentoPct: Number(descuento.replace(",", ".")) } : {}),
        ...(/EXENTO/i.test(nombre) && !/AFECTO/i.test(nombre) ? { exento: true } : {}),
      });
      continue;
    }
    if (/\d/.test(linea)) errores.push(`CASO ${caso.id}: no entendí «${linea.slice(0, 60)}».`);
  }
  cerrar();

  if (casos.length > MAXIMO_DE_CASOS) errores.push(`Son más de ${MAXIMO_DE_CASOS} casos.`);
  if (new Set(casos.map((c) => c.id)).size !== casos.length) errores.push("Hay casos repetidos.");
  for (const c of casos) {
    if (c.ref && !casos.some((x) => x.id === c.ref!.caso)) errores.push(`CASO ${c.id}: corrige el caso ${c.ref.caso}, que no está en el set.`);
  }
  return { casos, errores };
}
