import { and, eq, gt, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs, mensajesWhatsapp, socios } from "@/lib/db/schema";
import { primerNombre } from "@/lib/whatsapp";
import { enviarPlantilla } from "@/lib/whatsapp-api";
import { PLANTILLA_RETOMAR, credencialesDelComite, crearPlantillaFaltante } from "@/lib/whatsapp-conexion";
import { cupoRetomar } from "@/lib/whatsapp-cupo";
import type { Plan } from "@/lib/planes";

const DIA = 24 * 60 * 60_000;

export type ResultadoRetomar = { ok: true; restantes: number | null } | { ok: false; error: string };

/**
 * Pasadas las 24 h, el chat no llega por WhatsApp. Esto le manda al socio la plantilla «retomar_conversacion» desde el
 * número del comité: cuando responde, la conversación queda abierta otras 24 h. Se descuenta del cupo mensual del plan
 * y sale una sola vez al día por socio. Nunca lanza.
 */
export async function pedirRespuestaPorWhatsapp(aprId: string, socioId: string): Promise<ResultadoRetomar> {
  try {
    const [f] = await db
      .select({ nombre: socios.nombre, telefono: socios.telefono, comite: aprs.nombre, plan: aprs.plan })
      .from(socios)
      .innerJoin(aprs, eq(aprs.id, socios.aprId))
      .where(and(eq(socios.id, socioId), eq(socios.aprId, aprId)))
      .limit(1);
    if (!f) return { ok: false, error: "Ese socio no pertenece a tu comité." };
    if (!f.telefono) return { ok: false, error: "El socio no tiene teléfono." };

    const credenciales = await credencialesDelComite(aprId);
    if (!credenciales) return { ok: false, error: "Conecta el WhatsApp del comité en Configuración." };

    const reciente = await db.query.mensajesWhatsapp.findFirst({
      where: and(eq(mensajesWhatsapp.socioId, socioId), eq(mensajesWhatsapp.tipo, "RETOMAR"), ne(mensajesWhatsapp.estado, "FALLIDO"), gt(mensajesWhatsapp.createdAt, new Date(Date.now() - DIA))),
      columns: { id: true },
    });
    if (reciente) return { ok: false, error: "Ya se le avisó hoy. Espera a que responda." };

    const cupo = await cupoRetomar(aprId, f.plan as Plan);
    if (cupo.limite === 0) return { ok: false, error: "Tu plan no incluye mensajes automáticos de WhatsApp." };
    if (!cupo.disponible) return { ok: false, error: "Se acabaron los mensajes de WhatsApp de este mes." };

    // Se anota antes de enviar: así cuenta en el cupo aunque dos personas aprieten a la vez.
    const [reserva] = await db
      .insert(mensajesWhatsapp)
      .values({ aprId, socioId, tipo: "RETOMAR", plantilla: PLANTILLA_RETOMAR })
      .returning({ id: mensajesWhatsapp.id });

    const r = await enviarPlantilla(f.telefono, PLANTILLA_RETOMAR, { parametros: [primerNombre(f.nombre), f.comite], credenciales });
    await db
      .update(mensajesWhatsapp)
      .set(r.ok ? { metaId: r.id, updatedAt: new Date() } : { estado: "FALLIDO", error: r.error.slice(0, 300), updatedAt: new Date() })
      .where(eq(mensajesWhatsapp.id, reserva.id));

    if (!r.ok) {
      console.error("WhatsApp retomar:", r.error);
      // Los comités conectados antes de existir la plantilla no la tienen: se pide a Meta en ese momento.
      if (/does not exist|132001|no existe/i.test(r.error)) {
        const error = await crearPlantillaFaltante(aprId, PLANTILLA_RETOMAR);
        return { ok: false, error: error ? `Meta no aceptó la plantilla: ${error}` : "La plantilla se pidió a Meta y está en revisión. Prueba de nuevo más tarde." };
      }
      return { ok: false, error: "WhatsApp no pudo enviar el aviso. Prueba de nuevo." };
    }
    return { ok: true, restantes: cupo.restantes === null ? null : cupo.restantes - 1 };
  } catch (e) {
    console.error("WhatsApp retomar:", e instanceof Error ? e.message : "error");
    return { ok: false, error: "No pudimos enviar el aviso. Vuelve a intentarlo." };
  }
}
