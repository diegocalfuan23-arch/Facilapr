import { constants } from "node:crypto";
import https from "node:https";
import type { Ambiente } from "@/lib/sii/conexion";
import { leerCaf, type Caf } from "@/lib/sii/folios";

/**
 * Pide folios (CAF) al portal del SII entrando con el certificado del comité, como lo haría la persona en el navegador.
 * No es una API oficial: si el SII cambia sus páginas, falla con un aviso y el comité sube el archivo a mano.
 *
 * - Cada paso se manda UNA sola vez: tras «Solicitar numeración» el SII ya otorgó los folios y repetir los gastaría.
 * - Solo se reintenta abrir la sesión, que no gasta nada.
 * - Ni el certificado, ni su clave, ni el archivo de folios se registran.
 */

const SERVIDORES: Record<Ambiente, string> = {
  certificacion: "https://maullin.sii.cl",
  produccion: "https://palena.sii.cl",
};

/** Lo más que se pide de una vez. */
export const MAXIMO_POR_PEDIDO = 1000;

export type Entrada = {
  ambiente: Ambiente;
  /** RUT del emisor sin puntos ni guion, y su dígito verificador. */
  rut: string;
  dv: string;
  tipo: number;
  cantidad: number;
  llave: string;
  certificado: string;
  cadena: string;
};

export type Resultado = { ok: true; caf: Caf; xml: string } | { ok: false; error: string };

/** Los formularios del SII van en ISO-8859-1. */
const codificar = (s: string) =>
  [...Buffer.from(s, "latin1")].map((b) => (/[A-Za-z0-9_.*-]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : b === 32 ? "+" : `%${b.toString(16).toUpperCase().padStart(2, "0")}`)).join("");
const cuerpoDe = (campos: Record<string, string>) => Object.entries(campos).map(([k, v]) => `${codificar(k)}=${codificar(v)}`).join("&");

/** El formulario de una página, aunque el SII no lo cierre. */
function formulario(html: string, conCampo?: string) {
  const forms = [...html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/gi)].map((m) => m[0]);
  const desdeForm = /<form\b/i.test(html) ? html.slice(html.search(/<form\b/i)) : "";
  const f = (conCampo ? forms.find((x) => new RegExp(`name\\s*=\\s*["']?${conCampo}\\b`, "i").test(x)) : undefined) ?? (conCampo ? desdeForm : (forms[0] ?? desdeForm));
  const action = f.match(/<form\b[^>]*action\s*=\s*["']?([^"'\s>]+)/i)?.[1] ?? "";
  const campos: Record<string, string> = {};
  for (const m of f.matchAll(/<input\b[^>]*>/gi)) {
    const nombre = m[0].match(/name\s*=\s*["']?([^"'\s>]+)/i)?.[1];
    const clase = (m[0].match(/type\s*=\s*["']?([^"'\s>]+)/i)?.[1] ?? "text").toLowerCase();
    if (!nombre || clase === "button" || clase === "reset") continue;
    campos[nombre] = (m[0].match(/value\s*=\s*"([^"]*)"/i) ?? m[0].match(/value\s*=\s*'([^']*)'/i) ?? m[0].match(/value\s*=\s*([^\s>"']+)/i))?.[1] ?? "";
  }
  for (const m of f.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)) {
    const nombre = m[1].match(/name\s*=\s*["']?([^"'\s>]+)/i)?.[1];
    if (!nombre) continue;
    const op = m[2].match(/<option\b[^>]*\bselected\b[^>]*value\s*=\s*["']?([^"'\s>]*)/i) ?? m[2].match(/<option\b[^>]*value\s*=\s*["']?([^"'\s>]*)/i);
    campos[nombre] = op?.[1] ?? "";
  }
  return { action, campos };
}

/** Lo que dice una página, en texto corto y sin nada que parezca un archivo de folios. */
const textoDe = (html: string, max = 200) =>
  html
    .replace(/<AUTORIZACION[\s\S]*?<\/AUTORIZACION>/gi, "")
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&oacute;/g, "ó").replace(/&aacute;/g, "á").replace(/&eacute;/g, "é").replace(/&iacute;/g, "í").replace(/&uacute;/g, "ú").replace(/&ntilde;/g, "ñ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const cafDe = (html: string) => html.match(/<AUTORIZACION[\s\S]*?<\/AUTORIZACION>/i)?.[0] ?? null;

export async function pedirFoliosSii(e: Entrada): Promise<Resultado> {
  const base = SERVIDORES[e.ambiente];
  const agente = new https.Agent({
    key: e.llave,
    // El portal pide el certificado propio con los de la entidad que lo emitió; solo el propio da «unknown ca».
    cert: e.certificado + e.cadena,
    // El servidor del SII usa una renegociación TLS antigua.
    secureOptions: constants.SSL_OP_LEGACY_SERVER_CONNECT,
    keepAlive: false,
  });
  const galletas = new Map<string, string>();

  const pedir = (url: string, cuerpo?: string) =>
    new Promise<{ estado: number; destino?: string; html: string }>((resolver, fallar) => {
      const u = new URL(url, base);
      const peticion = https.request(
        u,
        {
          agent: agente,
          method: cuerpo === undefined ? "GET" : "POST",
          timeout: 60_000,
          headers: {
            "User-Agent": "Mozilla/4.0 (compatible; Facilapr)",
            ...(galletas.size ? { Cookie: [...galletas].map(([k, v]) => `${k}=${v}`).join("; ") } : {}),
            ...(cuerpo === undefined ? {} : { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(cuerpo) }),
          },
        },
        (r) => {
          for (const c of r.headers["set-cookie"] ?? []) {
            const [par] = c.split(";");
            const i = par.indexOf("=");
            if (i > 0) galletas.set(par.slice(0, i).trim(), par.slice(i + 1).trim());
          }
          const trozos: Buffer[] = [];
          r.on("data", (d) => trozos.push(d));
          r.on("end", () => resolver({ estado: r.statusCode ?? 0, destino: r.headers.location, html: Buffer.concat(trozos).toString("latin1") }));
        }
      );
      peticion.on("timeout", () => peticion.destroy(new Error("sin respuesta")));
      peticion.on("error", fallar);
      if (cuerpo !== undefined) peticion.write(cuerpo);
      peticion.end();
    });

  const aqui = (accion: string) => new URL(accion, `${base}/cvc_cgi/dte/`).href;
  // Rastro de los pasos (solo direcciones, nombres de campos y un texto corto), para saber dónde se desvía el SII.
  const traza: string[] = [];
  const rastro = (paso: string, r: { estado: number; html: string }, f?: { action: string; campos: Record<string, string> }) =>
    traza.push(`${paso}: ${r.estado} ${f ? `${f.action || "sin form"} [${Object.keys(f.campos).join(",")}] ` : ""}«${textoDe(r.html, 1500).replace(/^.*?DOCUMENTOS\s+SOLICITUD DE TIMBRAJE ELECTRONICO DE DOCUMENTOS\s*/i, "").slice(0, 900)}»`);
  const falla = (error: string): Resultado => ({ ok: false, error: traza.length ? `${error} · Detalle: ${traza.join(" | ")}` : error });
  const rutaCvc = `${base}/cvc_cgi/dte/of_solicita_folios`;
  let sesion = false;

  try {
    // 1. Entrar con el certificado. Aún no se pide nada, así que se puede reintentar.
    for (let intento = 1; intento <= 3 && !sesion; intento++) {
      try {
        galletas.clear();
        await pedir(`https://herculesr.sii.cl/cgi_AUT2000/CAutInicio.cgi?${rutaCvc}`, cuerpoDe({ referencia: rutaCvc }));
        let destino: string | undefined = (await pedir(rutaCvc)).destino;
        for (let i = 0; destino && i < 5; i++) destino = (await pedir(destino)).destino;
        sesion = galletas.has("TOKEN") || galletas.has("CSESSIONID");
      } catch {
        sesion = false;
      }
    }
    if (!sesion) return falla("El SII no dejó entrar con el certificado. Revisa que esté vigente y registrado en el SII, e inténtalo más tarde.");

    // 2. Indicar el RUT y elegir el tipo de documento (se recarga la página con el tipo, sin aceptar).
    const inicio = await pedir(`${base}/cvc_cgi/dte/of_solicita_folios_dcto`, cuerpoDe({ RUT_EMP: e.rut, DV_EMP: e.dv, ACEPTAR: "Continuar" }));
    let form = formulario(inicio.html, "COD_DOCTO");
    rastro("1", inicio, form);
    if (!form.action) return falla(`El SII no mostró el formulario de folios: ${textoDe(inicio.html) || "sin mensaje"}`);

    const elegido: Record<string, string> = { ...form.campos, RUT_EMP: e.rut, DV_EMP: e.dv, COD_DOCTO: String(e.tipo) };
    delete elegido.ACEPTAR;
    const recarga = await pedir(`${base}/cvc_cgi/dte/of_solicita_folios_dcto`, cuerpoDe(elegido));
    const recargado = formulario(recarga.html, "COD_DOCTO");
    if (recargado.action) form = recargado;
    rastro("2", recarga, recargado);

    // El SII rechaza con un mensaje en la misma página (por ejemplo, sin verificación de actividades).
    if (!/of_confirma_folio|of_genera_folio/i.test(form.action) && !/of_confirma_folio/i.test(recarga.html)) {
      const mensaje = textoDe(recarga.html);
      if (/no puede emitir|no cuenta con|no est[aá] autorizad|no tiene/i.test(mensaje)) return falla(`El SII no entregó folios: ${mensaje}`);
    }

    const maximo = Number(form.campos.MAX_AUTOR);
    const cantidad = Math.min(e.cantidad, MAXIMO_POR_PEDIDO, Number.isInteger(maximo) && maximo > 0 ? maximo : MAXIMO_POR_PEDIDO);
    if (cantidad < 1) return falla("El SII no autoriza folios de este tipo por ahora.");

    // 3. Desde aquí el SII otorga: cada paso se manda una sola vez.
    const solicitud: Record<string, string> = { ...form.campos, RUT_EMP: e.rut, DV_EMP: e.dv, COD_DOCTO: String(e.tipo), CANT_DOCTOS: String(cantidad), ACEPTAR: "Solicitar Numeración" };
    if (!("AFECTO_IVA" in solicitud) || !solicitud.AFECTO_IVA) solicitud.AFECTO_IVA = e.tipo === 41 ? "N" : "S";
    let r = await pedir(aqui(form.action), cuerpoDe(solicitud));
    let caf = cafDe(r.html);
    rastro("3", r, formulario(r.html));
    for (let paso = 0; !caf && paso < 3; paso++) {
      const siguiente = formulario(r.html);
      if (!siguiente.action) break;
      r = await pedir(aqui(siguiente.action), cuerpoDe(siguiente.campos));
      caf = cafDe(r.html);
      rastro(`4.${paso + 1}`, r, formulario(r.html));
    }
    if (!caf)
      return falla(
        `El SII no entregó el archivo de folios: ${textoDe(r.html) || "sin mensaje"}. Si los pidió, descárgalos en sii.cl (Solicitud de timbraje) y cárgalos aquí.`
      );

    const xml = `<?xml version="1.0"?>\n${caf}\n`;
    const datos = leerCaf(xml);
    if (!datos) return falla("El SII respondió algo que no es un archivo de folios. Revísalo en sii.cl.");
    return { ok: true, caf: datos, xml };
  } catch (error) {
    // Solo el mensaje: lo que se envió lleva datos del certificado.
    console.error("SII: falló el pedido de folios", e.ambiente, error instanceof Error ? error.message : "");
    return falla("Se cortó la conexión con el SII. Revisa en sii.cl si alcanzaron a entregarte folios antes de volver a pedir.");
  } finally {
    await pedir("https://zeusr.sii.cl/cgi_AUT2000/CAutLogout.cgi?https://www.sii.cl/").catch(() => {});
  }
}
