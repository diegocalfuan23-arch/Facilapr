import { eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs, siiConfigs } from "@/lib/db/schema";
import { cifradoListo, siiHabilitado } from "@/lib/sii/seguridad";
import { emitir } from "@/lib/sii/emision";
import { consultarEnvios, enviarPendientes } from "@/lib/sii/envio";

/** Tope de tandas en una sola corrida. */
const TANDAS = 20;
/** Cuánto trabaja la revisión diaria antes de parar: lo que falte sale en la siguiente. */
const PRESUPUESTO = 200_000;

async function enviarTodo(aprId: string, opciones?: Parameters<typeof enviarPendientes>[1]) {
  let enviadas = 0;
  for (let tanda = 0; tanda < TANDAS; tanda++) {
    const r = await enviarPendientes(aprId, opciones);
    if (r.ok) enviadas += r.enviadas;
    if (!r.ok || r.quedan === 0) break;
  }
  return enviadas;
}

/**
 * Lo que corre después de aprobar lecturas, si el comité lo activó: emite sus boletas y, con la resolución puesta, las
 * envía. Un fallo no deshace la aprobación: quedan por emitir o «Sin enviar» en Boletas SII.
 */
export async function emitirAlAprobarLecturas(apr: { id: string; slug: string | null; plan: string }, boletaIds: string[]) {
  try {
    if (boletaIds.length === 0 || !siiHabilitado(apr.slug, apr.plan) || !cifradoListo()) return;
    const config = await db.query.siiConfigs.findFirst({
      where: eq(siiConfigs.aprId, apr.id),
      columns: { emitirAlAprobar: true, resolucionFecha: true },
    });
    if (!config?.emitirAlAprobar) return;

    for (let tanda = 0; tanda < TANDAS; tanda++) {
      const r = await emitir(apr.id, boletaIds);
      // El mensaje puede nombrar a un socio: al registro solo va que falló.
      if (!r.ok) console.error("SII: no se pudo emitir al aprobar", apr.id);
      if (!r.ok || r.quedan === 0) break;
    }
    if (config.resolucionFecha) await enviarTodo(apr.id);
  } catch (e) {
    console.error("SII: falló la emisión al aprobar", apr.id, e instanceof Error ? e.name : "");
  }
}

/**
 * Vuelve a mandar lo que no salió. Si el comité emite al aprobar, todo lo pendiente; si envía a mano, solo lo que ya
 * intentó enviar. Corre una vez al día y cada vez que el comité abre Boletas SII.
 */
export async function reintentarEnvios(apr: { id: string; slug: string | null; plan: string }) {
  try {
    if (!siiHabilitado(apr.slug, apr.plan) || !cifradoListo()) return 0;
    const config = await db.query.siiConfigs.findFirst({
      where: eq(siiConfigs.aprId, apr.id),
      columns: { emitirAlAprobar: true, resolucionFecha: true },
    });
    if (!config?.resolucionFecha) return 0;
    return await enviarTodo(apr.id, { automatico: config.emitirAlAprobar ? "todas" : "fallidas" });
  } catch (e) {
    console.error("SII: falló el reintento", apr.id, e instanceof Error ? e.name : "");
    return 0;
  }
}

/** La revisión diaria: reintenta los envíos de cada comité y recoge las respuestas del SII. */
export async function revisarEnvios() {
  const hasta = Date.now() + PRESUPUESTO;
  const comites = await db
    .select({ id: aprs.id, slug: aprs.slug, plan: aprs.plan })
    .from(siiConfigs)
    .innerJoin(aprs, eq(aprs.id, siiConfigs.aprId))
    .where(isNotNull(siiConfigs.resolucionFecha));

  const total = { comites: 0, enviadas: 0, aceptadas: 0, rechazadas: 0 };
  for (const apr of comites) {
    if (Date.now() > hasta) break;
    if (!siiHabilitado(apr.slug, apr.plan) || !cifradoListo()) continue;
    total.comites++;
    total.enviadas += await reintentarEnvios(apr);
    try {
      const r = await consultarEnvios(apr.id);
      if (r.ok) {
        total.aceptadas += r.aceptadas;
        total.rechazadas += r.rechazadas;
      }
    } catch (e) {
      console.error("SII: falló la consulta diaria", apr.id, e instanceof Error ? e.name : "");
    }
  }
  return total;
}
