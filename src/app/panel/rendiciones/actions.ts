"use server";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { informeFichas, informeRegistros } from "@/lib/db/schema";
import { esFecha, esSeccion, FICHA, revisar, SECCIONES, type Ficha, type Registro } from "@/lib/informe-comun";
import { requireFinanzas } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { datosRendicion, type DatosRendicion } from "@/lib/rendicion";
import { periodoBienFormado, periodoYaEmpezo, type PeriodoRendicion } from "@/lib/rendicion-periodo";
import { anotarRendicion } from "@/lib/rendicion-historial";

/** Los datos de la rendición de un período, para que la pantalla los pida al cambiar de período sin recargar (la usa TanStack Query). */
export async function consultarRendicion(periodo: PeriodoRendicion): Promise<DatosRendicion> {
  const { apr } = await requireFinanzas({ lectura: true });
  const plan = apr.plan as Plan;
  if (!puede(plan, "finanzas")) throw new Error("Las finanzas están disponibles desde el plan Estándar.");
  const hoy = hoyEnChile();
  if (!periodoBienFormado(periodo) || !periodoYaEmpezo(periodo, hoy)) throw new Error("Ese período no es válido.");
  return datosRendicion(apr.id, periodo, hoy, {
    activos: puede(plan, "activos"),
    labores: puede(plan, "inventario"),
    incidentes: puede(plan, "incidentes"),
    inventario: puede(plan, "inventario"),
  });
}

/** Anota en el historial que se bajó el Excel de un período (el Excel se arma en el navegador, por eso lo avisa la pantalla). */
export async function anotarExcelBajado(periodo: PeriodoRendicion): Promise<void> {
  const { user, apr } = await requireFinanzas({ lectura: true });
  if (!puede(apr.plan as Plan, "finanzas") || !periodoBienFormado(periodo)) return;
  await anotarRendicion(apr.id, user, periodo, "EXCEL");
}

// ---- Lo que se anota para el informe en PDF.

export type ResultadoAnotar = { ok: true } | { ok: false; error: string };

/** El comité de quien tiene la sesión, si su plan incluye esto. */
async function conPlan() {
  const { apr } = await requireFinanzas();
  return puede(apr.plan as Plan, "finanzas") ? { ok: true as const, apr } : { ok: false as const, error: "No disponible en tu plan." };
}

/** Los datos del operador y todo lo anotado, del más nuevo al más antiguo. */
export async function consultarDatosInforme(): Promise<{ ficha: Ficha; registros: Registro[] }> {
  const c = await conPlan();
  if (!c.ok) throw new Error(c.error);
  const [ficha, registros] = await Promise.all([
    db.query.informeFichas.findFirst({ where: eq(informeFichas.aprId, c.apr.id) }),
    db
      .select({ id: informeRegistros.id, seccion: informeRegistros.seccion, fecha: informeRegistros.fecha, datos: informeRegistros.datos })
      .from(informeRegistros)
      .where(eq(informeRegistros.aprId, c.apr.id))
      .orderBy(desc(informeRegistros.fecha), desc(informeRegistros.createdAt))
      .limit(300),
  ]);
  return {
    ficha: (ficha?.datos ?? {}) as Ficha,
    registros: registros.map((r) => ({ ...r, seccion: r.seccion as Registro["seccion"], datos: r.datos as Registro["datos"] })),
  };
}

/** Los datos del operador y la directiva. Lo que quede en blanco sale «Sin registro». */
export async function guardarFicha(valores: Record<string, unknown>): Promise<ResultadoAnotar> {
  const c = await conPlan();
  if (!c.ok) return c;
  const r = revisar(FICHA, valores, { todoOpcional: true });
  if (!r.ok) return r;
  const datos = Object.fromEntries(Object.entries(r.datos).map(([k, v]) => [k, String(v)]));
  await db
    .insert(informeFichas)
    .values({ aprId: c.apr.id, datos })
    .onConflictDoUpdate({ target: informeFichas.aprId, set: { datos, updatedAt: new Date() } });
  return { ok: true };
}

export async function agregarRegistro(seccion: string, fecha: string, valores: Record<string, unknown>): Promise<ResultadoAnotar> {
  const c = await conPlan();
  if (!c.ok) return c;
  if (!esSeccion(seccion)) return { ok: false, error: "Elige qué registrar." };
  const hoy = hoyEnChile();
  const desde = `${Number(hoy.slice(0, 4)) - 4}-01-01`;
  if (!esFecha(String(fecha)) || fecha > hoy || fecha < desde) return { ok: false, error: "Revisa la fecha." };
  const r = revisar(SECCIONES[seccion].campos, valores);
  if (!r.ok) return r;
  if (seccion === "RECLAMO" && r.datos.respuesta && (String(r.datos.respuesta) < fecha || String(r.datos.respuesta) > hoy))
    return { ok: false, error: "La respuesta va entre la fecha del reclamo y hoy." };
  if (seccion === "PRESION" && Number(r.datos.minimo) > Number(r.datos.maximo)) return { ok: false, error: "El mínimo admisible supera al máximo." };
  await db.insert(informeRegistros).values({ aprId: c.apr.id, seccion, fecha, datos: r.datos });
  return { ok: true };
}

export async function quitarRegistro(id: string): Promise<ResultadoAnotar> {
  const c = await conPlan();
  if (!c.ok) return c;
  await db.delete(informeRegistros).where(and(eq(informeRegistros.id, String(id)), eq(informeRegistros.aprId, c.apr.id)));
  return { ok: true };
}
