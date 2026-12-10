import { and, asc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, lineasCartola, movimientos, pagos, socios } from "@/lib/db/schema";
import { textoConcepto } from "@/lib/pagos";
import { bolsillosAl, diaVecino, esMedioBanco, mesVecino, TIPO_DEPOSITO, TIPO_GIRO } from "@/lib/finanzas";

/**
 * Conciliación bancaria: lo que dice la cartola del banco contra lo que el comité anotó como pasado por el banco
 * (pagos de socios por transferencia u otro medio bancario, ingresos y egresos de Caja con esos medios, giros y
 * depósitos). Cada línea de la cartola se enlaza con una sola cosa del libro, y viceversa.
 */

/** Algo del libro que pasó por el banco. `clave` es «pago:<id>» o «mov:<id>». Monto con signo, como en la cartola. */
export type ItemLibro = { clave: string; fecha: string; monto: number; texto: string; detalle: string | null };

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
};

export type DatosConciliacion = {
  mes: string;
  lineas: LineaConciliacion[];
  /** Lo del libro del mes que no está conciliado ni sugerido: pasó en el libro pero no aparece en la cartola. */
  sinCartola: ItemLibro[];
  /** Lo del libro que se puede enlazar a mano (sin conciliar, de este mes y los vecinos). */
  disponibles: ItemLibro[];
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

/** Lo del libro que pasó por el banco entre `desde` (incluido) y `hasta` (excluido). */
export async function libroBanco(aprId: string, desde: string, hasta: string): Promise<ItemLibro[]> {
  const diaChile = sql<string>`to_char((${pagos.fecha} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM-DD')`;
  const [deSocios, deCaja] = await Promise.all([
    db
      .select({ id: pagos.id, dia: diaChile, monto: pagos.monto, medio: pagos.medio, referencia: pagos.referencia, concepto: pagos.concepto, descripcion: pagos.descripcion, periodo: boletas.periodo, socio: socios.nombre })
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
    items.push({ clave: `pago:${p.id}`, fecha: p.dia, monto: p.monto, texto: `${p.socio} · ${que}`, detalle: p.referencia });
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

/** Las claves del libro que ya están conciliadas con alguna línea (de cualquier mes). */
async function clavesConciliadas(aprId: string): Promise<Set<string>> {
  const filas = await db
    .select({ pagoId: lineasCartola.pagoId, movimientoId: lineasCartola.movimientoId })
    .from(lineasCartola)
    .where(and(eq(lineasCartola.aprId, aprId), sql`(${lineasCartola.pagoId} IS NOT NULL OR ${lineasCartola.movimientoId} IS NOT NULL)`));
  return new Set(filas.map((f) => (f.pagoId ? `pago:${f.pagoId}` : `mov:${f.movimientoId}`)));
}

export async function datosConciliacion(aprId: string, mes: string): Promise<DatosConciliacion> {
  const desde = `${mes}-01`;
  const hasta = `${mesVecino(mes, 1)}-01`;
  // El libro se mira con margen: lo del banco puede caer unos días antes o después que lo anotado.
  const desdeLibro = `${mesVecino(mes, -1)}-01`;
  const hastaLibro = `${mesVecino(mes, 2)}-01`;

  const [filas, libro, conciliadas] = await Promise.all([
    db
      .select()
      .from(lineasCartola)
      .where(and(eq(lineasCartola.aprId, aprId), gte(lineasCartola.fecha, desde), lt(lineasCartola.fecha, hasta)))
      .orderBy(asc(lineasCartola.fecha), asc(lineasCartola.createdAt), asc(lineasCartola.posicion)),
    libroBanco(aprId, desdeLibro, hastaLibro),
    clavesConciliadas(aprId),
  ]);
  const porClave = new Map(libro.map((i) => [i.clave, i]));

  // Lo enlazado de meses lejanos no está en `libro`: se busca aparte para poder mostrarlo.
  const faltan = filas.flatMap((f) => {
    const clave = f.pagoId ? `pago:${f.pagoId}` : f.movimientoId ? `mov:${f.movimientoId}` : null;
    return clave && !porClave.has(clave) ? [f.fecha] : [];
  });
  if (faltan.length) {
    const minimo = faltan.reduce((a, b) => (a < b ? a : b));
    for (const i of await libroBanco(aprId, `${mesVecino(minimo.slice(0, 7), -12)}-01`, desdeLibro)) porClave.set(i.clave, i);
  }

  // Sugerencias: cada línea pendiente con lo libre del libro del mismo monto y fecha más cercana (dentro de la tolerancia).
  const usadas = new Set(conciliadas);
  const lineas: LineaConciliacion[] = filas.map((f) => {
    const clave = f.pagoId ? `pago:${f.pagoId}` : f.movimientoId ? `mov:${f.movimientoId}` : null;
    return {
      id: f.id,
      fecha: f.fecha,
      descripcion: f.descripcion,
      monto: f.monto,
      saldo: f.saldo,
      documento: f.documento,
      estado: f.estado as LineaConciliacion["estado"],
      enlace: clave ? (porClave.get(clave) ?? { clave, fecha: f.fecha, monto: f.monto, texto: "Registro del libro", detalle: null }) : null,
      sugerencia: null,
    };
  });
  for (const l of lineas) {
    if (l.estado !== "PENDIENTE") continue;
    let mejor: ItemLibro | null = null;
    let puntaje = Infinity;
    for (const i of libro) {
      if (usadas.has(i.clave) || i.monto !== l.monto) continue;
      const dias = diasEntre(i.fecha, l.fecha);
      if (dias > TOLERANCIA_DIAS) continue;
      // Si el n.º de operación coincide, gana sobre la fecha.
      const p = dias - (l.documento && i.detalle && i.detalle.includes(l.documento) ? 100 : 0);
      if (p < puntaje) {
        puntaje = p;
        mejor = i;
      }
    }
    if (mejor) {
      l.sugerencia = mejor;
      usadas.add(mejor.clave);
    }
  }

  const sinCartola = libro.filter((i) => i.fecha >= desde && i.fecha < hasta && !usadas.has(i.clave));
  const disponibles = libro.filter((i) => !conciliadas.has(i.clave));

  const conSaldo = [...filas].reverse().find((f) => f.saldo !== null);
  const alDia = conSaldo?.fecha ?? null;
  const bolsillos = alDia ? await bolsillosAl(aprId, diaVecino(alDia, 1)).catch(() => null) : null;

  return { mes, lineas, sinCartola, disponibles, saldoBanco: conSaldo?.saldo ?? null, saldoLibro: bolsillos?.banco ?? null, alDia };
}

/** ¿Hay líneas de cartola en el comité? Para mostrar la bienvenida la primera vez. */
export async function hayCartola(aprId: string): Promise<boolean> {
  const [f] = await db.select({ id: lineasCartola.id }).from(lineasCartola).where(and(eq(lineasCartola.aprId, aprId), isNotNull(lineasCartola.id))).limit(1);
  return Boolean(f);
}
