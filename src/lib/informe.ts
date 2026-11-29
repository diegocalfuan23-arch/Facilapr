import { and, asc, desc, eq, gte, lt, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { informeFichas, informeRegistros } from "@/lib/db/schema";
import type { Datos, Ficha, Informe, Seccion } from "@/lib/informe-comun";

/** Lo anotado para el informe de un período: `desde` entra y `tope` ya no. */
export async function datosInforme(aprId: string, desde: string, tope: string): Promise<Informe> {
  const [ficha, registros, [fondo]] = await Promise.all([
    db.query.informeFichas.findFirst({ where: eq(informeFichas.aprId, aprId) }),
    db
      .select({ id: informeRegistros.id, seccion: informeRegistros.seccion, fecha: informeRegistros.fecha, datos: informeRegistros.datos })
      .from(informeRegistros)
      .where(and(eq(informeRegistros.aprId, aprId), ne(informeRegistros.seccion, "FONDO"), gte(informeRegistros.fecha, desde), lt(informeRegistros.fecha, tope)))
      .orderBy(asc(informeRegistros.fecha), asc(informeRegistros.createdAt)),
    db
      .select({ datos: informeRegistros.datos })
      .from(informeRegistros)
      .where(and(eq(informeRegistros.aprId, aprId), eq(informeRegistros.seccion, "FONDO"), lt(informeRegistros.fecha, tope)))
      .orderBy(desc(informeRegistros.fecha), desc(informeRegistros.createdAt))
      .limit(1),
  ]);
  return {
    ficha: (ficha?.datos ?? {}) as Ficha,
    registros: registros.map((r) => ({ ...r, seccion: r.seccion as Seccion, datos: r.datos as Datos })),
    fondo: fondo ? Number((fondo.datos as Datos).monto) : null,
  };
}

/** Los fondos de reserva anotados en el rango, para poder verlos y quitarlos. */
export async function fondosAnotados(aprId: string, desde: string, tope: string) {
  const filas = await db
    .select({ id: informeRegistros.id, fecha: informeRegistros.fecha, datos: informeRegistros.datos })
    .from(informeRegistros)
    .where(and(eq(informeRegistros.aprId, aprId), eq(informeRegistros.seccion, "FONDO"), gte(informeRegistros.fecha, desde), lt(informeRegistros.fecha, tope)))
    .orderBy(asc(informeRegistros.fecha));
  return filas.map((r) => ({ ...r, seccion: "FONDO" as const, datos: r.datos as Datos }));
}
