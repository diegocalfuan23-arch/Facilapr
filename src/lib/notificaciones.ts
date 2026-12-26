import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisarAhora } from "@/lib/avisar-ahora";
import { notificaciones, notificacionesLeidas } from "@/lib/db/schema";

export type TipoNotificacion = "PAGO_ONLINE" | "RECARGA" | "BOLETAS";

/**
 * Deja una notificación para el equipo del comité. Nunca interrumpe lo que se estaba haciendo: si la tabla aún
 * no existe o la base falla, simplemente no queda aviso.
 */
export async function notificar(aprId: string, n: { tipo: TipoNotificacion; titulo: string; detalle?: string; href?: string }) {
  try {
    await db.insert(notificaciones).values({ aprId, tipo: n.tipo, titulo: n.titulo, detalle: n.detalle ?? null, href: n.href ?? null });
    avisarAhora({ aprId });
  } catch (e) {
    console.error("[notificaciones] no se pudo guardar", e);
  }
}

export type NotificacionFila = {
  id: string;
  tipo: string;
  titulo: string;
  detalle: string | null;
  href: string | null;
  /** Milisegundos desde 1970. */
  cuando: number;
  leida: boolean;
};

/** Las últimas notificaciones del comité, con si `userId` ya las vio. Sin tabla o con error, lista vacía. */
export async function ultimasNotificaciones(aprId: string, userId: string, limite = 20): Promise<NotificacionFila[]> {
  try {
    const filas = await db
      .select({
        id: notificaciones.id,
        tipo: notificaciones.tipo,
        titulo: notificaciones.titulo,
        detalle: notificaciones.detalle,
        href: notificaciones.href,
        createdAt: notificaciones.createdAt,
        leida: sql<boolean>`${notificacionesLeidas.userId} is not null`,
      })
      .from(notificaciones)
      .leftJoin(notificacionesLeidas, and(eq(notificacionesLeidas.notificacionId, notificaciones.id), eq(notificacionesLeidas.userId, userId)))
      .where(and(eq(notificaciones.aprId, aprId), sql`${notificaciones.createdAt} > now() - interval '30 days'`))
      .orderBy(desc(notificaciones.createdAt))
      .limit(limite);
    return filas.map((f) => ({ id: f.id, tipo: f.tipo, titulo: f.titulo, detalle: f.detalle, href: f.href, cuando: f.createdAt.getTime(), leida: f.leida }));
  } catch {
    return [];
  }
}

/** Marca como vistas las notificaciones (todas las no vistas del comité si no se dan ids). */
export async function marcarVistas(aprId: string, userId: string, ids?: string[]) {
  try {
    const q = db
      .select({ id: notificaciones.id })
      .from(notificaciones)
      .leftJoin(notificacionesLeidas, and(eq(notificacionesLeidas.notificacionId, notificaciones.id), eq(notificacionesLeidas.userId, userId)))
      .where(and(eq(notificaciones.aprId, aprId), isNull(notificacionesLeidas.userId)));
    const pendientes = (await q).map((f) => f.id).filter((id) => !ids || ids.includes(id));
    if (pendientes.length === 0) return;
    await db
      .insert(notificacionesLeidas)
      .values(pendientes.map((notificacionId) => ({ notificacionId, userId })))
      .onConflictDoNothing();
  } catch (e) {
    console.error("[notificaciones] no se pudo marcar", e);
  }
}
