import { and, asc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { user } from "@/lib/db/auth-schema";
import { boletas, lineasCartola, lineasCartolaPagos, movimientos, pagos, socios } from "@/lib/db/schema";
import { textoConcepto } from "@/lib/pagos";
import { bolsillosAl, diaVecino, esMedioBanco, mesVecino, TIPO_DEPOSITO, TIPO_GIRO } from "@/lib/finanzas";

/**
 * Conciliación bancaria: lo que dice la cartola del banco contra lo que el comité anotó como pasado por el banco
 * (pagos de socios por transferencia u otro medio bancario, ingresos y egresos de Caja con esos medios, giros y
 * depósitos). Una línea se enlaza con un movimiento de Caja o con uno o más pagos (una transferencia que paga varias
 * boletas); cada registro del libro, con una sola línea.
 */

/**
 * Algo del libro que pasó por el banco. `clave`: «pago:<id>», «mov:<id>» o «pagos:<id>,<id>» (varios pagos de un
 * mismo socio el mismo día, que juntos son una transferencia). Monto con signo, como en la cartola.
 */
export type ItemLibro = { clave: string; fecha: string; monto: number; texto: string; detalle: string | null; socioId?: string | null };

/** Un socio que podría ser quien transfirió, con lo que debe. */
export type SocioConciliacion = { id: string; nombre: string; numeroCliente: string | null; deuda: number; /** Lo que falta de cada boleta impaga, de la más antigua a la más nueva. */ boletas: number[] };

export type LineaConciliacion = {
  id: string;
  fecha: string;
  descripcion: string;
  monto: number;
  saldo: number | null;
  documento: string | null;
  estado: "PENDIENTE" | "CONCILIADA" | "IGNORADA";
  /** Con qué está conciliada. */
  enlace: ItemLibro | null;
  /** Lo que se sugiere enlazar, si es pendiente y hay algo que calce. */
  sugerencia: ItemLibro | null;
  /** Un abono sin registro cuyo nombre en la cartola calza con un socio: se le puede registrar el pago desde aquí. */
  socioSugerido: SocioConciliacion | null;
  /** Cuando la glosa calza con más de una persona: los socios entre los que hay que elegir. */
  candidatos: SocioConciliacion[];
  /** Quién la concilió o ignoró, y cuándo (ISO). */
  conciliadaPor: string | null;
  conciliadaAt: string | null;
};

export type DatosConciliacion = {
  mes: string;
  lineas: LineaConciliacion[];
  /** Lo del libro del mes que no está conciliado ni sugerido: pasó en el libro pero no aparece en la cartola. */
  sinCartola: ItemLibro[];
  /** Lo del libro que se puede enlazar a mano (sin conciliar, de este mes y los vecinos). */
  disponibles: ItemLibro[];
  /** Los socios, para registrar el pago de un abono a mano. */
  socios: SocioConciliacion[];
  /** Último saldo que trae la cartola del mes. */
  saldoBanco: number | null;
  /** Lo que dice el libro que hay en el banco al final del mismo día. Null si no hay saldo inicial en Caja. */
  saldoLibro: number | null;
  /** El día de esos saldos. */
  alDia: string | null;
};

/** Días de diferencia que se aceptan entre la cartola y el libro para sugerir un cruce (una transferencia del viernes llega el lunes). */
const TOLERANCIA_DIAS = 5;

const diasEntre = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

const VACIAS = new Set(["de", "del", "la", "las", "los", "el", "y", "e", "spa", "ltda", "sa", "a"]);
/** Las palabras de un nombre o de una glosa, sin tildes ni mayúsculas. */
const palabras = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((p) => p.length >= 2 && !VACIAS.has(p));

/** Lo que queda de la glosa al sacar lo que pone el banco («TEF DE», «TRANSFERENCIA DE», «ABONO»…). */
function nombreEnGlosa(descripcion: string): string[] {
  const sinPrefijo = descripcion.replace(/^\s*(tef|trf|transf\w*|transferencia|abono|deposito|dep|pago)\b(\s+(de|desde))?/i, " ");
  return palabras(sinPrefijo);
}

/**
 * Cuánto se parece la glosa del banco al nombre del socio: las palabras que coinciden. La última palabra de la glosa
 * suele venir cortada («CALFUAN CALFU»), así que basta con que sea el comienzo de una del nombre.
 */
function parecido(glosa: string[], nombre: string[]): number {
  let n = 0;
  glosa.forEach((p, i) => {
    const ultima = i === glosa.length - 1;
    if (nombre.some((q) => q === p || (ultima && p.length >= 3 && q.startsWith(p)))) n++;
  });
  return n;
}

/** El socio que la glosa nombra, si es uno solo (con al menos dos palabras en común). Varios arranques del mismo nombre cuentan como uno. */
export function socioDeGlosa<S extends { nombre: string; deuda: number }>(descripcion: string, lista: S[]): S | null {
  const glosa = nombreEnGlosa(descripcion);
  if (glosa.length < 2) return null;
  let mejor: S[] = [];
  let puntaje = 1;
  for (const s of lista) {
    const p = parecido(glosa, palabras(s.nombre));
    if (p > puntaje) {
      puntaje = p;
      mejor = [s];
    } else if (p === puntaje && p > 1) mejor.push(s);
  }
  if (mejor.length === 0) return null;
  const nombres = new Set(mejor.map((s) => palabras(s.nombre).join(" ")));
  if (nombres.size > 1) return null;
  // Del mismo nombre (varios arranques), el que debe más.
  return [...mejor].sort((a, b) => b.deuda - a.deuda)[0];
}

/** Los socios que empatan en el nombre de la glosa (dos o más personas distintas): no se puede saber cuál fue. */
export function sociosEmpatados<S extends { nombre: string }>(descripcion: string, lista: S[]): S[] {
  const glosa = nombreEnGlosa(descripcion);
  if (glosa.length < 1) return [];
  let mejor: S[] = [];
  let puntaje = 0;
  for (const s of lista) {
    const p = parecido(glosa, palabras(s.nombre));
    if (p > puntaje) {
      puntaje = p;
      mejor = [s];
    } else if (p === puntaje && p > 0) mejor.push(s);
  }
  const personas = new Set(mejor.map((s) => palabras(s.nombre).join(" ")));
  return puntaje >= 2 && personas.size > 1 ? mejor.slice(0, 4) : [];
}

/** Lo del libro que pasó por el banco entre `desde` (incluido) y `hasta` (excluido). */
export async function libroBanco(aprId: string, desde: string, hasta: string): Promise<ItemLibro[]> {
  const diaChile = sql<string>`to_char((${pagos.fecha} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM-DD')`;
  const [deSocios, deCaja] = await Promise.all([
    db
      .select({
        id: pagos.id,
        dia: diaChile,
        monto: pagos.monto,
        medio: pagos.medio,
        referencia: pagos.referencia,
        concepto: pagos.concepto,
        descripcion: pagos.descripcion,
        periodo: boletas.periodo,
        socio: socios.nombre,
        socioId: socios.id,
      })
      .from(pagos)
      .leftJoin(boletas, eq(pagos.boletaId, boletas.id))
      .innerJoin(socios, eq(socios.id, sql`coalesce(${pagos.socioId}, ${boletas.socioId})`))
      .where(and(eq(socios.aprId, aprId), sql`${diaChile} >= ${desde}`, sql`${diaChile} < ${hasta}`))
      .orderBy(asc(pagos.fecha)),
    db
      .select({ id: movimientos.id, tipo: movimientos.tipo, fecha: movimientos.fecha, monto: movimientos.monto, medio: movimientos.medio, concepto: movimientos.concepto, contraparte: movimientos.contraparte, referencia: movimientos.referencia })
      .from(movimientos)
      .where(and(eq(movimientos.aprId, aprId), inArray(movimientos.tipo, ["INGRESO", "EGRESO", TIPO_GIRO, TIPO_DEPOSITO]), gte(movimientos.fecha, desde), lt(movimientos.fecha, hasta)))
      .orderBy(asc(movimientos.fecha)),
  ]);

  const items: ItemLibro[] = [];
  for (const p of deSocios) {
    if (!esMedioBanco(p.medio)) continue;
    const que = p.concepto === "BOLETA" ? `Boleta ${p.periodo ?? ""}`.trim() : p.descripcion?.trim() || textoConcepto(p.concepto);
    items.push({ clave: `pago:${p.id}`, fecha: p.dia, monto: p.monto, texto: `${p.socio} · ${que}`, detalle: p.referencia, socioId: p.socioId });
  }
  for (const m of deCaja) {
    if (m.tipo === TIPO_GIRO) items.push({ clave: `mov:${m.id}`, fecha: m.fecha, monto: -m.monto, texto: "Giro a efectivo", detalle: m.concepto });
    else if (m.tipo === TIPO_DEPOSITO) items.push({ clave: `mov:${m.id}`, fecha: m.fecha, monto: m.monto, texto: "Depósito de efectivo", detalle: m.concepto });
    else if (esMedioBanco(m.medio)) {
      items.push({ clave: `mov:${m.id}`, fecha: m.fecha, monto: m.tipo === "INGRESO" ? m.monto : -m.monto, texto: [m.concepto, m.contraparte].filter(Boolean).join(" · "), detalle: m.referencia });
    }
  }
  return items.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Las claves simples («pago:…», «mov:…») de un ítem, que puede juntar varios pagos. */
export const clavesDe = (clave: string): string[] =>
  clave.startsWith("pagos:") ? clave.slice(6).split(",").filter(Boolean).map((id) => `pago:${id}`) : [clave];

/** Lo del libro que ya está conciliado, y con qué línea: «pago:<id>» / «mov:<id>» → id de la línea. */
async function conciliadas(aprId: string): Promise<Map<string, string>> {
  const [directas, deLinea] = await Promise.all([
    db
      .select({ lineaId: lineasCartola.id, pagoId: lineasCartola.pagoId, movimientoId: lineasCartola.movimientoId })
      .from(lineasCartola)
      .where(and(eq(lineasCartola.aprId, aprId), sql`(${lineasCartola.pagoId} IS NOT NULL OR ${lineasCartola.movimientoId} IS NOT NULL)`)),
    db
      .select({ lineaId: lineasCartolaPagos.lineaId, pagoId: lineasCartolaPagos.pagoId })
      .from(lineasCartolaPagos)
      .innerJoin(lineasCartola, eq(lineasCartola.id, lineasCartolaPagos.lineaId))
      .where(eq(lineasCartola.aprId, aprId)),
  ]);
  const mapa = new Map<string, string>();
  for (const f of directas) mapa.set(f.pagoId ? `pago:${f.pagoId}` : `mov:${f.movimientoId}`, f.lineaId);
  for (const f of deLinea) mapa.set(`pago:${f.pagoId}`, f.lineaId);
  return mapa;
}

/** Los socios del comité con lo que deben (boletas con saldo, sin anuladas). */
export async function sociosConDeuda(aprId: string): Promise<SocioConciliacion[]> {
  const filas = await db
    .select({
      id: socios.id,
      nombre: socios.nombre,
      numeroCliente: socios.numeroCliente,
      deuda: sql<number>`coalesce((select sum(b."montoTotal" - b."montoPagado") from "Boleta" b where b."socioId" = "Socio"."id" and b."estado" <> 'ANULADA' and b."montoPagado" < b."montoTotal"), 0)::int`,
      boletas: sql<number[]>`coalesce((select array_agg(b."montoTotal" - b."montoPagado" order by b."periodo") from "Boleta" b where b."socioId" = "Socio"."id" and b."estado" <> 'ANULADA' and b."montoPagado" < b."montoTotal"), '{}')`,
    })
    .from(socios)
    .where(and(eq(socios.aprId, aprId), ne(socios.activo, false)))
    .orderBy(asc(socios.nombre));
  return filas;
}

export async function datosConciliacion(aprId: string, mes: string): Promise<DatosConciliacion> {
  const desde = `${mes}-01`;
  const hasta = `${mesVecino(mes, 1)}-01`;
  // El libro se mira con margen: lo del banco puede caer unos días antes o después que lo anotado.
  const desdeLibro = `${mesVecino(mes, -1)}-01`;
  const hastaLibro = `${mesVecino(mes, 2)}-01`;

  const [filas, libro, usadasPor, listaSocios, personas] = await Promise.all([
    db
      .select()
      .from(lineasCartola)
      .where(and(eq(lineasCartola.aprId, aprId), gte(lineasCartola.fecha, desde), lt(lineasCartola.fecha, hasta)))
      .orderBy(asc(lineasCartola.fecha), asc(lineasCartola.createdAt), asc(lineasCartola.posicion)),
    libroBanco(aprId, desdeLibro, hastaLibro),
    conciliadas(aprId),
    sociosConDeuda(aprId),
    db.select({ id: user.id, nombre: user.name }).from(user).where(eq(user.aprId, aprId)),
  ]);
  const nombreDe = new Map(personas.map((u) => [u.id, u.nombre]));
  const porClave = new Map(libro.map((i) => [i.clave, i]));

  // Las claves de cada línea conciliada (una línea puede tener varios pagos).
  const delaLinea = new Map<string, string[]>();
  for (const [clave, lineaId] of usadasPor) delaLinea.set(lineaId, [...(delaLinea.get(lineaId) ?? []), clave]);

  // Lo enlazado de meses lejanos no está en `libro`: se busca aparte para poder mostrarlo.
  const faltan = filas.filter((f) => (delaLinea.get(f.id) ?? []).some((c) => !porClave.has(c)));
  if (faltan.length) {
    const minimo = faltan.reduce((a, f) => (f.fecha < a ? f.fecha : a), faltan[0].fecha);
    for (const i of await libroBanco(aprId, diaVecino(minimo, -400), desdeLibro)) porClave.set(i.clave, i);
  }

  /** Lo que muestra una línea conciliada: un registro, o varios pagos juntos. */
  const enlaceDe = (f: (typeof filas)[number]): ItemLibro | null => {
    const claves = delaLinea.get(f.id) ?? [];
    if (claves.length === 0) return null;
    const items = claves.map((c) => porClave.get(c)).filter((i): i is ItemLibro => Boolean(i));
    if (items.length === 0) return { clave: claves[0], fecha: f.fecha, monto: f.monto, texto: "Registro del libro", detalle: null };
    if (items.length === 1) return items[0];
    const socio = items[0].texto.split(" · ")[0];
    return { clave: claves.join(","), fecha: items[0].fecha, monto: items.reduce((a, i) => a + i.monto, 0), texto: `${socio} · ${items.length} pagos`, detalle: null };
  };

  const usadas = new Set(usadasPor.keys());
  const lineas: LineaConciliacion[] = filas.map((f) => {
    const enlace = enlaceDe(f);
    return {
      id: f.id,
      fecha: f.fecha,
      descripcion: f.descripcion,
      monto: f.monto,
      saldo: f.saldo,
      documento: f.documento,
      // Si se borró lo que tenía enlazado, vuelve a estar pendiente.
      estado: f.estado === "CONCILIADA" && !enlace ? "PENDIENTE" : (f.estado as LineaConciliacion["estado"]),
      enlace,
      sugerencia: null,
      socioSugerido: null,
      candidatos: [],
      conciliadaPor: f.conciliadaPorId ? (nombreDe.get(f.conciliadaPorId) ?? null) : null,
      conciliadaAt: f.conciliadaAt ? f.conciliadaAt.toISOString() : null,
    };
  });

  const socioPorId = new Map(listaSocios.map((s) => [s.id, s]));
  const libres = () => libro.filter((i) => !usadas.has(i.clave));

  for (const l of lineas) {
    if (l.estado !== "PENDIENTE") continue;
    const nombrado = l.monto > 0 ? socioDeGlosa(l.descripcion, listaSocios) : null;

    // 1) Un registro del mismo monto y fecha cercana. Gana el n.º de operación; después, el socio nombrado; después, la fecha.
    let mejor: ItemLibro | null = null;
    let puntaje = Infinity;
    for (const i of libres()) {
      if (i.monto !== l.monto) continue;
      const dias = diasEntre(i.fecha, l.fecha);
      if (dias > TOLERANCIA_DIAS) continue;
      const p = dias - (l.documento && i.detalle?.includes(l.documento) ? 100 : 0) - (nombrado && i.socioId === nombrado.id ? 50 : 0);
      if (p < puntaje) {
        puntaje = p;
        mejor = i;
      }
    }

    // 2) Varios pagos de un mismo socio el mismo día que suman el abono (una transferencia que pagó varias boletas).
    if (!mejor && l.monto > 0) {
      const grupos = new Map<string, ItemLibro[]>();
      for (const i of libres()) {
        if (!i.clave.startsWith("pago:") || !i.socioId || diasEntre(i.fecha, l.fecha) > TOLERANCIA_DIAS) continue;
        const k = `${i.socioId}|${i.fecha}`;
        grupos.set(k, [...(grupos.get(k) ?? []), i]);
      }
      let menorDistancia = Infinity;
      for (const g of grupos.values()) {
        if (g.length < 2 || g.reduce((a, i) => a + i.monto, 0) !== l.monto) continue;
        const d = diasEntre(g[0].fecha, l.fecha) - (nombrado && g[0].socioId === nombrado.id ? 50 : 0);
        if (d < menorDistancia) {
          menorDistancia = d;
          const socio = g[0].texto.split(" · ")[0];
          mejor = { clave: `pagos:${g.map((i) => i.clave.slice(5)).join(",")}`, fecha: g[0].fecha, monto: l.monto, texto: `${socio} · ${g.length} pagos`, detalle: null, socioId: g[0].socioId };
        }
      }
    }

    if (mejor) {
      l.sugerencia = mejor;
      for (const c of clavesDe(mejor.clave)) usadas.add(c);
    } else if (nombrado && socioPorId.get(nombrado.id)) {
      // 3) Sin registro, pero la glosa nombra a un socio: se le puede registrar el pago.
      l.socioSugerido = nombrado;
    } else if (l.monto > 0) {
      l.candidatos = sociosEmpatados(l.descripcion, listaSocios);
    }
  }

  const sinCartola = libro.filter((i) => i.fecha >= desde && i.fecha < hasta && !usadas.has(i.clave));
  const disponibles = libro.filter((i) => !usadasPor.has(i.clave));

  const conSaldo = [...filas].reverse().find((f) => f.saldo !== null);
  const alDia = conSaldo?.fecha ?? null;
  const bolsillos = alDia ? await bolsillosAl(aprId, diaVecino(alDia, 1)).catch(() => null) : null;

  return { mes, lineas, sinCartola, disponibles, socios: listaSocios, saldoBanco: conSaldo?.saldo ?? null, saldoLibro: bolsillos?.banco ?? null, alDia };
}
