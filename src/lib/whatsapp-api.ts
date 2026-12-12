/**
 * Envío de mensajes por la API oficial de WhatsApp (Meta). Un solo número de
 * Facilapr envía en nombre de los comités; los mensajes salen con plantillas
 * aprobadas por Meta.
 *
 * Variables de entorno (en Vercel; nunca en el código):
 *  - WHATSAPP_TOKEN: token de acceso (de prueba mientras no exista el permanente).
 *  - WHATSAPP_PHONE_NUMBER_ID: ID del número que envía.
 *  - WHATSAPP_WABA_ID: ID de la cuenta de WhatsApp Business.
 *  - WHATSAPP_API_VERSION: versión de la API de Graph (por defecto "v21.0").
 *  - WHATSAPP_ENVIO_AUTOMATICO: "1" para que el panel envíe por la API en vez de abrir wa.me.
 *    Se prende solo cuando las plantillas ya están aprobadas.
 *  - WHATSAPP_IDIOMA: código de idioma de las plantillas (por defecto "es_CL", el "Spanish (CHL)" de Meta).
 *    Tiene que coincidir exacto con el de la plantilla o Meta responde "plantilla no encontrada".
 *  Qué plantilla de la boleta se usa lo decide Meta: apenas aprueba `boleta_disponible_v2` o `boleta_vencida` se usan
 *  solas (lib/whatsapp-plantillas-activas.ts); no hay variable que activar.
 */

/** Las variables se leen sin espacios: un espacio al pegar el valor en Vercel hace que Meta responda que el objeto no existe. */
const variable = (nombre: string) => process.env[nombre]?.trim() ?? "";

export const whatsappConfigurado = () =>
  Boolean(variable("WHATSAPP_TOKEN") && variable("WHATSAPP_PHONE_NUMBER_ID"));

/** ¿El panel debe enviar por la API? Credenciales listas y el interruptor prendido. */
export const envioAutomaticoActivo = () =>
  whatsappConfigurado() && process.env.WHATSAPP_ENVIO_AUTOMATICO === "1";

/** Deja un celular chileno como Meta lo pide: solo dígitos y con el 56 delante. */
export function telefonoParaWhatsapp(telefono: string) {
  const digitos = telefono.replace(/\D/g, "");
  if (digitos.length === 9 && digitos.startsWith("9")) return `56${digitos}`;
  if (digitos.length === 11 && digitos.startsWith("569")) return digitos;
  return null;
}

type Resultado = { ok: true; id: string } | { ok: false; error: string };

/** El número compartido de Facilapr (el de los avisos automáticos), o null si no está configurado. */
export function credencialesFacilapr(): { phoneNumberId: string; token: string } | null {
  const phoneNumberId = variable("WHATSAPP_PHONE_NUMBER_ID");
  const token = variable("WHATSAPP_TOKEN");
  return phoneNumberId && token ? { phoneNumberId, token } : null;
}

/**
 * Envía un texto libre. Meta solo lo permite dentro de las 24 horas siguientes al último mensaje de esa persona
 * (la «ventana de atención»); pasado ese plazo hay que usar una plantilla.
 */
export async function enviarTexto(
  telefono: string,
  texto: string,
  credenciales: { phoneNumberId: string; token: string }
): Promise<Resultado> {
  const para = telefonoParaWhatsapp(telefono);
  if (!para) return { ok: false, error: "El teléfono no es un celular chileno válido." };
  const version = variable("WHATSAPP_API_VERSION") || "v21.0";
  const respuesta = await fetch(`https://graph.facebook.com/${version}/${credenciales.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${credenciales.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "text", text: { body: texto, preview_url: false } }),
  });
  const datos = (await respuesta.json().catch(() => null)) as { messages?: { id: string }[]; error?: { message?: string } } | null;
  if (!respuesta.ok || !datos?.messages?.[0]) return { ok: false, error: datos?.error?.message ?? `WhatsApp respondió ${respuesta.status}.` };
  return { ok: true, id: datos.messages[0].id };
}

/**
 * Envía un archivo, que Meta descarga desde su dirección pública. Rige la misma ventana de 24 horas que en un texto.
 * Las fotos, los audios y los videos van como tales; lo demás, como documento.
 */
export async function enviarArchivo(
  telefono: string,
  archivo: { url: string; nombre: string; tipo: string },
  texto: string | undefined,
  credenciales: { phoneNumberId: string; token: string }
): Promise<Resultado> {
  const para = telefonoParaWhatsapp(telefono);
  if (!para) return { ok: false, error: "El teléfono no es un celular chileno válido." };
  const clase = /^image\/(jpeg|png)$/.test(archivo.tipo) ? "image" : archivo.tipo.startsWith("audio/") ? "audio" : archivo.tipo.startsWith("video/") ? "video" : "document";
  const contenido = {
    link: archivo.url,
    // Un audio no admite texto.
    ...(texto && clase !== "audio" ? { caption: texto } : {}),
    ...(clase === "document" ? { filename: archivo.nombre } : {}),
  };
  const version = variable("WHATSAPP_API_VERSION") || "v21.0";
  const respuesta = await fetch(`https://graph.facebook.com/${version}/${credenciales.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${credenciales.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: clase, [clase]: contenido }),
  });
  const datos = (await respuesta.json().catch(() => null)) as { messages?: { id: string }[]; error?: { message?: string } } | null;
  if (!respuesta.ok || !datos?.messages?.[0]) return { ok: false, error: datos?.error?.message ?? `WhatsApp respondió ${respuesta.status}.` };
  return { ok: true, id: datos.messages[0].id };
}

/** Lo más grande que se baja de WhatsApp. */
const MAX_DESCARGA = 16 * 1024 * 1024;

/** Baja un archivo que alguien mandó al número del comité. Null si no se pudo o pesa demasiado. Nunca lanza. */
export async function descargarArchivoDeMeta(mediaId: string, credenciales: { token: string }): Promise<{ bytes: Buffer; tipo: string } | null> {
  try {
    const version = variable("WHATSAPP_API_VERSION") || "v21.0";
    const headers = { Authorization: `Bearer ${credenciales.token}` };
    const ficha = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(mediaId)}`, { headers, signal: AbortSignal.timeout(8000) });
    const datos = (await ficha.json().catch(() => null)) as { url?: string; mime_type?: string; file_size?: number } | null;
    if (!ficha.ok || !datos?.url?.startsWith("https://") || (datos.file_size ?? 0) > MAX_DESCARGA) return null;
    const archivo = await fetch(datos.url, { headers, signal: AbortSignal.timeout(15000) });
    if (!archivo.ok) return null;
    const bytes = Buffer.from(await archivo.arrayBuffer());
    return bytes.length > 0 && bytes.length <= MAX_DESCARGA ? { bytes, tipo: datos.mime_type ?? "" } : null;
  } catch (e) {
    console.error("WhatsApp: no se pudo descargar un archivo:", e instanceof Error ? e.message : "error");
    return null;
  }
}

/**
 * Envía una plantilla aprobada. `parametros` son los valores de {{1}}, {{2}}… del cuerpo;
 * `sufijoBoton` es lo que va al final de la dirección del botón dinámico (si la plantilla lo tiene).
 * `credenciales` es el número y el acceso del comité, si conectó el suyo; sin ellas sale por el número de Facilapr.
 */
export async function enviarPlantilla(
  telefono: string,
  plantilla: string,
  {
    idioma = process.env.WHATSAPP_IDIOMA ?? "es_CL",
    parametros = [],
    sufijoBoton,
    credenciales,
  }: {
    idioma?: string;
    parametros?: string[];
    sufijoBoton?: string;
    credenciales?: { phoneNumberId: string; token: string } | null;
  } = {},
): Promise<Resultado> {
  const numeroId = credenciales?.phoneNumberId ?? variable("WHATSAPP_PHONE_NUMBER_ID");
  const token = credenciales?.token ?? variable("WHATSAPP_TOKEN");
  if (!numeroId || !token) return { ok: false, error: "WhatsApp no está configurado." };
  const para = telefonoParaWhatsapp(telefono);
  if (!para) return { ok: false, error: "El teléfono no es un celular chileno válido." };

  const version = variable("WHATSAPP_API_VERSION") || "v21.0";
  const respuesta = await fetch(`https://graph.facebook.com/${version}/${numeroId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: para,
      type: "template",
      template: {
        name: plantilla,
        language: { code: idioma },
        ...(parametros.length || sufijoBoton
          ? {
              components: [
                ...(parametros.length
                  ? [{ type: "body", parameters: parametros.map((text) => ({ type: "text", text })) }]
                  : []),
                ...(sufijoBoton
                  ? [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: sufijoBoton }] }]
                  : []),
              ],
            }
          : {}),
      },
    }),
  });

  const datos = (await respuesta.json().catch(() => null)) as {
    messages?: { id: string; message_status?: string }[];
    contacts?: { wa_id?: string }[];
    error?: { message?: string };
  } | null;
  if (!respuesta.ok || !datos?.messages?.[0]) {
    return { ok: false, error: datos?.error?.message ?? `WhatsApp respondió ${respuesta.status}.` };
  }
  // Para rastrear una entrega que no llegó: a qué número salió (solo las últimas 4 cifras) y con qué estado.
  console.info(
    `WhatsApp aceptó ${plantilla}: ${datos.messages[0].id} → …${datos.contacts?.[0]?.wa_id?.slice(-4) ?? "?"} (${datos.messages[0].message_status ?? "sin estado"})`,
  );
  return { ok: true, id: datos.messages[0].id };
}
