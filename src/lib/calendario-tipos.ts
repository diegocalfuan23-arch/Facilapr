import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { tiposEvento } from "@/lib/db/schema";
import { TIPOS_DE_FABRICA, type TipoEvento } from "@/lib/calendario-comun";

/**
 * Los tipos de evento vigentes del comité, en el orden en que se crearon. La primera vez que se piden, se crean los de
 * fábrica (Asamblea, Reunión…); después cada comité los cambia, y los que elimina quedan archivados.
 */
export async function tiposDelComite(aprId: string): Promise<TipoEvento[]> {
  const leer = () =>
    db
      .select({ clave: tiposEvento.clave, nombre: tiposEvento.nombre, color: tiposEvento.color, archivado: tiposEvento.archivado })
      .from(tiposEvento)
      .where(eq(tiposEvento.aprId, aprId))
      .orderBy(asc(tiposEvento.createdAt), asc(tiposEvento.id));

  let filas = await leer();
  if (filas.length === 0) {
    // Con un milisegundo de diferencia, para que queden en este orden.
    const ahora = Date.now();
    await db
      .insert(tiposEvento)
      .values(TIPOS_DE_FABRICA.map((t, i) => ({ aprId, clave: t.clave, nombre: t.nombre, color: t.color, createdAt: new Date(ahora + i) })))
      .onConflictDoNothing();
    filas = await leer();
  }
  return filas.filter((f) => !f.archivado).map(({ clave, nombre, color }) => ({ clave, nombre, color }));
}

/** ¿Es un tipo vigente del comité? */
export async function tipoValido(aprId: string, clave: string) {
  const [f] = await db
    .select({ id: tiposEvento.id })
    .from(tiposEvento)
    .where(and(eq(tiposEvento.aprId, aprId), eq(tiposEvento.clave, clave), eq(tiposEvento.archivado, false)))
    .limit(1);
  return Boolean(f);
}
