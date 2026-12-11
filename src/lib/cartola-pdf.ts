import { getDocumentProxy } from "unpdf";

/**
 * La cartola en PDF que entrega el banco (BancoEstado y otros con la misma forma): una tabla con Fecha, N° de
 * operación, Descripción, Abonos, Cargos y Saldo, a veces en varias páginas y con descripciones en dos líneas. El PDF
 * no guarda celdas, solo textos con su posición, así que se arman las filas por altura y los montos se asignan a su
 * columna por cercanía al título. Devuelve las filas como tabla, para que lib/cartola las lea igual que un Excel.
 */

export type ResultadoPdfCartola = {
  ok: true;
  filas: string[][];
  /** La fecha más reciente con año completo del PDF (p. ej. «Fecha Final 03/11/2026»): da el año a las fechas que vienen sin él. */
  referencia: string | null;
} | { ok: false; error: string; pideClave?: boolean };

type Texto = { x: number; y: number; s: string };

const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const esFecha = (s: string) => /^\d{1,2}[/.-]([a-zA-Z]{3,4}|\d{1,2})([/.-]\d{2,4})?$/.test(s);
const esMonto = (s: string) => /^-?\$\s?-?[\d.]+(,\d+)?$/.test(s) || /^-?[\d]{1,3}(\.\d{3})+(,\d+)?$/.test(s);

export async function leerPdfCartola(contenido: Uint8Array, clave?: string): Promise<ResultadoPdfCartola> {
  let paginas: Texto[][];
  try {
    const pdf = await getDocumentProxy(contenido, clave ? { password: clave } : {});
    paginas = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const contenidoPag = await (await pdf.getPage(n)).getTextContent();
      paginas.push(
        contenidoPag.items.flatMap((it) =>
          "str" in it && it.str.trim() ? [{ x: it.transform[4], y: it.transform[5], s: it.str.trim() }] : []
        )
      );
    }
  } catch (e) {
    const nombre = (e as { name?: string })?.name ?? "";
    if (nombre === "PasswordException") {
      return clave
        ? { ok: false, error: "La clave no es correcta.", pideClave: true }
        : { ok: false, error: "Este PDF tiene clave. Escríbela para abrirlo.", pideClave: true };
    }
    return { ok: false, error: "No pudimos leer el PDF. Prueba con la cartola en Excel o CSV." };
  }

  // Las filas de cada página, de arriba abajo; los textos a la misma altura (±3) son una fila.
  const filas: Texto[][] = [];
  for (const textos of paginas) {
    const ordenados = [...textos].sort((a, b) => b.y - a.y || a.x - b.x);
    let actual: Texto[] = [];
    for (const t of ordenados) {
      if (actual.length && Math.abs(actual[0].y - t.y) > 3) {
        filas.push(actual.sort((a, b) => a.x - b.x));
        actual = [];
      }
      actual.push(t);
    }
    if (actual.length) filas.push(actual.sort((a, b) => a.x - b.x));
  }

  // La fila de títulos: la que trae Fecha y Abonos o Cargos. Sus posiciones dicen en qué columna cae cada monto.
  let columnas: { abono: number | null; cargo: number | null; saldo: number | null; monto: number | null } | null = null;
  let inicio = 0;
  for (const [i, f] of filas.entries()) {
    const t = f.map((x) => ({ x: x.x, s: sinTildes(x.s) }));
    if (!t.some((x) => /^fecha/.test(x.s))) continue;
    const pos = (re: RegExp) => t.find((x) => re.test(x.s))?.x ?? null;
    const c = { abono: pos(/abono|deposito|credito/), cargo: pos(/cargo|giro|debito/), saldo: pos(/saldo/), monto: pos(/^monto|importe/) };
    if (c.abono !== null || c.cargo !== null || c.monto !== null) {
      columnas = c;
      inicio = i + 1;
      break;
    }
  }
  if (!columnas) return { ok: false, error: "No encontramos la tabla de movimientos en el PDF." };
  const posiciones = (Object.entries(columnas) as [keyof typeof columnas, number | null][]).filter((e): e is [keyof typeof columnas, number] => e[1] !== null);
  /** La columna de un monto: la del título más cercano (los montos van alineados a la derecha, cerca de su título). */
  const columnaDe = (x: number) => posiciones.reduce((a, b) => (Math.abs(b[1] - x) < Math.abs(a[1] - x) ? b : a))[0];

  const salida: string[][] = [["Fecha", "Documento", "Descripción", "Abonos", "Cargos", "Monto", "Saldo"]];
  let ultima: string[] | null = null;
  // Lo de antes de los títulos (datos del cliente, resumen) no son movimientos.
  for (const f of filas.slice(inicio)) {
    const fecha = f.find((t) => esFecha(t.s));
    if (!fecha) {
      // Una descripción en dos líneas: la segunda no trae fecha ni montos.
      if (ultima && !f.some((t) => esMonto(t.s)) && f.length <= 3) ultima[2] = `${ultima[2]} ${f.map((t) => t.s).join(" ")}`.trim();
      else ultima = null;
      continue;
    }
    const fila = [fecha.s, "", "", "", "", "", ""];
    const descripcion: string[] = [];
    for (const t of f) {
      if (t === fecha) continue;
      if (esMonto(t.s)) {
        const col = columnaDe(t.x);
        fila[col === "abono" ? 3 : col === "cargo" ? 4 : col === "monto" ? 5 : 6] = t.s;
      } else if (/^\d{4,}$/.test(t.s) && !fila[1] && descripcion.length === 0) fila[1] = t.s;
      else descripcion.push(t.s);
    }
    fila[2] = descripcion.join(" ");
    salida.push(fila);
    ultima = fila;
  }
  if (salida.length < 2) return { ok: false, error: "El PDF no trae movimientos." };

  let referencia: string | null = null;
  for (const t of paginas.flat()) {
    const m = t.s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
    if (!m) continue;
    const f = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (!referencia || f > referencia) referencia = f;
  }
  return { ok: true, filas: salida, referencia };
}
