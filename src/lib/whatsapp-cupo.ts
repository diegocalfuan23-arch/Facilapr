import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { mensajesWhatsapp, recargasWhatsapp } from "@/lib/db/schema";
import type { Plan } from "@/lib/planes";
import { MENSAJES_WHATSAPP_PRUEBA, pruebaActiva } from "@/lib/prueba";
import { MENSAJES_WHATSAPP_POR_PLAN, type CupoWhatsapp } from "@/lib/whatsapp-cupo-comun";

export * from "@/lib/whatsapp-cupo-comun";

/**
 * Lo que le queda al comité de sus recargas: lo comprado menos lo que ya gastó. Lo que pasa del tope del plan en un mes
 * se descuenta de las recargas (igual que los packs de IA), así no hay saldo que mantener. El mes en curso no se mira
 * aquí: su exceso se ve en `usados` frente al tope. Sin la tabla o con error, 0.
 */
async function recargaDisponible(aprId: string, base: number): Promise<number> {
  try {
    const [r] = await db.select({ n: sql<number>`coalesce(sum(${recargasWhatsapp.cantidad}), 0)::int` }).from(recargasWhatsapp).where(eq(recargasWhatsapp.aprId, aprId));
    const comprado = r?.n ?? 0;
    if (comprado === 0) return 0;
    const { rows } = await db.execute<{ n: number }>(sql`
      select count(*)::int as n
      from "MensajeWhatsApp"
      where "aprId" = ${aprId} and estado <> 'FALLIDO'
        and "createdAt" < (date_trunc('month', now() AT TIME ZONE 'America/Santiago') AT TIME ZONE 'America/Santiago') AT TIME ZONE 'UTC'
      group by date_trunc('month', "createdAt" AT TIME ZONE 'America/Santiago')
    `);
    const gastado = rows.reduce((s, f) => s + Math.max(0, Number(f.n) - base), 0);
    return Math.max(0, comprado - gastado);
  } catch {
    return 0;
  }
}

/**
 * Cuántos mensajes automáticos lleva el comité este mes (hora de Chile) frente al tope de su plan.
 * Los mensajes fallidos no cuentan. Los avisos salen siempre por el número de Facilapr, aunque el comité haya conectado
 * el suyo: Meta no le cobra nada al comité.
 */
export async function cupoWhatsapp(aprId: string, plan: Plan): Promise<CupoWhatsapp> {
  // En la prueba gratuita no se gasta cupo de Meta: el envío cae al manual con wa.me.
  const enPrueba = await pruebaActiva(aprId);
  const base = enPrueba ? MENSAJES_WHATSAPP_PRUEBA : (MENSAJES_WHATSAPP_POR_PLAN[plan] ?? MENSAJES_WHATSAPP_POR_PLAN.BASICO);
  // Las recargas se suman al tope del plan (no en la prueba, que no gasta cupo de Meta).
  const limite = enPrueba ? base : base + (await recargaDisponible(aprId, base));
  const [f] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(mensajesWhatsapp)
    .where(
      and(
        eq(mensajesWhatsapp.aprId, aprId),
        ne(mensajesWhatsapp.estado, "FALLIDO"),
        sql`${mensajesWhatsapp.createdAt} >= (date_trunc('month', now() AT TIME ZONE 'America/Santiago') AT TIME ZONE 'America/Santiago') AT TIME ZONE 'UTC'`
      )
    )
    .catch(() => [{ n: 0 }]);
  const usados = f?.n ?? 0;
  const restantes = Math.max(0, limite - usados);
  return { limite, usados, restantes, disponible: restantes > 0 };
}
