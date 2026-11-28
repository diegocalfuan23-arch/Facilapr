import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiConfigs } from "@/lib/db/schema";
import { cifradoListo, siiHabilitado } from "@/lib/sii/seguridad";
import { emitir } from "@/lib/sii/emision";
import { enviarPendientes } from "@/lib/sii/envio";

/** Tope de tandas en una sola corrida. */
const TANDAS = 20;

/**
 * Lo que corre después de aprobar lecturas, si el comité lo activó: emite sus boletas y, con la resolución puesta, las
 * envía. Un fallo no deshace la aprobación: quedan por emitir o «Sin enviar» en Boletas SII.
 */
export async function emitirAlAprobarLecturas(apr: { id: string; slug: string | null }, boletaIds: string[]) {
  try {
    if (boletaIds.length === 0 || !siiHabilitado(apr.slug) || !cifradoListo()) return;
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
    if (!config.resolucionFecha) return;
    for (let tanda = 0; tanda < TANDAS; tanda++) {
      const r = await enviarPendientes(apr.id);
      if (!r.ok || r.quedan === 0) break;
    }
  } catch (e) {
    console.error("SII: falló la emisión al aprobar", apr.id, e instanceof Error ? e.name : "");
  }
}
