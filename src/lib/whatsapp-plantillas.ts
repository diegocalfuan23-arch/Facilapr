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
  encabezado: EncabezadoPlantilla;
  pie: string | null;
  botones: BotonPlantilla[];
};

/** El encabezado de una plantilla. Imagen, video y PDF solo se leen: crearlos pide subir un archivo de muestra a Meta. */
export type EncabezadoPlantilla = { tipo: "ninguno" } | { tipo: "texto"; texto: string } | { tipo: "imagen" | "video" | "documento" };

export type BotonPlantilla =
  | { tipo: "respuesta"; texto: string }
  | { tipo: "enlace"; texto: string; url: string; dinamico: boolean; ejemplo?: string }
  | { tipo: "llamar"; texto: string; telefono: string }
  | { tipo: "copiar"; ejemplo: string };

/** Lo que Meta deja poner en una plantilla. */
export const LIMITES_PLANTILLA = { botones: 10, enlace: 2, llamar: 1, copiar: 1, textoBoton: 25, pie: 60, encabezado: 60 };

type BotonMeta = { type: string; text?: string; url?: string; phone_number?: string; example?: string[] };
type ComponenteMeta = { type: string; format?: string; text?: string; example?: { body_text?: string[][]; header_text?: string[] }; buttons?: BotonMeta[] };

function leerEncabezado(c?: ComponenteMeta): EncabezadoPlantilla {
  if (!c) return { tipo: "ninguno" };
  if (c.format === "TEXT") return { tipo: "texto", texto: c.text ?? "" };
  if (c.format === "IMAGE") return { tipo: "imagen" };
  if (c.format === "VIDEO") return { tipo: "video" };
  if (c.format === "DOCUMENT") return { tipo: "documento" };
  return { tipo: "ninguno" };
}

function leerBotones(c?: ComponenteMeta): BotonPlantilla[] {
  const lista: BotonPlantilla[] = [];
  for (const b of c?.buttons ?? []) {
    if (b.type === "QUICK_REPLY") lista.push({ tipo: "respuesta", texto: b.text ?? "" });
    else if (b.type === "URL") {
      const url = b.url ?? "";
      const dinamico = /\{\{1\}\}$/.test(url);
      const base = url.replace(/\{\{1\}\}$/, "");
      const completo = b.example?.[0];
      lista.push({ tipo: "enlace", texto: b.text ?? "", url, dinamico, ...(dinamico && completo?.startsWith(base) ? { ejemplo: completo.slice(base.length) } : {}) });
    } else if (b.type === "PHONE_NUMBER") lista.push({ tipo: "llamar", texto: b.text ?? "", telefono: b.phone_number ?? "" });
    else if (b.type === "COPY_CODE") lista.push({ tipo: "copiar", ejemplo: b.example?.[0] ?? "" });
  }
  return lista;
}

/** Encabezado, pie y botones nuevos de una plantilla. `undefined`: no se tocan los que ya tiene. */
type Extras = { encabezado?: EncabezadoPlantilla; pie?: string | null; botones?: BotonPlantilla[] };

/** Lo que Meta rechazaría sin explicar bien, dicho en claro. Null si está todo bien. */
function revisarExtras(x: Extras): string | null {
  const L = LIMITES_PLANTILLA;
  if (x.encabezado?.tipo === "texto") {
    const t = x.encabezado.texto.trim();
    if (!t) return "Escribe el texto del encabezado.";
    if (t.length > L.encabezado) return `El encabezado admite hasta ${L.encabezado} caracteres.`;
    if (/\{\{|\}\}/.test(t)) return "El encabezado no admite variables.";
  }
  const pie = x.pie?.trim();
  if (pie) {
    if (pie.length > L.pie) return `El pie admite hasta ${L.pie} caracteres.`;
    if (/\{\{|\}\}/.test(pie)) return "El pie no admite variables.";
  }
  const botones = x.botones ?? [];
  if (botones.length > L.botones) return `Hasta ${L.botones} botones.`;
  const cuenta = (t: BotonPlantilla["tipo"]) => botones.filter((b) => b.tipo === t).length;
  if (cuenta("enlace") > L.enlace) return `Hasta ${L.enlace} botones de enlace.`;
  if (cuenta("llamar") > L.llamar) return "Solo un botón de llamada.";
  if (cuenta("copiar") > L.copiar) return "Solo un botón de copiar código.";
  for (const b of botones) {
    if (b.tipo !== "copiar") {
      const t = b.texto.trim();
      if (!t) return "Cada botón necesita su texto.";
      if (t.length > L.textoBoton) return `El texto de un botón admite hasta ${L.textoBoton} caracteres.`;
    }
    if (b.tipo === "enlace") {
      if (!/^https:\/\/\S+\.\S+/.test(b.url)) return "El enlace debe empezar con https://";
      if (b.dinamico && !b.url.endsWith("{{1}}")) return "En un enlace dinámico, {{1}} va al final.";
      if (!b.dinamico && /\{\{|\}\}/.test(b.url)) return "Un enlace fijo no lleva variables.";
      if (b.dinamico && !b.ejemplo?.trim()) return "Falta el ejemplo de la parte variable del enlace.";
    }
    if (b.tipo === "llamar" && b.telefono.replace(/\D/g, "").length < 11) return "El teléfono lleva el código de país: +56 9 …";
    if (b.tipo === "copiar" && (!b.ejemplo.trim() || b.ejemplo.length > 15)) return "El código de ejemplo es obligatorio y admite hasta 15 caracteres.";
  }
  return null;
}

/** Meta pide las respuestas rápidas juntas y aparte de los botones de acción. */
const ordenarBotones = (b: BotonPlantilla[]) => [...b.filter((x) => x.tipo !== "respuesta"), ...b.filter((x) => x.tipo === "respuesta")];

function componenteEncabezado(e: EncabezadoPlantilla | undefined): ComponenteMeta | null {
  return e?.tipo === "texto" ? { type: "HEADER", format: "TEXT", text: e.texto.trim() } : null;
}

const componentePie = (pie: string | null | undefined): ComponenteMeta | null => (pie?.trim() ? { type: "FOOTER", text: pie.trim() } : null);

function componenteBotones(botones: BotonPlantilla[] | undefined): ComponenteMeta | null {
  if (!botones?.length) return null;
  return {
    type: "BUTTONS",
    buttons: ordenarBotones(botones).map((b): BotonMeta => {
      if (b.tipo === "respuesta") return { type: "QUICK_REPLY", text: b.texto.trim() };
      if (b.tipo === "enlace") {
        const base = b.url.replace(/\{\{1\}\}$/, "");
        return { type: "URL", text: b.texto.trim(), url: b.url, ...(b.dinamico ? { example: [`${base}${b.ejemplo!.trim()}`] } : {}) };
      }
      if (b.tipo === "llamar") return { type: "PHONE_NUMBER", text: b.texto.trim(), phone_number: b.telefono.replace(/[^\d+]/g, "") };
      return { type: "COPY_CODE", example: [b.ejemplo.trim()] };
    }),
  };
}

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
      const pie = p.components?.find((x) => x.type === "FOOTER")?.text?.trim();
      return {
        id: p.id,
        nombre: p.name,
        estado: p.status,
        idioma: p.language,
        categoria: p.category,
        motivo: p.rejected_reason && p.rejected_reason !== "NONE" ? p.rejected_reason : null,
        texto: cuerpo?.text ?? null,
        ejemplos: cuerpo?.example?.body_text?.[0] ?? [],
        encabezado: leerEncabezado(p.components?.find((x) => x.type === "HEADER")),
        pie: pie || null,
        botones: leerBotones(p.components?.find((x) => x.type === "BUTTONS")),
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

export type NuevaPlantilla = { nombre: string; categoria: "UTILITY" | "MARKETING"; texto: string; ejemplos: string[] } & Extras;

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
  if (p.encabezado && p.encabezado.tipo !== "ninguno" && p.encabezado.tipo !== "texto") return { ok: false, error: "Un encabezado con imagen, video o PDF todavía no se puede crear desde aquí." };
  const error = revisarExtras(p);
  if (error) return { ok: false, error };
  return enviarAMeta({ nombre: p.nombre, categoria: p.categoria, texto, ejemplos, encabezado: p.encabezado, pie: p.pie, botones: p.botones });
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
      components: [
        componenteEncabezado(p.encabezado),
        { type: "BODY", text: p.texto, ...(p.ejemplos.length ? { example: { body_text: [p.ejemplos] } } : {}) },
        componentePie(p.pie),
        componenteBotones(p.botones),
      ].filter(Boolean),
    }),
  });
  if (!r.ok) return r;
  return { ok: true, datos: { estado: r.datos.status ?? "PENDING" } };
}

/**
 * Cambia el texto de una plantilla que ya existe en Meta, y su encabezado de texto, pie y botones si se mandan. El nombre, el
 * idioma y la categoría no cambian; lo que no se manda se conserva tal cual, y un encabezado con imagen, video o PDF también.
 * Meta la vuelve a revisar y limita las ediciones: una cada 24 horas
 * por plantilla y unas 10 al mes. Mientras se revisa, sigue usándose la versión anterior.
 */
export async function editarPlantilla(p: { id: string; texto: string; ejemplos: string[] } & Extras): Promise<Resultado<{ estado: string }>> {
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

  const errorExtras = revisarExtras(p);
  if (errorExtras) return { ok: false, error: errorExtras };

  const actual = await llamar<{ components?: ComponenteMeta[] }>(graph(`${p.id}?fields=components`), { headers: { Authorization: `Bearer ${c.datos.token}` } });
  if (!actual.ok) return actual;
  const hay = (tipo: string) => actual.datos.components?.find((x) => x.type === tipo) ?? null;
  if (!hay("BODY")) return { ok: false, error: "La plantilla no tiene cuerpo." };
  const encabezadoActual = hay("HEADER");
  const conMedio = !!encabezadoActual && encabezadoActual.format !== "TEXT";
  const componentes = [
    // Un encabezado con archivo no se puede rehacer desde aquí: se deja como está.
    p.encabezado === undefined || conMedio ? encabezadoActual : componenteEncabezado(p.encabezado),
    { type: "BODY", text: texto, ...(ejemplos.length ? { example: { body_text: [ejemplos] } } : {}) },
    p.pie === undefined ? hay("FOOTER") : componentePie(p.pie),
    p.botones === undefined ? hay("BUTTONS") : componenteBotones(p.botones),
  ].filter(Boolean);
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
