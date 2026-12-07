"use server";

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { elementosRed } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import type { ElementoRed, TipoRed } from "@/lib/arranques-comun";

async function comite() {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) throw new Error("Arranques está disponible desde el plan Estándar.");
  return apr;
}

export async function consultarRed(): Promise<ElementoRed[]> {
  const apr = await comite();
  const filas = await db.select().from(elementosRed).where(eq(elementosRed.aprId, apr.id)).orderBy(asc(elementosRed.createdAt));
  return filas.map((f) => ({ id: f.id, tipo: f.tipo as TipoRed, puntos: f.puntos }));
}

export async function guardarElementoRed(tipo: TipoRed, puntos: [number, number][]): Promise<{ ok: boolean }> {
  const apr = await comite();
  const minimo = tipo === "MATRIZ" ? 2 : 1;
  const bien =
    ["MATRIZ", "VALVULA", "ESTANQUE"].includes(tipo) &&
    Array.isArray(puntos) &&
    puntos.length >= minimo &&
    puntos.length <= (tipo === "MATRIZ" ? 500 : 1) &&
    puntos.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
  if (!bien) return { ok: false };
  await db.insert(elementosRed).values({ aprId: apr.id, tipo, puntos });
  return { ok: true };
}

export async function quitarElementoRed(id: string): Promise<{ ok: boolean }> {
  const apr = await comite();
  await db.delete(elementosRed).where(and(eq(elementosRed.id, id), eq(elementosRed.aprId, apr.id)));
  return { ok: true };
}
