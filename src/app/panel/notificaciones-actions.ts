"use server";

import { requireApr } from "@/lib/apr-session";
import { marcarVistas } from "@/lib/notificaciones";
import { datosCampana, type DatosCampana } from "@/lib/campana";

/** Marca como vistas las notificaciones de quien está mirando (una, varias o todas). */
export async function marcarNotificacionesVistas(ids?: string[]) {
  const { user, apr } = await requireApr({ tesorero: true });
  await marcarVistas(apr.id, user.id, ids);
}

/** Lo que mira la campana, calculado de nuevo: la pantalla lo vuelve a pedir sola cada tanto (TanStack Query). */
export async function consultarCampana(): Promise<DatosCampana> {
  const { user, apr } = await requireApr({ tesorero: true });
  const rol = user.rol === "OPERADOR" || user.rol === "TESORERO" || user.rol === "REVISOR" || user.rol === "SECRETARIO" ? user.rol : "ADMIN";
  return datosCampana({ apr, rol, userId: user.id });
}
