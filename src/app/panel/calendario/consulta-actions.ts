"use server";

import { requireAdmin } from "@/lib/apr-session";
import type { Plan } from "@/lib/planes";
import { calendarioDisponible } from "@/lib/calendario";
import { datosCalendario, type DatosCalendario } from "@/lib/calendario-datos";

/** Los eventos de un mes del calendario, para pedirlos sin recargar la página (la usa TanStack Query). */
export async function consultarCalendario(fecha: string): Promise<DatosCalendario> {
  const { apr } = await requireAdmin({ secretario: true, tesorero: true });
  const plan = apr.plan as Plan;
  if (!calendarioDisponible(plan)) throw new Error("El calendario no está disponible en este plan.");
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(fecha)) throw new Error("Fecha no válida.");
  return datosCalendario(apr.id, plan, fecha);
}
