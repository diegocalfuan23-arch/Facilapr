import { and, count, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { pedidosAcceso, socios } from "@/lib/db/schema";
import { normalizarRut, rutValido } from "@/lib/formato";
import type { MotivoAcceso } from "@/lib/solicitudes-comun";

/**
 * Lo que pide en el portal alguien que todavía no tiene cómo entrar: un RUT que no está en el padrón, o un socio sin cuenta.
 * Los pedidos normales van en SolicitudAcceso y SolicitudClave. La tabla puede no existir todavía: nada de aquí debe botar
 * la pantalla de los accesos ni el portal.
 */

/** Quien insiste vuelve a avisar, pero no más seguido que esto. */
export const MINUTOS_PARA_INSISTIR = 5;

/** La página es pública: un comité no recibe más de estos al día. */
const MAXIMO_DIARIO = 30;

/** Pendientes que son un pedido (y no el motivo de una clave nueva). */
const sonPendientes = (aprId: string) => and(eq(pedidosAcceso.aprId, aprId), eq(pedidosAcceso.estado, "PENDIENTE"), isNull(pedidosAcceso.solicitudClaveId));

function anotarFalla(que: string, e: unknown) {
  console.error(`Pedidos de acceso: ${que}:`, e instanceof Error ? e.message.split("\n")[0] : "error");
}

/** Anota el pedido. «no» si no se pudo: RUT inválido, tope del día o la tabla no existe. */
export async function anotarPedido(p: { aprId: string; tipo: "acceso" | "clave"; rut: string; claveHash?: string; motivo?: MotivoAcceso }): Promise<"anotado" | "repetido" | "no"> {
  const rut = normalizarRut(p.rut);
  if (!rutValido(rut)) return "no";
  try {
    if (await pedidoPendiente(p.aprId, rut)) {
      // Insistió: sube en la lista y la campana lo vuelve a mostrar como nuevo.
      await db
        .update(pedidosAcceso)
        .set({ updatedAt: new Date(), ...(p.motivo ? { motivo: p.motivo } : {}) })
        .where(and(sonPendientes(p.aprId), eq(pedidosAcceso.rut, rut), lt(pedidosAcceso.updatedAt, new Date(Date.now() - MINUTOS_PARA_INSISTIR * 60_000))));
      return "repetido";
    }
    const [hoy] = await db
      .select({ n: count() })
      .from(pedidosAcceso)
      .where(and(eq(pedidosAcceso.aprId, p.aprId), isNull(pedidosAcceso.solicitudClaveId), sql`${pedidosAcceso.createdAt} > now() - interval '1 day'`));
    if ((hoy?.n ?? 0) >= MAXIMO_DIARIO) return "no";
    const r = await db
      .insert(pedidosAcceso)
      .values({ aprId: p.aprId, tipo: p.tipo, rut, claveHash: p.claveHash ?? null, motivo: p.motivo ?? null })
      .onConflictDoNothing()
      .returning({ id: pedidosAcceso.id });
    return r.length > 0 ? "anotado" : "repetido";
  } catch (e) {
    anotarFalla("no se pudo anotar", e);
    return "no";
  }
}

/** ¿Ese RUT ya tiene un pedido esperando a la directiva? */
export async function pedidoPendiente(aprId: string, rut: string): Promise<boolean> {
  try {
    const [f] = await db
      .select({ id: pedidosAcceso.id })
      .from(pedidosAcceso)
      .where(and(sonPendientes(aprId), eq(pedidosAcceso.rut, normalizarRut(rut))))
      .limit(1);
    return Boolean(f);
  } catch {
    return false;
  }
}

/** Por qué no puede entrar el socio que pidió una clave nueva. */
export async function anotarMotivo(p: { aprId: string; rut: string; solicitudClaveId: string; motivo: MotivoAcceso }) {
  try {
    await db.delete(pedidosAcceso).where(eq(pedidosAcceso.solicitudClaveId, p.solicitudClaveId));
    await db.insert(pedidosAcceso).values({ aprId: p.aprId, tipo: "clave", rut: normalizarRut(p.rut), motivo: p.motivo, solicitudClaveId: p.solicitudClaveId });
  } catch (e) {
    anotarFalla("no se guardó el motivo", e);
  }
}

export async function contarPedidosPendientes(aprId: string): Promise<number> {
  try {
    const [f] = await db.select({ n: count() }).from(pedidosAcceso).where(sonPendientes(aprId));
    return f?.n ?? 0;
  } catch {
    return 0;
  }
}

/** Los del comité, también los motivos de las claves (que siempre quedan en PENDIENTE), lo más nuevo primero. */
export async function pedidosDelComite(aprId: string, soloPendientes = false) {
  try {
    return await db.select().from(pedidosAcceso).where(and(eq(pedidosAcceso.aprId, aprId), soloPendientes ? eq(pedidosAcceso.estado, "PENDIENTE") : undefined)).orderBy(desc(pedidosAcceso.createdAt));
  } catch (e) {
    anotarFalla("no se pudieron leer", e);
    return [];
  }
}

/** Los socios de esos RUT. Quien tiene varios arranques es una sola persona: manda el arranque que tiene la cuenta. */
export async function sociosPorRut(aprId: string, ruts: string[]) {
  const mapa = new Map<string, { id: string; nombre: string; medidor: string | null; direccion: string | null; telefono: string | null; userId: string | null }>();
  if (ruts.length === 0) return mapa;
  const filas = await db.query.socios.findMany({
    where: and(eq(socios.aprId, aprId), inArray(socios.rut, [...new Set(ruts)])),
    columns: { id: true, nombre: true, rut: true, medidor: true, direccion: true, telefono: true, userId: true },
  });
  for (const s of filas) if (s.rut && (!mapa.has(s.rut) || s.userId)) mapa.set(s.rut, s);
  return mapa;
}
