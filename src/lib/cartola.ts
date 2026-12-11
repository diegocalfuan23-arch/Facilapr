/**
 * Lee la cartola que el comité baja de su banco (CSV, Excel o PDF, ya pasada a filas por lib/tabla) y la deja como
 * líneas con fecha, descripción y monto con signo. Los bancos chilenos no usan un formato común, así que se busca la
 * fila de títulos (Fecha, Descripción, Cargos, Abonos, Saldo…) y se lee lo que viene debajo. Sin base de datos: se
 * puede usar y probar en cualquier lado.
 */

export type LineaLeida = {
  fecha: string;
  descripcion: string;
  /** + abono (entró plata), − cargo (salió). */
  monto: number;
  saldo: number | null;
  documento: string | null;
  huella: string;
  posicion: number;
};

export type ResultadoCartola = { ok: true; lineas: LineaLeida[] } | { ok: false; error: string };

const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

type Columnas = { fecha: number; descripcion: number; documento: number; cargo: number; abono: number; monto: number; saldo: number };

/** Qué columna es cuál, mirando los títulos. -1 si no está. */
function columnasDe(fila: string[]): Columnas | null {
  const t = fila.map(sinTildes);
  const buscar = (re: RegExp, excluir: number[] = []) => t.findIndex((c, i) => c !== "" && re.test(c) && !excluir.includes(i));
  const fecha = buscar(/^fecha|fecha$|^dia$/);
  if (fecha < 0) return null;
  const cargo = buscar(/cargo|giro|debito|egreso|retiro/);
  const abono = buscar(/abono|deposito|credito|ingreso/);
  const saldo = buscar(/saldo/);
  const monto = buscar(/^monto|importe|^valor/, [saldo]);
  if (cargo < 0 && abono < 0 && monto < 0) return null;
  const documento = buscar(/documento|operacion|n[°ºo.]* ?doc|^n[°ºo.]*$|folio|serie/, [fecha]);
  const descripcion = buscar(/descripcion|detalle|glosa|concepto|movimiento|transaccion|referencia/, [documento, cargo, abono, monto]);
  return { fecha, descripcion, documento, cargo, abono, monto, saldo };
}

/** «$1.234», «-1.234», «(1.234)», «1.234,00» o 1234 → entero en pesos. Null si la celda no trae un número. */
export function montoDe(texto: string | undefined): number | null {
  if (!texto) return null;
  let t = texto.replace(/\s|\$|clp/gi, "");
  if (!t) return null;
  const negativo = /^-|^\(.*\)$|-$/.test(t);
  t = t.replace(/[()-]/g, "");
  // Coma decimal (formato chileno): se descartan los centavos.
  t = t.replace(/,\d{1,2}$/, "");
  // Punto decimal con 1 o 2 decimales (un Excel en inglés): también.
  if (/^\d+\.\d{1,2}$/.test(t)) t = t.replace(/\.\d+$/, "");
  t = t.replace(/[.,]/g, "");
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return negativo ? -n : n;
}

const MESES: Record<string, number> = {
  ene: 1, jan: 1, feb: 2, mar: 3, abr: 4, apr: 4, may: 5, jun: 6, jul: 7, ago: 8, aug: 8,
  sep: 9, set: 9, oct: 10, nov: 11, dic: 12, dec: 12,
};

/** dd/mm/aaaa, dd-mm-aa, aaaa-mm-dd o dd/mm (sin año) → AAAA-MM-DD. Null si no es una fecha. */
export function fechaDe(texto: string | undefined, hoy: string): string | null {
  if (!texto) return null;
  const t = texto.trim();
  const dos = (n: number) => String(n).padStart(2, "0");
  const armar = (a: number, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const f = new Date(Date.UTC(a, m - 1, d));
    return f.getUTCMonth() === m - 1 ? `${a}-${dos(m)}-${dos(d)}` : null;
  };
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return armar(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (m) return armar(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  // Mes en letras: «03/Sep», «03-sep-2026», «3 Sep».
  m = sinTildes(t).match(/^(\d{1,2})[/.\s-]([a-z]{3,4})\.?(?:[/.\s-](\d{2,4}))?$/);
  if (m) {
    const mes = MESES[m[2].slice(0, 3)];
    if (!mes) return null;
    if (m[3]) return armar(m[3].length === 2 ? 2000 + +m[3] : +m[3], mes, +m[1]);
    const anio = +hoy.slice(0, 4);
    const f = armar(anio, mes, +m[1]);
    return f && f > hoy ? armar(anio - 1, mes, +m[1]) : f;
  }
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})$/);
  if (m) {
    // Sin año: el de hoy, salvo que quede en el futuro (una cartola de diciembre leída en enero).
    const anio = +hoy.slice(0, 4);
    const f = armar(anio, +m[2], +m[1]);
    return f && f > hoy ? armar(anio - 1, +m[2], +m[1]) : f;
  }
  return null;
}

export function leerCartola(filas: string[][], hoy: string): ResultadoCartola {
  let cols: Columnas | null = null;
  let inicio = -1;
  for (let i = 0; i < Math.min(filas.length, 60); i++) {
    cols = columnasDe(filas[i]);
    if (cols) {
      inicio = i + 1;
      break;
    }
  }
  if (!cols) {
    return { ok: false, error: "No encontramos los títulos de la cartola. Debe tener una fila con «Fecha» y «Cargos», «Abonos» o «Monto»." };
  }

  const lineas: LineaLeida[] = [];
  const vistas = new Map<string, number>();
  for (let i = inicio; i < filas.length; i++) {
    const f = filas[i];
    const fecha = fechaDe(f[cols.fecha], hoy);
    // Las filas sin fecha son totales, saldos de arrastre o líneas de adorno.
    if (!fecha) continue;
    let monto: number | null = null;
    if (cols.cargo >= 0 || cols.abono >= 0) {
      const cargo = cols.cargo >= 0 ? montoDe(f[cols.cargo]) : null;
      const abono = cols.abono >= 0 ? montoDe(f[cols.abono]) : null;
      if (abono) monto = Math.abs(abono);
      else if (cargo) monto = -Math.abs(cargo);
    }
    if (monto === null && cols.monto >= 0) monto = montoDe(f[cols.monto]);
    if (!monto) continue;

    const descripcion =
      (cols.descripcion >= 0 ? f[cols.descripcion]?.trim() : "") ||
      f.filter((_, k) => ![cols.fecha, cols.cargo, cols.abono, cols.monto, cols.saldo, cols.documento].includes(k)).join(" ").trim() ||
      (monto > 0 ? "Abono" : "Cargo");
    const documento = cols.documento >= 0 ? f[cols.documento]?.trim() || null : null;
    const saldo = cols.saldo >= 0 ? montoDe(f[cols.saldo]) : null;

    // Dos líneas idénticas en el mismo archivo son dos operaciones distintas: se numeran.
    const base = [fecha, monto, sinTildes(descripcion).replace(/\s+/g, " "), documento ?? "", saldo ?? ""].join("|");
    const n = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, n);
    lineas.push({ fecha, descripcion: descripcion.slice(0, 300), monto, saldo, documento: documento?.slice(0, 60) ?? null, huella: `${base}|${n}`, posicion: lineas.length });
  }

  if (lineas.length === 0) return { ok: false, error: "La cartola no trae movimientos con fecha y monto." };
  return { ok: true, lineas };
}
