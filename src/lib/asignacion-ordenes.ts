import { and, eq, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { user as userTable } from "@/lib/db/auth-schema";
import { asignacionesOrden, labores } from "@/lib/db/schema";
import { operadoresDelComite } from "@/lib/rutas";

/**
 * A qué operador le toca cada orden de terreno. Vive en su propia tabla: mientras no exista, las órdenes son de
 * cualquiera, como siempre.
 */

/** ¿Ya se puede asignar? Falso hasta que se cree la tabla. */
export async function asignacionDisponible(): Promise<boolean> {
  try {
    await db.select({ id: asignacionesOrden.ordenId }).from(asignacionesOrden).limit(1);
    return true;
  } catch {
    return false;
  }
}

/** Deja la orden a cargo de un operador del comité, o de cualquiera con null. Quien llama ya comprobó que la orden es del comité. */
export async function guardarAsignacion(aprId: string, ordenId: string, operadorId: string | null): Promise<boolean> {
  try {
    if (!operadorId) {
      await db.delete(asignacionesOrden).where(and(eq(asignacionesOrden.ordenId, ordenId), eq(asignacionesOrden.aprId, aprId)));
      return true;
    }
    const [operador] = await db
      .select({ id: userTable.id })
      .from(userTable)
      .where(and(eq(userTable.id, operadorId), eq(userTable.aprId, aprId), eq(userTable.rol, "OPERADOR")))
      .limit(1);
    if (!operador) return false;
    await db
      .insert(asignacionesOrden)
      .values({ ordenId, aprId, operadorId })
      .onConflictDoUpdate({ target: asignacionesOrden.ordenId, set: { operadorId, createdAt: new Date() } });
    return true;
  } catch (e) {
    console.error("Órdenes: no se pudo guardar la asignación:", e instanceof Error ? e.message : "error");
    return false;
  }
}

/** El responsable de una labor se escribe a mano: si es el nombre de un operador, la orden queda a su cargo; si no, de cualquiera. */
export async function asignarSegunResponsable(aprId: string, ordenId: string, responsable: string | null) {
  const nombre = responsable?.trim().toLowerCase();
  const operador = nombre ? (await operadoresDelComite(aprId)).find((o) => o.nombre.trim().toLowerCase() === nombre) : undefined;
  await guardarAsignacion(aprId, ordenId, operador?.id ?? null);
}

/** Al reasignar una orden, su labor (si tiene una sin terminar) queda con el mismo responsable. */
export async function responsableDeLaLabor(aprId: string, ordenId: string, operadorId: string | null) {
  const nombre = operadorId ? ((await operadoresDelComite(aprId)).find((o) => o.id === operadorId)?.nombre ?? null) : null;
  await db
    .update(labores)
    .set({ responsable: nombre, updatedAt: new Date() })
    .where(and(eq(labores.ordenId, ordenId), eq(labores.aprId, aprId), ne(labores.estado, "HECHA")));
}
