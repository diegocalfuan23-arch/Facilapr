"use server";

import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { socios, mensajesSocio } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { enviarMensajeChat, type MensajeChat } from "@/lib/chat-socio";
import { puede, type Plan } from "@/lib/planes";
import { listarConversaciones } from "@/lib/conversaciones";
import { motivoIaCallada } from "@/lib/ia-chat";
import { borrarArchivo, subirArchivoDelChat } from "@/lib/adjuntos";
import { textoDeAdjunto } from "@/lib/adjuntos-comun";
import type { ConversacionResumen } from "@/lib/conversaciones-comun";
import { pedirRespuestaPorWhatsapp, type ResultadoRetomar } from "@/lib/whatsapp-retomar";

const mensajeSchema = z.string().trim().min(1).max(1000);

export type ResultadoEnvioChat =
  | { ok: true; mensaje: MensajeChat }
  | { ok: false; error: string };

export async function enviarMensajeDirectiva(
  socioId: string,
  contenido: string
): Promise<ResultadoEnvioChat> {
  const { user, apr } = await requireAdmin({ secretario: true });

  if (!puede(apr.plan as Plan, "chat")) {
    return { ok: false, error: "El chat en tiempo real es del plan Estándar o superior." };
  }

  const socio = await db.query.socios.findFirst({
    where: and(eq(socios.id, socioId), eq(socios.aprId, apr.id)),
    columns: { id: true },
  });
  if (!socio) {
    return { ok: false, error: "Ese socio no pertenece a tu comité." };
  }

  const parsed = mensajeSchema.safeParse(contenido);
  if (!parsed.success) {
    return { ok: false, error: "Escribe un mensaje válido." };
  }

  const mensaje = await enviarMensajeChat({
    socioId,
    remitente: "DIRECTIVA",
    autorId: user.id,
    contenido: parsed.data,
  });

  return { ok: true, mensaje };
}

/** Un archivo (con o sin texto) de la directiva a un socio. Campos: socioId, archivo, texto. */
export async function enviarAdjuntoDirectiva(formData: FormData): Promise<ResultadoEnvioChat> {
  const { user, apr } = await requireAdmin({ secretario: true });
  if (!puede(apr.plan as Plan, "chat")) {
    return { ok: false, error: "El chat en tiempo real es del plan Estándar o superior." };
  }

  const socioId = String(formData.get("socioId") ?? "");
  const socio = await db.query.socios.findFirst({
    where: and(eq(socios.id, socioId), eq(socios.aprId, apr.id)),
    columns: { id: true },
  });
  if (!socio) return { ok: false, error: "Ese socio no pertenece a tu comité." };

  const archivo = formData.get("archivo");
  if (!(archivo instanceof File)) return { ok: false, error: "Elige un archivo." };
  const texto = String(formData.get("texto") ?? "").trim().slice(0, 1000);

  const subido = await subirArchivoDelChat(archivo);
  if (!subido.ok) return subido;
  try {
    const mensaje = await enviarMensajeChat({
      socioId: socio.id,
      remitente: "DIRECTIVA",
      autorId: user.id,
      contenido: texto || textoDeAdjunto(subido.archivo.nombre),
      archivo: subido.archivo,
    });
    return { ok: true, mensaje };
  } catch (e) {
    await borrarArchivo(subido.archivo.clave);
    throw e;
  }
}

/** Pasadas las 24 h: manda la plantilla que le pide al socio responder, para reabrir la conversación por WhatsApp. */
export async function avisarPorWhatsapp(socioId: string): Promise<ResultadoRetomar> {
  const { apr } = await requireAdmin({ secretario: true });
  if (!puede(apr.plan as Plan, "chat")) return { ok: false, error: "El chat en tiempo real es del plan Estándar o superior." };
  return pedirRespuestaPorWhatsapp(apr.id, socioId);
}

/** Marca como leídos, del lado de la directiva, todos los mensajes de un socio. */
export async function marcarLeidoDirectiva(socioId: string) {
  const { apr } = await requireAdmin({ secretario: true });

  const socio = await db.query.socios.findFirst({
    where: and(eq(socios.id, socioId), eq(socios.aprId, apr.id)),
    columns: { id: true },
  });
  if (!socio) return;

  await db
    .update(mensajesSocio)
    .set({ leidoPorDirectiva: true })
    .where(
      and(
        eq(mensajesSocio.socioId, socioId),
        eq(mensajesSocio.leidoPorDirectiva, false)
      )
    );
}

/** Mensajes que la persona de la directiva escribió ella misma (no los del socio ni los de la IA). */
async function mensajePropio(mensajeId: string) {
  const { user, apr } = await requireAdmin({ secretario: true });
  const [fila] = await db
    .select({ id: mensajesSocio.id, socioId: mensajesSocio.socioId, adjuntoClave: mensajesSocio.adjuntoClave })
    .from(mensajesSocio)
    .innerJoin(socios, eq(socios.id, mensajesSocio.socioId))
    .where(
      and(
        eq(mensajesSocio.id, mensajeId),
        eq(socios.aprId, apr.id),
        eq(mensajesSocio.remitente, "DIRECTIVA"),
        eq(mensajesSocio.autorId, user.id)
      )
    )
    .limit(1);
  return fila ?? null;
}

export async function editarMensajeDirectiva(
  mensajeId: string,
  contenido: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = mensajeSchema.safeParse(contenido);
  if (!parsed.success) return { ok: false, error: "Escribe un mensaje válido." };

  const fila = await mensajePropio(mensajeId);
  if (!fila) return { ok: false, error: "Solo puedes editar tus propios mensajes." };

  await db
    .update(mensajesSocio)
    .set({ contenido: parsed.data, editadoAt: new Date() })
    .where(eq(mensajesSocio.id, fila.id));
  return { ok: true };
}

export async function eliminarMensajeDirectiva(
  mensajeId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const fila = await mensajePropio(mensajeId);
  if (!fila) return { ok: false, error: "Solo puedes eliminar tus propios mensajes." };

  await db.delete(mensajesSocio).where(eq(mensajesSocio.id, fila.id));
  await borrarArchivo(fila.adjuntoClave);
  return { ok: true };
}

/** Pausar o reanudar la IA solo en la conversación de un socio. */
export async function pausarIaConversacion(socioId: string, pausada: boolean) {
  const { apr } = await requireAdmin({ secretario: true });

  const r = await db
    .update(socios)
    .set({ iaPausada: pausada, updatedAt: new Date() })
    // El filtro por aprId impide tocar un socio de otro comité.
    .where(and(eq(socios.id, socioId), eq(socios.aprId, apr.id)))
    .returning({ id: socios.id });

  return r.length > 0;
}

/** Por qué la IA no respondió al último mensaje de un socio (null si no hay nada que avisar). */
export async function consultarMotivoIa(socioId: string): Promise<string | null> {
  const { apr } = await requireAdmin({ secretario: true });
  const socio = await db.query.socios.findFirst({ where: and(eq(socios.id, socioId), eq(socios.aprId, apr.id)), columns: { id: true } });
  if (!socio) return null;
  return motivoIaCallada(socioId);
}

/** La lista de conversaciones, para que la pantalla la vuelva a pedir sola (la usa TanStack Query). */
export async function consultarConversaciones(): Promise<ConversacionResumen[]> {
  const { apr } = await requireAdmin({ secretario: true });
  if (!puede(apr.plan as Plan, "chat")) return [];
  return listarConversaciones(apr.id);
}
