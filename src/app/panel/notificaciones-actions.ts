"use server";

import { requireApr } from "@/lib/apr-session";
import { marcarVistas } from "@/lib/notificaciones";

/** Marca como vistas las notificaciones de quien está mirando (una, varias o todas). */
export async function marcarNotificacionesVistas(ids?: string[]) {
  const { user, apr } = await requireApr({ tesorero: true });
  await marcarVistas(apr.id, user.id, ids);
}
