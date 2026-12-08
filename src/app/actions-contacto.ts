"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { consultas } from "@/lib/db/schema";
import { normalizarTelefono } from "@/lib/formato";

export type ResultadoConsulta = { ok: true } | { ok: false; error: string };

const consultaSchema = z.object({
  nombre: z.string().trim().min(2, "Escribe tu nombre.").max(120),
  apr: z.string().trim().min(2, "Indica el nombre de tu comité.").max(160),
  /** Viene uno de los dos: la portada pide «Email o teléfono». */
  correo: z.string().trim().max(160).email("Revisa tu correo.").optional(),
  telefono: z
    .string()
    .trim()
    .max(30)
    .refine((t) => t.replace(/\D/g, "").length >= 8, "Revisa tu teléfono.")
    .optional(),
  mensaje: z.string().trim().max(2000).optional(),
  /** document.referrer capturado en el cliente al montar el formulario. */
  origenCliente: z.string().trim().max(300).optional(),
  /** Campo trampa: los humanos no lo ven, los bots sí lo llenan. */
  sitioWeb: z.string().max(0).optional(),
});

/**
 * "https://www.google.com/search?q=..." → "google.com". Nos importa el
 * dominio de origen, no la URL completa (que puede traer la búsqueda
 * exacta de alguien, dato que no necesitamos guardar).
 */
function origenLegible(referrer: string | null): string {
  if (!referrer) return "directo";
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, "");
    // Un referrer del propio dominio no es "origen externo": es solo
    // navegación interna (ej. de /panel a la landing).
    if (host.endsWith("facilapr.cl")) return "directo";
    return host;
  } catch {
    return "directo";
  }
}

/**
 * Límite por proceso: un mismo servidor no acepta una avalancha de consultas.
 * En memoria, así que se pierde al reiniciar y no es exacto con varias
 * instancias — suficiente contra el spam casual, que es lo que hay hoy.
 */
const VENTANA_MS = 60_000;
const MAX_POR_VENTANA = 5;
const envios: number[] = [];

function demasiadasSeguidas(): boolean {
  const ahora = Date.now();
  while (envios.length > 0 && ahora - envios[0] > VENTANA_MS) envios.shift();
  if (envios.length >= MAX_POR_VENTANA) return true;
  envios.push(ahora);
  return false;
}

export async function enviarConsulta(
  _prev: ResultadoConsulta | null,
  formData: FormData
): Promise<ResultadoConsulta> {
  const parsed = consultaSchema.safeParse({
    nombre: formData.get("nombre"),
    apr: formData.get("apr"),
    correo: formData.get("correo") || undefined,
    telefono: formData.get("telefono") || undefined,
    mensaje: formData.get("mensaje") || undefined,
    origenCliente: formData.get("origenCliente") || undefined,
    sitioWeb: formData.get("sitioWeb") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  if (!parsed.data.correo && !parsed.data.telefono) return { ok: false, error: "Déjanos un correo o un teléfono." };

  // El bot llenó la trampa: respondemos ok para no darle pistas, sin guardar.
  if (parsed.data.sitioWeb) return { ok: true };

  if (demasiadasSeguidas()) {
    return {
      ok: false,
      error: "Demasiadas consultas seguidas. Intenta en unos minutos.",
    };
  }

  // El del cliente es más confiable (captura la primera carga real de la
  // página); la cabecera del servidor es respaldo si el JS no llegó a
  // correr a tiempo o el navegador la bloqueó.
  const referrerServidor = (await headers()).get("referer");
  const origen = origenLegible(parsed.data.origenCliente || referrerServidor);

  try {
    await db.insert(consultas).values({
      nombre: parsed.data.nombre,
      apr: parsed.data.apr,
      contacto: parsed.data.correo ?? parsed.data.telefono!,
      telefono: parsed.data.telefono ? normalizarTelefono(parsed.data.telefono) : null,
      mensaje: parsed.data.mensaje ?? null,
      origen,
    });
  } catch {
    return {
      ok: false,
      error:
        "No pudimos registrar tu consulta. Escríbenos por WhatsApp al +56 9 4250 6724.",
    };
  }

  return { ok: true };
}
