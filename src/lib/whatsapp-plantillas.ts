import { PLANTILLA_EVENTO } from "@/lib/calendario-avisos";

/**
 * Las plantillas del número de Facilapr (WHATSAPP_WABA_ID) que el superadmin puede crear sin entrar a Meta.
 * Meta las revisa antes de dejarlas usar: se crean "en revisión" y quedan aprobadas o rechazadas.
 */

type Definicion = { nombre: string; texto: string; ejemplos: string[] };

export const PLANTILLAS_FACILAPR: Definicion[] = [
  {
    nombre: PLANTILLA_EVENTO,
    texto:
      "Hola {{1}}, te escribimos de parte de {{2}} para avisarte de una actividad del comité de agua.\n\nActividad: {{3}}\nFecha y hora: {{4}}\nLugar: {{5}}\n\nTu participación es importante para el comité y para toda la comunidad. Te esperamos.",
    ejemplos: ["Juan", "APR Los Aromos", "Asamblea general", "sábado 13 de diciembre a las 15:00", "Sede social"],
  },
];

export type PlantillaMeta = { nombre: string; estado: string; idioma: string; motivo: string | null };

const variable = (nombre: string) => process.env[nombre]?.trim() ?? "";
const graph = (ruta: string) => `https://graph.facebook.com/${variable("WHATSAPP_API_VERSION") || "v21.0"}/${ruta}`;
const idioma = () => variable("WHATSAPP_IDIOMA") || "es_CL";

type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

function credenciales(): Resultado<{ token: string; waba: string }> {
  const token = variable("WHATSAPP_TOKEN");
  const waba = variable("WHATSAPP_WABA_ID");
  if (!token || !waba) return { ok: false, error: "Faltan WHATSAPP_TOKEN o WHATSAPP_WABA_ID en Vercel." };
  return { ok: true, datos: { token, waba } };
}

async function llamar<T>(url: string, init: RequestInit): Promise<Resultado<T>> {
  try {
    const r = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    const datos = (await r.json().catch(() => null)) as (T & { error?: { message?: string; error_user_msg?: string } }) | null;
    if (!r.ok || !datos) return { ok: false, error: datos?.error?.error_user_msg ?? datos?.error?.message ?? `Meta respondió ${r.status}.` };
    return { ok: true, datos };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo contactar a Meta." };
  }
}

/** Las plantillas que tiene hoy el número de Facilapr en Meta. */
export async function plantillasEnMeta(): Promise<Resultado<PlantillaMeta[]>> {
  const c = credenciales();
  if (!c.ok) return c;
  const r = await llamar<{ data: { name: string; status: string; language: string; rejected_reason?: string }[] }>(
    graph(`${c.datos.waba}/message_templates?fields=name,status,language,rejected_reason&limit=200`),
    { headers: { Authorization: `Bearer ${c.datos.token}` } }
  );
  if (!r.ok) return r;
  return {
    ok: true,
    datos: r.datos.data.map((p) => ({
      nombre: p.name,
      estado: p.status,
      idioma: p.language,
      motivo: p.rejected_reason && p.rejected_reason !== "NONE" ? p.rejected_reason : null,
    })),
  };
}

/** Pide a Meta crear una de las plantillas de la lista, en el idioma con que el sistema las envía. */
export async function crearPlantilla(nombre: string): Promise<Resultado<{ estado: string }>> {
  const p = PLANTILLAS_FACILAPR.find((x) => x.nombre === nombre);
  if (!p) return { ok: false, error: "Esa plantilla no está en la lista de Facilapr." };
  const c = credenciales();
  if (!c.ok) return c;
  const r = await llamar<{ status?: string }>(graph(`${c.datos.waba}/message_templates`), {
    method: "POST",
    headers: { Authorization: `Bearer ${c.datos.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: p.nombre,
      language: idioma(),
      category: "UTILITY",
      components: [{ type: "BODY", text: p.texto, example: { body_text: [p.ejemplos] } }],
    }),
  });
  if (!r.ok) return r;
  return { ok: true, datos: { estado: r.datos.status ?? "PENDING" } };
}
