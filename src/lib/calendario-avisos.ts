import { and, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs, eventosComite, mensajesWhatsapp, socios } from "@/lib/db/schema";
import type { Plan } from "@/lib/planes";
import { calendarioDisponible } from "@/lib/calendario";
import { inicios, type Repeticion } from "@/lib/calendario-comun";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { primerNombre } from "@/lib/whatsapp";
import { enviarPlantilla, envioAutomaticoActivo, telefonoParaWhatsapp } from "@/lib/whatsapp-api";
import { cupoWhatsapp } from "@/lib/whatsapp-cupo";

/**
 * Plantilla de utilidad en la cuenta de Facilapr (Meta), idioma es_CL. Cuerpo:
 * {{1}} nombre, {{2}} comité, {{3}} actividad, {{4}} fecha y hora, {{5}} lugar. El texto está en
 * whatsapp-plantillas.ts, desde donde la crea el superadmin.
 */
export const PLANTILLA_EVENTO = "evento_comite";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const DIA = 86_400_000;
const sumarDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DIA).toISOString().slice(0, 10);

/** «viernes 12 de diciembre a las 16:00» */
function cuando(dia: string, hora: string | null) {
  const d = new Date(`${dia}T00:00:00Z`);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}${hora ? ` a las ${hora}` : ""}`;
}

export type ResultadoAvisoEvento = { ok: true; enviados: number; fallidos: number } | { ok: false; error: string };

/** A quién se le avisa: socios activos que aceptaron WhatsApp y tienen celular; uno por número. */
async function destinatarios(aprId: string) {
  const filas = await db
    .select({ id: socios.id, nombre: socios.nombre, telefono: socios.telefono })
    .from(socios)
    .where(and(eq(socios.aprId, aprId), eq(socios.activo, true), eq(socios.whatsappConsentimiento, true), isNotNull(socios.telefono)));
  const porNumero = new Map<string, { id: string; nombre: string; telefono: string }>();
  for (const f of filas) {
    const numero = f.telefono ? telefonoParaWhatsapp(f.telefono) : null;
    if (numero && !porNumero.has(numero)) porNumero.set(numero, { id: f.id, nombre: f.nombre, telefono: numero });
  }
  return [...porNumero.values()];
}

/**
 * Manda el aviso de un evento (en el día `dia`) a todos los socios que aceptaron WhatsApp, desde el número de
 * Facilapr y descontando del cupo del plan. Si el cupo no alcanza para todos, no manda ninguno. Nunca lanza.
 */
export async function avisarEventoASocios(aprId: string, eventoId: string, dia?: string): Promise<ResultadoAvisoEvento> {
  try {
    if (!envioAutomaticoActivo()) return { ok: false, error: "Los envíos automáticos de WhatsApp todavía no están activos." };

    const [f] = await db
      .select({ evento: eventosComite, comite: aprs.nombre, plan: aprs.plan })
      .from(eventosComite)
      .innerJoin(aprs, eq(aprs.id, eventosComite.aprId))
      .where(and(eq(eventosComite.id, eventoId), eq(eventosComite.aprId, aprId)))
      .limit(1);
    if (!f) return { ok: false, error: "Ese evento ya no existe." };
    if (!calendarioDisponible(f.plan as Plan)) return { ok: false, error: "El calendario no está disponible en tu plan." };

    const lista = await destinatarios(aprId);
    if (lista.length === 0) return { ok: false, error: "Ningún socio con celular aceptó recibir WhatsApp." };

    const cupo = await cupoWhatsapp(aprId, f.plan as Plan);
    if (cupo.limite === 0) return { ok: false, error: "Tu plan no incluye mensajes automáticos de WhatsApp." };
    if (cupo.restantes !== null && cupo.restantes < lista.length) return { ok: false, error: `Este aviso necesita ${lista.length} mensajes y te quedan ${cupo.restantes} este mes.` };

    const e = f.evento;
    const parametros = (nombre: string) => [primerNombre(nombre), f.comite, e.titulo, cuando(dia ?? e.fecha, e.hora), e.lugar?.trim() || "por confirmar"];

    // Se anotan antes de enviar: así cuentan en el cupo y no salen dos veces si dos personas aprietan a la vez.
    const reservas = await db
      .insert(mensajesWhatsapp)
      .values(lista.map((d) => ({ aprId, socioId: d.id, tipo: "EVENTO" as const, referenciaId: eventoId, plantilla: PLANTILLA_EVENTO })))
      .returning({ id: mensajesWhatsapp.id, socioId: mensajesWhatsapp.socioId });

    let enviados = 0;
    let fallidos = 0;
    let errorPlantilla = false;
    const enviarUno = async (d: (typeof lista)[number]) => {
      const reserva = reservas.find((r) => r.socioId === d.id);
      if (!reserva) return;
      const r = await enviarPlantilla(d.telefono, PLANTILLA_EVENTO, { parametros: parametros(d.nombre) });
      await db
        .update(mensajesWhatsapp)
        .set(r.ok ? { metaId: r.id, updatedAt: new Date() } : { estado: "FALLIDO", error: r.error.slice(0, 300), updatedAt: new Date() })
        .where(eq(mensajesWhatsapp.id, reserva.id));
      if (r.ok) enviados++;
      else {
        fallidos++;
        if (/does not exist|132001|no existe/i.test(r.error)) errorPlantilla = true;
      }
    };
    // De a 10 a la vez: un comité de cientos de socios termina en segundos sin pasar el límite de Meta.
    for (let i = 0; i < lista.length; i += 10) await Promise.all(lista.slice(i, i + 10).map(enviarUno));

    if (enviados === 0) {
      console.error("WhatsApp evento_comite: ningún envío salió.");
      return { ok: false, error: errorPlantilla ? "Este aviso todavía no está disponible. Prueba más tarde." : "WhatsApp no pudo enviar el aviso. Prueba de nuevo." };
    }
    return { ok: true, enviados, fallidos };
  } catch (e) {
    console.error("WhatsApp evento_comite:", e instanceof Error ? e.message : "error");
    return { ok: false, error: "No pudimos enviar el aviso. Vuelve a intentarlo." };
  }
}

/** Para el proceso diario: los eventos de mañana con aviso «1 día antes» o «Ambos» que aún no se recordaron. */
export async function recordarEventosDeManana() {
  const manana = sumarDias(hoyEnChile(), 1);
  const candidatos = await db
    .select()
    .from(eventosComite)
    .where(
      and(
        inArray(eventosComite.avisoSocios, ["ANTES", "AMBOS"]),
        or(isNull(eventosComite.recordadoPara), ne(eventosComite.recordadoPara, manana))
      )
    );

  let recordados = 0;
  for (const e of candidatos) {
    if (!inicios({ ...e, repetir: e.repetir as Repeticion }, manana, manana).includes(manana)) continue;
    // Se marca antes de enviar: si el proceso corre dos veces, no se repite.
    await db.update(eventosComite).set({ recordadoPara: manana }).where(eq(eventosComite.id, e.id));
    const r = await avisarEventoASocios(e.aprId, e.id, manana);
    if (r.ok) recordados++;
    else console.error(`Recordatorio de evento ${e.id}: ${r.error}`);
  }
  return recordados;
}
