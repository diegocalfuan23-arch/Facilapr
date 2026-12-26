import { and, desc, eq, inArray, lt, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { user as userTable } from "@/lib/db/auth-schema";
import { asignacionesOrden, avisosCorte, boletas, ordenes, repactaciones, socios } from "@/lib/db/schema";
import { seguimientoRepactacion } from "@/lib/repactaciones";
import type { EstadoOrden, TipoOrden } from "@/lib/ordenes";

export type OrdenFila = {
  id: string;
  tipo: TipoOrden;
  estado: EstadoOrden;
  origen: string;
  detalle: string | null;
  deudaAlOrdenar: number | null;
  socioId: string;
  socioNombre: string;
  socioRut: string | null;
  socioDireccion: string | null;
  socioTelefono: string | null;
  /** ISO. */
  creada: string;
  ejecutada: string | null;
  nota: string | null;
  /** La marcó quien la pidió. */
  urgente: boolean;
  /** Cuántas fotos trae la última entrega (2 en un corte o un cambio de medidor). */
  fotos: number;
  tieneFoto: boolean;
  /** La labor creada para esta orden (reparaciones), si la hay. */
  laborId: string | null;
  laborNumero: number | null;
  /** A quién se le asignó; null si la puede hacer cualquiera. */
  operadorId: string | null;
  operadorNombre: string | null;
};

export type MorosoFila = {
  socioId: string;
  nombre: string;
  rut: string | null;
  direccion: string | null;
  telefono: string | null;
  deuda: number;
  /** Cuántas boletas vencidas tiene. */
  boletas: number;
  /** Días que lleva vencida su boleta más antigua. */
  diasVencida: number;
  /** Si tiene un acuerdo de pago activo y va atrasado: cuánto debería llevar pagado y no lleva. */
  acuerdoAtrasado: number | null;
  /** Hace cuántos días se le avisó por esta deuda; null si todavía no se le ha avisado. */
  diasDesdeAviso: number | null;
};

/** El último aviso de corte de cada socio del comité. */
export async function ultimosAvisos(aprId: string): Promise<Map<string, Date>> {
  const filas = await db
    .selectDistinctOn([avisosCorte.socioId], { socioId: avisosCorte.socioId, creado: avisosCorte.createdAt })
    .from(avisosCorte)
    .where(eq(avisosCorte.aprId, aprId))
    .orderBy(avisosCorte.socioId, desc(avisosCorte.createdAt));
  return new Map(filas.map((f) => [f.socioId, f.creado]));
}

/**
 * Los socios con un acuerdo de pago (repactación) activo, y cuánto llevan
 * atrasado en él; 0 si van al día. Quien cumple su acuerdo no se corta.
 */
export async function acuerdosActivosPorSocio(aprId: string): Promise<Map<string, number>> {
  const filas = await db
    .select({
      socioId: repactaciones.socioId,
      deudaTotal: repactaciones.deudaTotal,
      cuotas: repactaciones.cuotas,
      primerVencimiento: repactaciones.primerVencimiento,
      pagado: sql<number>`(select coalesce(sum(p."monto"), 0)::int from "Pago" p where p."repactacionId" = ${repactaciones.id})`,
    })
    .from(repactaciones)
    .where(and(eq(repactaciones.aprId, aprId), eq(repactaciones.estado, "ACTIVA")));

  return new Map(filas.map((f) => [f.socioId, seguimientoRepactacion(f, f.pagado).atraso]));
}

/**
 * El operador a cargo de cada orden del comité. Si el operador ya no está activo, la orden vuelve a ser de cualquiera.
 * Sin la tabla todavía, ninguna tiene.
 */
async function operadorPorOrden(aprId: string): Promise<Map<string, { id: string; nombre: string }>> {
  try {
    const filas = await db
      .select({ ordenId: asignacionesOrden.ordenId, id: userTable.id, nombre: userTable.name })
      .from(asignacionesOrden)
      .innerJoin(userTable, and(eq(userTable.id, asignacionesOrden.operadorId), eq(userTable.rol, "OPERADOR"), eq(userTable.aprId, aprId)))
      .where(eq(asignacionesOrden.aprId, aprId));
    return new Map(filas.map((f) => [f.ordenId, { id: f.id, nombre: f.nombre }]));
  } catch {
    return new Map();
  }
}

/** Las órdenes del comité, de la más nueva a la más antigua. */
export async function ordenesDelComite(aprId: string, estados?: EstadoOrden[]): Promise<OrdenFila[]> {
  const filas = await db
    .select({
      id: ordenes.id,
      tipo: ordenes.tipo,
      estado: ordenes.estado,
      origen: ordenes.origen,
      detalle: ordenes.detalle,
      deudaAlOrdenar: ordenes.deudaAlOrdenar,
      socioId: socios.id,
      socioNombre: socios.nombre,
      socioRut: socios.rut,
      socioDireccion: socios.direccion,
      socioTelefono: socios.telefono,
      creada: ordenes.createdAt,
      ejecutada: ordenes.ejecutadaAt,
      nota: ordenes.notaEjecucion,
      urgente: ordenes.urgente,
      fotos: sql<number>`(select count(*)::int from "EvidenciaOrden" e where e."ordenId" = "Orden"."id" and e."createdAt" >= coalesce("Orden"."ejecutadaAt", e."createdAt") - interval '1 minute')`,
      tieneFoto: sql<boolean>`exists (select 1 from "EvidenciaOrden" e where e."ordenId" = ${ordenes.id})`,
      laborId: sql<string | null>`(select l."id" from "Labor" l where l."ordenId" = ${ordenes.id} limit 1)`,
      laborNumero: sql<number | null>`(select l."numero" from "Labor" l where l."ordenId" = ${ordenes.id} limit 1)`,
    })
    .from(ordenes)
    .innerJoin(socios, eq(ordenes.socioId, socios.id))
    .where(
      estados
        ? and(eq(ordenes.aprId, aprId), inArray(ordenes.estado, estados))
        : eq(ordenes.aprId, aprId)
    )
    .orderBy(desc(ordenes.createdAt))
    .limit(300);
  const operadores = await operadorPorOrden(aprId);

  return filas.map((f) => ({
    ...f,
    operadorId: operadores.get(f.id)?.id ?? null,
    operadorNombre: operadores.get(f.id)?.nombre ?? null,
    tipo: f.tipo as TipoOrden,
    estado: f.estado as EstadoOrden,
    creada: f.creada.toISOString(),
    ejecutada: f.ejecutada ? f.ejecutada.toISOString() : null,
  }));
}

/**
 * Quienes están cortados ahora: los arranques cuya última orden completada,
 * entre cortes y reposiciones, fue un corte.
 */
export function cortadosActuales(todas: OrdenFila[]): OrdenFila[] {
  const ultima = new Map<string, OrdenFila>();
  // `todas` viene de la más nueva a la más antigua: la primera de cada socio manda.
  for (const o of todas) {
    if (o.estado !== "COMPLETADA" || (o.tipo !== "CORTE" && o.tipo !== "REPOSICION")) continue;
    if (!ultima.has(o.socioId)) ultima.set(o.socioId, o);
  }
  return [...ultima.values()].filter((o) => o.tipo === "CORTE");
}

/**
 * Los arranques con deuda vencida hace más que los días de gracia del comité,
 * que todavía no tienen un corte en trámite ni están cortados.
 */
export async function morososParaCorte(
  aprId: string,
  diasGracia: number,
  excluirSocioIds: Set<string>,
  /** Socios con acuerdo de pago activo que va atrasado: se listan, avisando que tienen un acuerdo. */
  acuerdosAtrasados: Map<string, number> = new Map(),
  /** El último aviso de cada socio: solo cuenta si es posterior al vencimiento de su boleta más antigua. */
  avisos: Map<string, Date> = new Map(),
  /** Boletas vencidas que debe tener el socio para listarse (Configuración → Cortes). */
  minBoletas = 1
): Promise<MorosoFila[]> {
  const limite = new Date(Date.now() - diasGracia * 86_400_000);
  const ahora = Date.now();

  const filas = await db
    .select({
      socioId: socios.id,
      nombre: socios.nombre,
      rut: socios.rut,
      direccion: socios.direccion,
      telefono: socios.telefono,
      deuda: sql<number>`sum(${boletas.montoTotal} - ${boletas.montoPagado})::int`,
      cantidad: sql<number>`count(*)::int`,
      masAntigua: sql<Date>`min(${boletas.fechaVencimiento})`,
    })
    .from(boletas)
    .innerJoin(socios, eq(boletas.socioId, socios.id))
    .where(
      and(
        eq(socios.aprId, aprId),
        eq(socios.activo, true),
        ne(boletas.estado, "ANULADA"),
        lt(boletas.montoPagado, boletas.montoTotal),
        lt(boletas.fechaVencimiento, limite)
      )
    )
    .groupBy(socios.id, socios.nombre, socios.rut, socios.direccion, socios.telefono);

  return filas
    .filter((f) => !excluirSocioIds.has(f.socioId) && f.cantidad >= minBoletas)
    .map((f) => ({
      socioId: f.socioId,
      nombre: f.nombre,
      rut: f.rut,
      direccion: f.direccion,
      telefono: f.telefono,
      deuda: f.deuda,
      boletas: f.cantidad,
      diasVencida: Math.max(0, Math.floor((ahora - new Date(f.masAntigua).getTime()) / 86_400_000)),
      acuerdoAtrasado: acuerdosAtrasados.get(f.socioId) ?? null,
      diasDesdeAviso: (() => {
        const aviso = avisos.get(f.socioId);
        // Un aviso de una deuda anterior ya pagada no vale para esta.
        if (!aviso || aviso.getTime() < new Date(f.masAntigua).getTime()) return null;
        return Math.max(0, Math.floor((ahora - aviso.getTime()) / 86_400_000));
      })(),
    }))
    .sort((a, b) => b.diasVencida - a.diasVencida);
}

/** Lo que debe hoy cada arranque de la lista (0 si no debe nada): sirve para saber qué cortados ya pagaron. */
export async function deudaDeSocios(socioIds: string[]): Promise<Record<string, number>> {
  const salida: Record<string, number> = Object.fromEntries(socioIds.map((id) => [id, 0]));
  if (socioIds.length === 0) return salida;
  const filas = await db
    .select({ socioId: boletas.socioId, deuda: sql<number>`sum(${boletas.montoTotal} - ${boletas.montoPagado})::int` })
    .from(boletas)
    .where(and(inArray(boletas.socioId, socioIds), ne(boletas.estado, "ANULADA"), lt(boletas.montoPagado, boletas.montoTotal)))
    .groupBy(boletas.socioId);
  for (const f of filas) salida[f.socioId] = f.deuda;
  return salida;
}

/** Las solicitudes y órdenes de un grupo de arranques (las cuentas de un mismo socio), de la más nueva a la más antigua. */
export async function ordenesDeSocios(socioIds: string[]): Promise<(OrdenFila & { respuesta: string | null; /** Cuándo la cerró la directiva (ISO). */ cerrada: string | null })[]> {
  if (socioIds.length === 0) return [];
  const filas = await db
    .select({
      id: ordenes.id,
      tipo: ordenes.tipo,
      estado: ordenes.estado,
      origen: ordenes.origen,
      detalle: ordenes.detalle,
      deudaAlOrdenar: ordenes.deudaAlOrdenar,
      socioId: socios.id,
      socioNombre: socios.nombre,
      socioRut: socios.rut,
      socioDireccion: socios.direccion,
      socioTelefono: socios.telefono,
      creada: ordenes.createdAt,
      ejecutada: ordenes.ejecutadaAt,
      cerrada: ordenes.confirmadaAt,
      nota: ordenes.notaEjecucion,
      urgente: ordenes.urgente,
      fotos: sql<number>`(select count(*)::int from "EvidenciaOrden" e where e."ordenId" = "Orden"."id" and e."createdAt" >= coalesce("Orden"."ejecutadaAt", e."createdAt") - interval '1 minute')`,
    })
    .from(ordenes)
    .innerJoin(socios, eq(ordenes.socioId, socios.id))
    .where(inArray(ordenes.socioId, socioIds))
    .orderBy(desc(ordenes.createdAt))
    .limit(60);

  return filas.map((f) => ({
    ...f,
    tipo: f.tipo as TipoOrden,
    estado: f.estado as EstadoOrden,
    creada: f.creada.toISOString(),
    ejecutada: f.ejecutada ? f.ejecutada.toISOString() : null,
    cerrada: f.cerrada ? f.cerrada.toISOString() : null,
    tieneFoto: false,
    laborId: null,
    laborNumero: null,
    operadorId: null,
    operadorNombre: null,
    // En reclamos y bajas, la nota es la respuesta de la directiva.
    respuesta: f.nota,
  }));
}
