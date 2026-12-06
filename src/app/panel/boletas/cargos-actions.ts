"use server";

import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletaCargos, boletas, socios } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { bloqueoSii } from "@/lib/sii/bloqueo";
import { estadoQueCorresponde, type EstadoBoleta } from "@/lib/boletas";
import { CONCEPTOS_MAX, MONTO_CARGO_MAX } from "@/lib/cargos-boleta";

export type CargoDeBoleta = { id: string; concepto: string; monto: number };
export type ResultadoCargo = { ok: true } | { ok: false; error: string };

type BoletaDeCargos = { id: string; montoTotal: number; montoPagado: number; montoCargos: number; fechaVencimiento: Date; estado: string };

/** La boleta, solo si es de un socio de este comité y se puede cambiar (ni anulada ni con documento del SII). */
async function boletaEditable(boletaId: string, aprId: string): Promise<{ boleta: BoletaDeCargos } | { error: string }> {
  const [b] = await db
    .select({
      id: boletas.id,
      montoTotal: boletas.montoTotal,
      montoPagado: boletas.montoPagado,
      montoCargos: boletas.montoCargos,
      fechaVencimiento: boletas.fechaVencimiento,
      estado: boletas.estado,
    })
    .from(boletas)
    .innerJoin(socios, eq(boletas.socioId, socios.id))
    .where(and(eq(boletas.id, boletaId), eq(socios.aprId, aprId)))
    .limit(1);
  if (!b) return { error: "No encontramos esa boleta." } as const;
  if (b.estado === "ANULADA") return { error: "Esa boleta está anulada." } as const;
  const bloqueada = await bloqueoSii(boletaId);
  if (bloqueada) return { error: bloqueada } as const;
  return { boleta: b } as const;
}

/** Los cargos y descuentos de una boleta, en el orden en que se agregaron. */
export async function cargosDeBoleta(boletaId: string): Promise<CargoDeBoleta[]> {
  const { apr } = await requireAdmin({ secretario: true });
  const [b] = await db
    .select({ id: boletas.id })
    .from(boletas)
    .innerJoin(socios, eq(boletas.socioId, socios.id))
    .where(and(eq(boletas.id, boletaId), eq(socios.aprId, apr.id)))
    .limit(1);
  if (!b) return [];
  return db
    .select({ id: boletaCargos.id, concepto: boletaCargos.concepto, monto: boletaCargos.monto })
    .from(boletaCargos)
    .where(eq(boletaCargos.boletaId, boletaId))
    .orderBy(asc(boletaCargos.createdAt), asc(boletaCargos.id));
}

/** Suma `delta` a los cargos de la boleta y lo mismo a lo que paga el socio. Devuelve el error si no cabe. */
async function aplicarDelta(boleta: BoletaDeCargos, delta: number): Promise<string | null> {
  const nuevoTotal = boleta.montoTotal + delta;
  if (nuevoTotal < 0) return "El descuento es mayor que lo que paga el socio en esta boleta.";
  if (delta < 0 && nuevoTotal < boleta.montoPagado) return "El socio ya pagó más que el nuevo total de la boleta.";
  await db
    .update(boletas)
    .set({
      montoTotal: nuevoTotal,
      montoCargos: boleta.montoCargos + delta,
      estado: estadoQueCorresponde(nuevoTotal, boleta.montoPagado, boleta.fechaVencimiento, boleta.estado as EstadoBoleta),
      updatedAt: new Date(),
    })
    .where(eq(boletas.id, boleta.id));
  return null;
}

/** Agrega una multa, una cuota u otro cargo (monto positivo) o un descuento (negativo) a una boleta. */
export async function agregarCargo(boletaId: string, concepto: string, monto: number): Promise<ResultadoCargo> {
  const { apr } = await requireAdmin({ secretario: true });

  const limpio = String(concepto ?? "").replace(/\s+/g, " ").trim().slice(0, CONCEPTOS_MAX);
  if (limpio.length < 3) return { ok: false, error: "Escribe el concepto." };
  if (!Number.isInteger(monto) || monto === 0) return { ok: false, error: "Escribe un monto en pesos." };
  if (Math.abs(monto) > MONTO_CARGO_MAX) return { ok: false, error: "Ese monto es demasiado alto. Revísalo." };

  const r = await boletaEditable(boletaId, apr.id);
  if ("error" in r) return { ok: false, error: r.error };

  const error = await aplicarDelta(r.boleta, monto);
  if (error) return { ok: false, error };
  await db.insert(boletaCargos).values({ boletaId, concepto: limpio, monto });

  revalidatePath("/panel");
  revalidatePath("/panel/boletas");
  return { ok: true };
}

/** Quita un cargo o descuento: la boleta vuelve a lo que era sin él. */
export async function quitarCargo(cargoId: string): Promise<ResultadoCargo> {
  const { apr } = await requireAdmin({ secretario: true });

  const [cargo] = await db
    .select({ id: boletaCargos.id, boletaId: boletaCargos.boletaId, monto: boletaCargos.monto })
    .from(boletaCargos)
    .innerJoin(boletas, eq(boletaCargos.boletaId, boletas.id))
    .innerJoin(socios, eq(boletas.socioId, socios.id))
    .where(and(eq(boletaCargos.id, cargoId), eq(socios.aprId, apr.id)))
    .limit(1);
  if (!cargo) return { ok: false, error: "No encontramos ese cargo." };

  const r = await boletaEditable(cargo.boletaId, apr.id);
  if ("error" in r) return { ok: false, error: r.error };

  const error = await aplicarDelta(r.boleta, -cargo.monto);
  if (error) return { ok: false, error };
  await db.delete(boletaCargos).where(eq(boletaCargos.id, cargoId));

  revalidatePath("/panel");
  revalidatePath("/panel/boletas");
  return { ok: true };
}
