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
  // Mismo texto que textoAvisoCorteApi (lib/whatsapp.ts) con la v3: si se cambia uno, cambiar el otro.
  {
    nombre: "aviso_corte_v3",
    texto:
      "Hola {{1}}, te escribe {{2}}. Tu cuenta de agua tiene {{3}} vencidos hace {{4}} días. Para evitar el corte del servicio, regulariza tu deuda dentro de los próximos {{5}} días.\n\nCómo pagar: {{6}}\n\nSi ya pagaste, ignora este mensaje.",
    ejemplos: ["Luis", "APR Los Aromos", "$22.200", "45", "3", "Transferencia a CuentaRUT 12.345.678-9"],
  },
  // Mismo texto que textoBoletaVencidaApi (lib/whatsapp.ts).
  {
    nombre: "estado_boleta_vencida",
    texto:
      "Hola {{1}}, {{2}} te informa el estado de tu boleta de agua.\n\nPeríodo: {{3}}\nSaldo pendiente: {{4}}\nFecha de vencimiento: {{5}}\nFormas de pago: {{6}}\n\nSi ya realizaste el pago, no necesitas hacer nada más.",
    ejemplos: ["Luis", "APR Los Aromos", "noviembre 2026", "$8.900", "29 de noviembre", "Transferencia a CuentaRUT 12.345.678-9"],
  },
];

export type PlantillaMeta = {
  id: string;
  nombre: string;
  estado: string;
  idioma: string;
  motivo: string | null;
  categoria: string;
  /** El cuerpo del mensaje, con sus {{n}}. Null si no se pudo leer. */
  texto: string | null;
  /** Los ejemplos con que se aprobó cada variable. */
  ejemplos: string[];
};

type ComponenteMeta = { type: string; text?: string; example?: { body_text?: string[][] } };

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
  const r = await llamar<{
    data: { id: string; name: string; status: string; language: string; category: string; rejected_reason?: string; components?: ComponenteMeta[] }[];
  }>(graph(`${c.datos.waba}/message_templates?fields=id,name,status,language,category,rejected_reason,components&limit=200`), {
    headers: { Authorization: `Bearer ${c.datos.token}` },
  });
  if (!r.ok) return r;
  return {
    ok: true,
    datos: r.datos.data.map((p) => {
      const cuerpo = p.components?.find((x) => x.type === "BODY");
      return {
        id: p.id,
        nombre: p.name,
        estado: p.status,
        idioma: p.language,
        categoria: p.category,
        motivo: p.rejected_reason && p.rejected_reason !== "NONE" ? p.rejected_reason : null,
        texto: cuerpo?.text ?? null,
        ejemplos: cuerpo?.example?.body_text?.[0] ?? [],
      };
    }),
  };
}

/** Pide a Meta crear una de las plantillas de la lista, en el idioma con que el sistema las envía. */
export async function crearPlantilla(nombre: string): Promise<Resultado<{ estado: string }>> {
  const p = PLANTILLAS_FACILAPR.find((x) => x.nombre === nombre);
  if (!p) return { ok: false, error: "Esa plantilla no está en la lista de Facilapr." };
  return enviarAMeta({ ...p, categoria: "UTILITY" });
}

export type NuevaPlantilla = { nombre: string; categoria: "UTILITY" | "MARKETING"; texto: string; ejemplos: string[] };

/** Las variables {{n}} del texto, en orden y sin repetir. */
export const variablesDe = (texto: string) => [...new Set([...texto.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);

/** Una plantilla escrita a mano en el superadmin: se revisa lo que Meta rechazaría sin explicar bien. */
export async function crearPlantillaLibre(p: NuevaPlantilla): Promise<Resultado<{ estado: string }>> {
  if (!/^[a-z0-9_]{1,512}$/.test(p.nombre)) return { ok: false, error: "El nombre solo admite minúsculas, números y guion bajo." };
  const texto = p.texto.trim();
  if (!texto) return { ok: false, error: "Falta el texto." };
  const vars = variablesDe(texto);
  if (vars.some((n, i) => n !== i + 1)) return { ok: false, error: "Las variables deben ir seguidas: {{1}}, {{2}}, {{3}}…" };
  if (/^\{\{\d+\}\}/.test(texto) || /\{\{\d+\}\}$/.test(texto)) return { ok: false, error: "El texto no puede empezar ni terminar con una variable." };
  const ejemplos = p.ejemplos.slice(0, vars.length).map((e) => e.trim());
  if (ejemplos.length !== vars.length || ejemplos.some((e) => !e)) return { ok: false, error: "Falta un ejemplo para cada variable." };
  return enviarAMeta({ nombre: p.nombre, categoria: p.categoria, texto, ejemplos });
}

async function enviarAMeta(p: NuevaPlantilla): Promise<Resultado<{ estado: string }>> {
  const c = credenciales();
  if (!c.ok) return c;
  const r = await llamar<{ status?: string }>(graph(`${c.datos.waba}/message_templates`), {
    method: "POST",
    headers: { Authorization: `Bearer ${c.datos.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: p.nombre,
      language: idioma(),
      category: p.categoria,
      components: [{ type: "BODY", text: p.texto, ...(p.ejemplos.length ? { example: { body_text: [p.ejemplos] } } : {}) }],
    }),
  });
  if (!r.ok) return r;
  return { ok: true, datos: { estado: r.datos.status ?? "PENDING" } };
}

/**
 * Cambia el texto de una plantilla que ya existe en Meta. El nombre, el idioma y la categoría no cambian; el resto de sus
 * partes (encabezado, pie, botones) se conserva tal cual. Meta la vuelve a revisar y limita las ediciones: una cada 24 horas
 * por plantilla y unas 10 al mes. Mientras se revisa, sigue usándose la versión anterior.
 */
export async function editarPlantilla(p: { id: string; texto: string; ejemplos: string[] }): Promise<Resultado<{ estado: string }>> {
  const c = credenciales();
  if (!c.ok) return c;
  if (!/^\d{5,30}$/.test(p.id)) return { ok: false, error: "Plantilla inválida." };
  const texto = p.texto.trim();
  if (!texto) return { ok: false, error: "Falta el texto." };
  const vars = variablesDe(texto);
  if (vars.some((n, i) => n !== i + 1)) return { ok: false, error: "Las variables deben ir seguidas: {{1}}, {{2}}, {{3}}…" };
  if (/^\{\{\d+\}\}/.test(texto) || /\{\{\d+\}\}$/.test(texto)) return { ok: false, error: "El texto no puede empezar ni terminar con una variable." };
  const ejemplos = p.ejemplos.slice(0, vars.length).map((e) => e.trim());
  if (ejemplos.length !== vars.length || ejemplos.some((e) => !e)) return { ok: false, error: "Falta un ejemplo para cada variable." };

  const actual = await llamar<{ components?: ComponenteMeta[] }>(graph(`${p.id}?fields=components`), { headers: { Authorization: `Bearer ${c.datos.token}` } });
  if (!actual.ok) return actual;
  const componentes = (actual.datos.components ?? []).map((x) =>
    x.type === "BODY" ? { type: "BODY", text: texto, ...(ejemplos.length ? { example: { body_text: [ejemplos] } } : {}) } : x
  );
  if (!componentes.some((x) => x.type === "BODY")) return { ok: false, error: "La plantilla no tiene cuerpo." };
  const r = await llamar<{ success?: boolean }>(graph(p.id), {
    method: "POST",
    headers: { Authorization: `Bearer ${c.datos.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ components: componentes }),
  });
  if (!r.ok) return r;
  return { ok: true, datos: { estado: "PENDING" } };
}

/**
 * Borra una plantilla del número de Facilapr (solo ese idioma, por su id). Meta no deja volver a crear otra con el mismo
 * nombre hasta unas 4 semanas después, y los envíos que la usen empiezan a fallar.
 */
export async function eliminarPlantilla(p: { id: string; nombre: string }): Promise<Resultado<{ estado: string }>> {
  const c = credenciales();
  if (!c.ok) return c;
  if (!/^\d{5,30}$/.test(p.id) || !/^[a-z0-9_]{1,512}$/.test(p.nombre)) return { ok: false, error: "Plantilla inválida." };
  const r = await llamar<{ success?: boolean }>(
    graph(`${c.datos.waba}/message_templates?hsm_id=${encodeURIComponent(p.id)}&name=${encodeURIComponent(p.nombre)}`),
    { method: "DELETE", headers: { Authorization: `Bearer ${c.datos.token}` } }
  );
  if (!r.ok) return r;
  return { ok: true, datos: { estado: "DELETED" } };
}
