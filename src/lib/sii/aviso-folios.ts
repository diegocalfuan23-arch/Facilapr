import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { user } from "@/lib/db/auth-schema";
import { aprs, siiConfigs, siiFolios } from "@/lib/db/schema";
import { enviarCorreoFoliosBajos } from "@/lib/correo/folios-bajos";
import { cifradoListo, siiHabilitado } from "@/lib/sii/seguridad";
import { FOLIOS_BAJOS, foliosDisponibles, nombreTipoBoleta } from "@/lib/sii/folios";

const baseUrl = () => (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.BETTER_AUTH_URL ?? "https://facilapr.cl").replace(/\/$/, "");

/**
 * Avisa por correo a los comités que emiten boletas reales y tienen pocos folios del tipo que usan. Corre una vez al día
 * y repite el aviso cada día hasta que carguen más: así no hace falta guardar qué se avisó. Los comités en pruebas no
 * reciben nada. Lo envía a quien autorizó el certificado, que es quien administra las boletas.
 */
export async function avisarFoliosBajos() {
  const resultado = { revisados: 0, avisados: 0 };
  if (!cifradoListo()) return resultado;

  const comites = await db
    .select({ aprId: siiConfigs.aprId, tipo: siiConfigs.tipoBoleta, usuarioId: siiConfigs.autorizadoPorId, slug: aprs.slug, plan: aprs.plan, nombre: aprs.nombre })
    .from(siiConfigs)
    .innerJoin(aprs, eq(aprs.id, siiConfigs.aprId))
    .where(and(eq(siiConfigs.ambiente, "produccion"), isNotNull(siiConfigs.autorizadoPorId), isNotNull(siiConfigs.tipoBoleta), isNotNull(siiConfigs.resolucionFecha)));

  for (const c of comites) {
    try {
      if (!siiHabilitado(c.slug, c.plan) || !c.tipo || !c.usuarioId) continue;
      resultado.revisados++;
      const tramos = await db.query.siiFolios.findMany({
        where: and(eq(siiFolios.aprId, c.aprId), eq(siiFolios.ambiente, "produccion"), eq(siiFolios.tipo, c.tipo)),
        columns: { hasta: true, siguiente: true },
      });
      const quedan = tramos.reduce((s, f) => s + foliosDisponibles(f), 0);
      if (quedan > FOLIOS_BAJOS) continue;

      const [u] = await db.select({ nombre: user.name, correo: user.email }).from(user).where(eq(user.id, c.usuarioId));
      if (!u) continue;
      const enviado = await enviarCorreoFoliosBajos({
        destinatario: u.correo,
        nombre: u.nombre,
        comite: c.nombre,
        tipo: nombreTipoBoleta(c.tipo),
        quedan,
        url: `${baseUrl()}/panel/sii`,
      });
      if (enviado) resultado.avisados++;
    } catch (e) {
      console.error("SII: falló el aviso de folios", c.aprId, e instanceof Error ? e.name : "");
    }
  }
  return resultado;
}
