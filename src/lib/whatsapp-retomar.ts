import { and, eq, gt, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs, mensajesWhatsapp, socios } from "@/lib/db/schema";
import { primerNombre } from "@/lib/whatsapp";
import { enviarPlantilla } from "@/lib/whatsapp-api";
import { credencialesDelComite } from "@/lib/whatsapp-conexion";
import { cupoWhatsapp } from "@/lib/whatsapp-cupo";
import type { Plan } from "@/lib/planes";

const DIA = 24 * 60 * 60_000;

/** Plantilla de utilidad en la cuenta de Facilapr, con un botón a `https://facilapr.cl/w/{{1}}` (el slug del comité). */
export const PLANTILLA_MENSAJE_COMITE = "mensaje_del_comite";

export type ResultadoRetomar = { ok: true; restantes: number | null } | { ok: false; error: string };

/**
 * Pasadas las 24 h, el chat no llega por el número del comité. Esto le avisa al socio desde el número de Facilapr, con
 * un botón que abre el WhatsApp del comité: cuando el socio escribe ahí, se abre otra ventana de 24 h y le llega lo
 * pendiente. Sale del cupo del plan, así Meta no le cobra nada al comité. Una vez al día por socio. Nunca lanza.
 */
export async function pedirRespuestaPorWhatsapp(aprId: string, socioId: string): Promise<ResultadoRetomar> {
  try {
    const [f] = await db
      .select({ nombre: socios.nombre, telefono: socios.telefono, comite: aprs.nombre, slug: aprs.slug, plan: aprs.plan })
      .from(socios)
      .innerJoin(aprs, eq(aprs.id, socios.aprId))
      .where(and(eq(socios.id, socioId), eq(socios.aprId, aprId)))
      .limit(1);
    if (!f) return { ok: false, error: "Ese socio no pertenece a tu comité." };
    if (!f.telefono) return { ok: false, error: "El socio no tiene teléfono." };
    if (!f.slug) return { ok: false, error: "Tu comité no tiene dirección del portal." };
    // El botón lleva al número del comité: sin él conectado no hay a dónde responder.
    if (!(await credencialesDelComite(aprId))) return { ok: false, error: "Conecta el WhatsApp del comité en Configuración." };

    const reciente = await db.query.mensajesWhatsapp.findFirst({
      where: and(eq(mensajesWhatsapp.socioId, socioId), eq(mensajesWhatsapp.tipo, "RETOMAR"), ne(mensajesWhatsapp.estado, "FALLIDO"), gt(mensajesWhatsapp.createdAt, new Date(Date.now() - DIA))),
      columns: { id: true },
    });
    if (reciente) return { ok: false, error: "Ya se le avisó hoy. Espera a que responda." };

    const cupo = await cupoWhatsapp(aprId, f.plan as Plan);
    if (cupo.limite === 0) return { ok: false, error: "Tu plan no incluye mensajes automáticos de WhatsApp." };
    if (!cupo.disponible) return { ok: false, error: "Se acabaron los mensajes de WhatsApp de este mes." };

    // Se anota antes de enviar: así cuenta en el cupo y no sale dos veces si dos personas aprietan a la vez.
    const [reserva] = await db
      .insert(mensajesWhatsapp)
      .values({ aprId, socioId, tipo: "RETOMAR", plantilla: PLANTILLA_MENSAJE_COMITE })
      .returning({ id: mensajesWhatsapp.id });

    // Sin credenciales: sale por el número de Facilapr.
    const r = await enviarPlantilla(f.telefono, PLANTILLA_MENSAJE_COMITE, { parametros: [primerNombre(f.nombre), f.comite], sufijoBoton: f.slug });
    await db
      .update(mensajesWhatsapp)
      .set(r.ok ? { metaId: r.id, updatedAt: new Date() } : { estado: "FALLIDO", error: r.error.slice(0, 300), updatedAt: new Date() })
      .where(eq(mensajesWhatsapp.id, reserva.id));

    if (!r.ok) {
      console.error("WhatsApp mensaje_del_comite:", r.error);
      if (/does not exist|132001|no existe/i.test(r.error)) return { ok: false, error: "Este aviso todavía no está disponible. Prueba más tarde." };
      return { ok: false, error: "WhatsApp no pudo enviar el aviso. Prueba de nuevo." };
    }
    return { ok: true, restantes: cupo.restantes === null ? null : cupo.restantes - 1 };
  } catch (e) {
    console.error("WhatsApp mensaje_del_comite:", e instanceof Error ? e.message : "error");
    return { ok: false, error: "No pudimos enviar el aviso. Vuelve a intentarlo." };
  }
}
