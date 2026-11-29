import { and, asc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, lecturas, pagos, produccionAgua, socios } from "@/lib/db/schema";
import { resumenRango } from "@/lib/reportes";
import { bolsillosAl, listarCategoriasMovimiento } from "@/lib/finanzas";
import { diaVecino, textoCategoria } from "@/lib/finanzas-comun";
import { rangoDe, type PeriodoRendicion } from "@/lib/rendicion-periodo";
import { listarActivos } from "@/lib/activos";
import { MESES_CORTOS, type MesTarifa } from "@/lib/tarifa-comun";
import { datosInforme } from "@/lib/informe";
import type { Informe } from "@/lib/informe-comun";

/**
 * Lo que el comité ya tiene registrado de un período y que sirve para fijar la tarifa (Reglamento de la Ley 20.998,
 * art. 65): volúmenes producidos y facturados, consumo por arranque, ingresos desglosados y costos.
 */

type Linea = { nombre: string; monto: number };

/** Una línea del informe con su código de cuenta referencial. */
type Cuenta = Linea & { codigo: string };

export type DatosTarifa = {
  anio: number;
  periodo: PeriodoRendicion;
  /** «Año 2026», «2.º trimestre 2026», «noviembre 2026»… */
  etiqueta: string;
  /** La plata del comité (efectivo y banco) al terminar el período; null sin saldo inicial. */
  saldoCierre: number | null;
  /** Cambios de medidor aprobados en el año. */
  medidoresCambiados: number;
  /** Lo que el comité anota para el informe. */
  informe: Informe;
  /** Horas del período que ya pasaron, contando hoy. */
  horasDelPeriodo: number;
  cuentasIngresos: Cuenta[];
  cuentasEgresos: Cuenta[];
  meses: MesTarifa[];
  cuentas: { socios: number; usuarios: number };
  /** Reparto del consumo en el último mes del período que tiene boletas. */
  consumo: { mes: string; arranques: number; m3: number; rangos: { nombre: string; arranques: number }[] } | null;
  /** Lo cobrado en las boletas del período. `ajustes` es lo que no explican los demás conceptos. */
  facturacion: { boletas: number; cargoFijo: number; variable: number; sinDesglose: number; ajustes: number; subsidio: number; total: number };
  ingresos: Linea[];
  egresos: Linea[];
  totalIngresos: number;
  totalEgresos: number;
  /** Bienes comprados en el período; null si el plan no incluye Activos fijos. */
  inversiones: Linea[] | null;
};

const RANGOS: { nombre: string; hasta: number }[] = [
  { nombre: "0 a 5 m³", hasta: 5 },
  { nombre: "6 a 10 m³", hasta: 10 },
  { nombre: "11 a 15 m³", hasta: 15 },
  { nombre: "16 a 20 m³", hasta: 20 },
  { nombre: "21 a 30 m³", hasta: 30 },
  { nombre: "Más de 30 m³", hasta: Infinity },
];

const COBROS: Record<string, string> = { RECONEXION: "Reconexión del servicio", REPARACION: "Reparaciones cobradas a socios" };

/**
 * Los códigos de cuenta del informe, por el nombre de la categoría. Son referenciales: el comité los ajusta al plan de
 * cuentas que instruya la Subdirección. Lo que no calza se numera como «otros».
 */
const CODIGOS_INGRESO: [RegExp, string][] = [
  [/venta de agua/i, "4.1.01"],
  [/incorporaci/i, "4.2.01"],
  [/reconexi|reposici|reparaci|corte/i, "4.3.01"],
  [/subsidio/i, "4.4.01"],
];
const CODIGOS_EGRESO: [RegExp, string][] = [
  [/sueldo|remunera|honorario/i, "5.1.01"],
  [/leyes sociales|imposici|previsi/i, "5.1.02"],
  [/electri|energ[ií]a|\bluz\b/i, "5.2.01"],
  [/insumo|cloro|desinfec/i, "5.2.02"],
  [/manten|reparaci/i, "5.3.01"],
  [/an[aá]lisis|laboratorio/i, "5.3.02"],
  [/administra|oficina/i, "5.4.01"],
  [/software|sistema/i, "5.4.02"],
];

function conCodigos(lineas: Linea[], codigos: [RegExp, string][], otros: string): Cuenta[] {
  const usados = new Set<string>();
  let resto = 0;
  return lineas
    .map((l) => {
      const propio = codigos.find(([patron, codigo]) => patron.test(l.nombre) && !usados.has(codigo))?.[1];
      const codigo = propio ?? `${otros}.${String(++resto).padStart(2, "0")}`;
      usados.add(codigo);
      return { ...l, codigo };
    })
    .sort((a, b) => a.codigo.localeCompare(b.codigo));
}

/** El nombre del período para el título («Anual», «Mensual»…) y la línea de debajo. */
export function textoSecciones(d: Pick<DatosTarifa, "periodo" | "meses" | "anio" | "etiqueta">) {
  const adjetivo = { mes: "Mensual", trimestre: "Trimestral", semestre: "Semestral", anio: "Anual" }[d.periodo.tipo];
  const corto = (mes: string) => MESES_LARGOS[Number(mes.slice(5, 7)) - 1] ?? MESES_CORTOS[0];
  const primero = d.meses[0]?.mes;
  const ultimo = d.meses.at(-1)?.mes;
  const periodo =
    !primero || !ultimo ? d.etiqueta : primero === ultimo ? `Período ${corto(primero)} ${d.anio}` : `Período ${corto(primero)} – ${corto(ultimo)} ${d.anio}`;
  return { adjetivo, periodo };
}

const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export async function datosTarifa(aprId: string, periodo: PeriodoRendicion, hoy: string, opciones: { activos: boolean }): Promise<DatosTarifa> {
  const rango = rangoDe(periodo);
  const anio = periodo.anio;
  // Los meses que todavía no llegan no se muestran.
  const mesesDelPeriodo = rango.meses.filter((m) => m <= hoy.slice(0, 7));
  const desde = rango.desde;
  const hasta = rango.tope;
  const entre = sql`${boletas.periodo} >= ${rango.mesInicio} and ${boletas.periodo} < ${rango.mesTope}`;
  const delPeriodo = and(eq(socios.aprId, aprId), ne(boletas.estado, "ANULADA"), entre);
  // En un período en curso el saldo es el de hoy.
  const finDelSaldo = hoy < diaVecino(hasta, -1) ? diaVecino(hoy, 1) : hasta;
  const conDesglose = sql`${boletas.consumoM3} is not null and ${boletas.cargoFijo} is not null and ${boletas.valorM3} is not null`;
  const diaChile = sql<string>`to_char((${pagos.fecha} AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM-DD')`;

  const horasDelPeriodo = Math.max(0, (Date.parse(`${finDelSaldo}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 3_600_000);

  const [producidos, facturados, [facturado], cuentas, cobros, resumen, propias, activos, cierre, [cambiados], informe] = await Promise.all([
    db
      .select({ mes: produccionAgua.periodo, m3: produccionAgua.m3 })
      .from(produccionAgua)
      .where(and(eq(produccionAgua.aprId, aprId), sql`${produccionAgua.periodo} >= ${rango.mesInicio}`, sql`${produccionAgua.periodo} < ${rango.mesTope}`))
      .orderBy(asc(produccionAgua.periodo))
      .catch((e) => {
        console.error("Tarifa: no se pudo leer lo producido:", e.cause?.message ?? e.message);
        return [];
      }),
    db
      .select({
        mes: boletas.periodo,
        m3: sql<number>`coalesce(sum(${boletas.consumoM3}), 0)::int`,
        arranques: sql<number>`count(${boletas.consumoM3})::int`,
      })
      .from(boletas)
      .innerJoin(socios, eq(boletas.socioId, socios.id))
      .where(delPeriodo)
      .groupBy(boletas.periodo),
    db
      .select({
        boletas: sql<number>`count(*)::int`,
        cargoFijo: sql<number>`coalesce(sum(${boletas.cargoFijo}) filter (where ${conDesglose}), 0)::int`,
        variable: sql<number>`coalesce(sum(${boletas.consumoM3} * ${boletas.valorM3}) filter (where ${conDesglose}), 0)::int`,
        sinDesglose: sql<number>`coalesce(sum(${boletas.montoTotal} + ${boletas.montoSubsidio}) filter (where not (${conDesglose})), 0)::int`,
        subsidio: sql<number>`coalesce(sum(${boletas.montoSubsidio}), 0)::int`,
        total: sql<number>`coalesce(sum(${boletas.montoTotal}), 0)::int`,
      })
      .from(boletas)
      .innerJoin(socios, eq(boletas.socioId, socios.id))
      .where(delPeriodo),
    db
      .select({ tipo: socios.tipo, n: sql<number>`count(*)::int` })
      .from(socios)
      .where(and(eq(socios.aprId, aprId), eq(socios.activo, true)))
      .groupBy(socios.tipo),
    // Los cobros que no son boletas, por concepto: Reportes los junta en una sola línea.
    db
      .select({ concepto: pagos.concepto, total: sql<number>`sum(${pagos.monto})::int` })
      .from(pagos)
      .leftJoin(boletas, eq(pagos.boletaId, boletas.id))
      .innerJoin(socios, eq(socios.id, sql`coalesce(${pagos.socioId}, ${boletas.socioId})`))
      .where(and(eq(socios.aprId, aprId), ne(pagos.concepto, "BOLETA"), sql`${diaChile} >= ${desde}`, sql`${diaChile} < ${hasta}`))
      .groupBy(pagos.concepto),
    resumenRango(aprId, desde, hasta, mesesDelPeriodo),
    listarCategoriasMovimiento(aprId),
    opciones.activos ? listarActivos(aprId) : Promise.resolve(null),
    bolsillosAl(aprId, finDelSaldo).catch(() => null),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(lecturas)
      .innerJoin(socios, eq(lecturas.socioId, socios.id))
      .where(
        and(
          eq(socios.aprId, aprId),
          eq(lecturas.estado, "APROBADA"),
          eq(lecturas.medidorCambiado, true),
          sql`${lecturas.periodo} >= ${`${anio}-01`}`,
          sql`${lecturas.periodo} <= ${`${anio}-12`}`
        )
      ),
    datosInforme(aprId, desde, hasta),
  ]);

  const meses: MesTarifa[] = mesesDelPeriodo.map((mes) => {
    const f = facturados.find((x) => x.mes === mes);
    return { mes, producido: producidos.find((p) => p.mes === mes)?.m3 ?? null, facturado: f?.m3 ?? 0, arranques: f?.arranques ?? 0 };
  });

  const ultimoConConsumo = [...meses].reverse().find((m) => m.arranques > 0);
  let consumo: DatosTarifa["consumo"] = null;
  if (ultimoConConsumo) {
    const filas = await db
      .select({ m3: boletas.consumoM3 })
      .from(boletas)
      .innerJoin(socios, eq(boletas.socioId, socios.id))
      .where(and(eq(socios.aprId, aprId), ne(boletas.estado, "ANULADA"), eq(boletas.periodo, ultimoConConsumo.mes), sql`${boletas.consumoM3} is not null`));
    consumo = {
      mes: ultimoConConsumo.mes,
      arranques: filas.length,
      m3: filas.reduce((s, f) => s + (f.m3 ?? 0), 0),
      rangos: RANGOS.map((r, i) => ({
        nombre: r.nombre,
        arranques: filas.filter((f) => (f.m3 ?? 0) <= r.hasta && (i === 0 || (f.m3 ?? 0) > RANGOS[i - 1].hasta)).length,
      })),
    };
  }

  // Ingresos desglosados: ventas de agua, cuotas de incorporación, cobros por servicios y el resto.
  const esIncorporacion = (categoria: string) => categoria === "CUOTA" || /incorporaci/i.test(textoCategoria(categoria, propias));
  const sumaDe = (filas: typeof resumen.ingresos) => filas.reduce((s, c) => s + c.total, 0);
  const incorporacion = sumaDe(resumen.ingresos.filter((c) => esIncorporacion(c.categoria)));
  const ingresos: Linea[] = [
    { nombre: "Venta de agua (pagos de boletas)", monto: sumaDe(resumen.ingresos.filter((c) => c.categoria === "BOLETAS")) },
    { nombre: "Cuotas de incorporación", monto: incorporacion },
    ...cobros.map((c) => ({ nombre: COBROS[c.concepto] ?? "Otros cobros a socios", monto: c.total })),
    ...resumen.ingresos
      .filter((c) => c.categoria !== "BOLETAS" && c.categoria !== "COBROS" && !esIncorporacion(c.categoria))
      .map((c) => ({ nombre: textoCategoria(c.categoria, propias), monto: c.total })),
  ].filter((l) => l.monto !== 0);

  const f = facturado ?? { boletas: 0, cargoFijo: 0, variable: 0, sinDesglose: 0, subsidio: 0, total: 0 };

  const egresos = resumen.egresos.map((c) => ({ nombre: textoCategoria(c.categoria, propias), monto: c.total }));
  const paraInforme = ingresos.map((l) => (l.nombre.startsWith("Venta de agua") ? { ...l, nombre: "Venta de agua potable (pagos de boletas)" } : l));

  return {
    anio,
    periodo,
    etiqueta: rango.etiqueta,
    saldoCierre: cierre ? cierre.efectivo + cierre.banco : null,
    medidoresCambiados: cambiados?.n ?? 0,
    informe,
    horasDelPeriodo,
    cuentasIngresos: conCodigos(paraInforme, CODIGOS_INGRESO, "4.9"),
    cuentasEgresos: conCodigos(egresos, CODIGOS_EGRESO, "5.9"),
    meses,
    cuentas: {
      socios: cuentas.find((c) => c.tipo === "SOCIO")?.n ?? 0,
      usuarios: cuentas.find((c) => c.tipo === "USUARIO")?.n ?? 0,
    },
    consumo,
    facturacion: { ...f, ajustes: f.total + f.subsidio - f.cargoFijo - f.variable - f.sinDesglose },
    ingresos,
    egresos,
    totalIngresos: resumen.totalIngresos,
    totalEgresos: resumen.totalEgresos,
    inversiones: activos
      ? activos.filter((a) => a.fechaAdquisicion >= desde && a.fechaAdquisicion < hasta).map((a) => ({ nombre: a.nombre, monto: a.costo }))
      : null,
  };
}
