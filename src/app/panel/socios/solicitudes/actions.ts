"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { solicitudesClave } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { aprobarPedido, cerrarPedido, deshacerAcceso } from "@/lib/resolver-accesos";
import { aprobarSolicitudAcceso, rechazarSolicitudAcceso, type ResultadoAprobacion } from "@/lib/socios-acceso";
import { listarSolicitudes } from "@/lib/solicitudes-socios";
import type { AccesoFila, OrigenAcceso } from "@/lib/solicitudes-comun";

function alDia(r: ResultadoAprobacion) {
  if (r.ok) {
    revalidatePath("/panel/socios/solicitudes");
    revalidatePath("/panel");
  }
  return r;
}

export async function aprobarAcceso(id: string, origen: OrigenAcceso): Promise<ResultadoAprobacion> {
  const { user, apr } = await requireAdmin();
  return alDia(origen === "pedido" ? await aprobarPedido(id, { aprId: apr.id, userId: user.id }) : await aprobarSolicitudAcceso(id, apr.id, user.id));
}

export async function rechazarAcceso(id: string, origen: OrigenAcceso): Promise<ResultadoAprobacion> {
  const { user, apr } = await requireAdmin();
  return alDia(origen === "pedido" ? await cerrarPedido(id, "RECHAZADA", { aprId: apr.id, userId: user.id }) : await rechazarSolicitudAcceso(id, apr.id, user.id));
}

/** Cierra un pedido de clave: ya se le mandó el enlace (ATENDIDA) o no corresponde (DESCARTADA). */
export async function resolverClave(id: string, origen: OrigenAcceso, estado: "ATENDIDA" | "DESCARTADA"): Promise<ResultadoAprobacion> {
  const { user, apr } = await requireAdmin();
  if (estado !== "ATENDIDA" && estado !== "DESCARTADA") return { ok: false, error: "Estado no válido." };
  if (origen === "pedido") return alDia(await cerrarPedido(id, estado, { aprId: apr.id, userId: user.id }));

  const r = await db
    .update(solicitudesClave)
    .set({ estado, atendidaPorId: user.id, updatedAt: new Date() })
    .where(and(eq(solicitudesClave.id, id), eq(solicitudesClave.aprId, apr.id), eq(solicitudesClave.estado, "PENDIENTE")))
    .returning({ id: solicitudesClave.id });
  return alDia(r.length > 0 ? { ok: true } : { ok: false, error: "Esa solicitud ya no está pendiente." });
}

/** Deja pendiente otra vez lo que se acaba de resolver; si se había aprobado, quita la cuenta creada. */
export async function deshacer(id: string, origen: OrigenAcceso): Promise<ResultadoAprobacion> {
  const { apr } = await requireAdmin();
  if (origen !== "solicitud" && origen !== "clave" && origen !== "pedido") return { ok: false, error: "Solicitud no encontrada." };
  return alDia(await deshacerAcceso(origen, id, apr.id));
}

/** Los accesos, para que la pantalla los vuelva a pedir sola (la usa TanStack Query). */
export async function consultarSolicitudes(): Promise<AccesoFila[]> {
  const { apr } = await requireAdmin();
  return listarSolicitudes(apr.id);
}
