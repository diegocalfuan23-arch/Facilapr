import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { estadosAviso, notificacionesLeidas, preferenciasAviso } from "@/lib/db/schema";
import { CATEGORIAS, HORAS, HORAS_RESUMEN, PREFERENCIAS_INICIALES, diaChile, horaChile, type PreferenciasAvisos } from "@/lib/avisos-comun";
import { marcarVistas } from "@/lib/notificaciones";

/** Lo que cada persona leyó y archivó, y sus preferencias. Las tablas pueden no existir todavía: eso no debe botar el panel. */

type Estado = { leido: number; archivado: number };

/** Null si la tabla no existe (o la base falla). */
export async function estadosDe(userId: string): Promise<Map<string, Estado> | null> {
  try {
    const filas = await db
      .select({ id: estadosAviso.avisoId, leido: estadosAviso.leidoHasta, archivado: estadosAviso.archivadoHasta })
      .from(estadosAviso)
      .where(eq(estadosAviso.userId, userId))
      .orderBy(desc(estadosAviso.updatedAt))
      .limit(1000);
    return new Map(filas.map((f) => [f.id, { leido: f.leido?.getTime() ?? -1, archivado: f.archivado?.getTime() ?? -1 }]));
  } catch {
    return null;
  }
}

export const cambioAvisosSchema = z
  .object({
    avisos: z.array(z.object({ id: z.string().min(1).max(100), cuando: z.number().int().min(0).max(8.64e15), evento: z.boolean() })).min(1).max(200),
    leida: z.boolean().optional(),
    archivada: z.boolean().optional(),
  })
  .refine((c) => (c.leida === undefined) !== (c.archivada === undefined));
export type CambioAvisos = z.infer<typeof cambioAvisosSchema>;

export async function cambiarAvisos(aprId: string, userId: string, { avisos, leida, archivada }: CambioAvisos) {
  // De los que ya pasaron se guarda aparte si se vieron.
  if (leida !== undefined) {
    const eventos = avisos.filter((a) => a.evento).map((a) => a.id);
    if (eventos.length > 0 && leida) await marcarVistas(aprId, userId, eventos);
    else if (eventos.length > 0) await db.delete(notificacionesLeidas).where(and(eq(notificacionesLeidas.userId, userId), inArray(notificacionesLeidas.notificacionId, eventos)));
  }
  const filas = new Map((leida === undefined ? avisos : avisos.filter((a) => !a.evento)).map((a) => [a.id, new Date(a.cuando)]));
  if (filas.size === 0) return;
  const columna = leida === undefined ? "archivadoHasta" : "leidoHasta";
  const si = leida ?? archivada;
  await db
    .insert(estadosAviso)
    .values([...filas].map(([avisoId, cuando]) => ({ userId, avisoId, [columna]: si ? cuando : null })))
    .onConflictDoUpdate({ target: [estadosAviso.userId, estadosAviso.avisoId], set: { [columna]: sql.raw(`excluded."${columna}"`), updatedAt: new Date() } });
}

const canales = z.object({ panel: z.boolean(), correo: z.boolean() });
export const preferenciasSchema = z.object({
  tipos: z.object(Object.fromEntries(CATEGORIAS.map((c) => [c, canales])) as Record<(typeof CATEGORIAS)[number], typeof canales>),
  resumen: z.boolean(),
  resumenHora: z.enum(HORAS_RESUMEN as [string, ...string[]]),
  silencio: z.boolean(),
  desde: z.enum(HORAS as [string, ...string[]]),
  hasta: z.enum(HORAS as [string, ...string[]]),
  sonido: z.boolean(),
});

export async function preferenciasDe(userId: string): Promise<PreferenciasAvisos> {
  try {
    const [f] = await db.select({ datos: preferenciasAviso.datos }).from(preferenciasAviso).where(eq(preferenciasAviso.userId, userId)).limit(1);
    return f ? completar(f.datos) : PREFERENCIAS_INICIALES;
  } catch {
    return PREFERENCIAS_INICIALES;
  }
}

/** Unas preferencias guardadas antes de que existiera un tipo nuevo lo reciben con su valor inicial. */
export const completar = (d: PreferenciasAvisos): PreferenciasAvisos => ({ ...PREFERENCIAS_INICIALES, ...d, tipos: { ...PREFERENCIAS_INICIALES.tipos, ...d.tipos } });

const conCorreo = (p: PreferenciasAvisos) => Object.values(p.tipos).some((t) => t.correo);

export async function guardarPreferencias(userId: string, datos: PreferenciasAvisos) {
  const antes = await preferenciasDe(userId);
  const ahora = Date.now();
  // Al encender los correos no llega todo lo acumulado (solo lo del último cuarto de hora), y un resumen cuya hora ya pasó parte mañana.
  const correoHasta = conCorreo(antes) ? undefined : new Date(ahora - 15 * 60_000);
  const cambioResumen = datos.resumen && (!antes.resumen || antes.resumenHora !== datos.resumenHora);
  const resumenDia = cambioResumen && horaChile(ahora) >= datos.resumenHora ? diaChile(ahora) : undefined;
  await db
    .insert(preferenciasAviso)
    .values({ userId, datos, correoHasta, resumenDia })
    .onConflictDoUpdate({ target: preferenciasAviso.userId, set: { datos, correoHasta, resumenDia, updatedAt: new Date(ahora) } });
}
