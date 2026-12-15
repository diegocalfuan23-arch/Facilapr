import { firmarDocumento, type Firmante } from "@/lib/sii/dte/firma";
import type { Ambiente } from "@/lib/sii/conexion";

/**
 * La conexión con el canal «legacy» del SII para facturas y libros (maullin = pruebas, palena = producción): token por
 * SOAP, subida del sobre por formulario (`DTEUpload`) y consulta del estado (`QueryEstUp`). Es otro canal que el de
 * boletas. Los formatos del SOAP siguen los de ruraldte-engine (Comunidad Rural SpA, Apache-2.0), que los comprobó en
 * vivo contra el SII: github.com/happier-milo/ruraldte-engine, `engine/sii-legacy-upload.ts`.
 *
 * Ojo: la pasarela del SII lee el archivo por líneas (tope ~4.096 caracteres) y recibe el XML en ISO-8859-1.
 */

const SERVIDORES: Record<Ambiente, string> = { certificacion: "https://maullin.sii.cl", produccion: "https://palena.sii.cl" };
const CABECERAS = { "User-Agent": "Mozilla/4.0 (compatible; PROG 1.0; facilapr)" };
const ESPERA = 20_000;

const sinEscapes = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const escapar = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const etiqueta = (xml: string, nombre: string) => xml.match(new RegExp(`<(?:[\\w-]+:)?${nombre}>\\s*([^<]*?)\\s*</`))?.[1] ?? null;

/** El contenido (con sus escapes deshechos) de `<…Return>` en una respuesta SOAP. */
const retorno = (soap: string, nombre: string) => {
  const m = soap.match(new RegExp(`<[\\w:]*${nombre}[^>]*>([\\s\\S]*?)</[\\w:]*${nombre}>`));
  return m ? sinEscapes(m[1]) : "";
};

async function soap(url: string, cuerpo: string, extra: Record<string, string> = {}) {
  const r = await fetch(url, {
    method: "POST",
    headers: { ...CABECERAS, "Content-Type": "text/xml; charset=UTF-8", SOAPAction: "", ...extra },
    body: `<?xml version="1.0" encoding="UTF-8"?><SOAP-ENV:Envelope xmlns:SOAP-ENV="http://schemas.xmlsoap.org/soap/envelope/" xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><SOAP-ENV:Body>${cuerpo}</SOAP-ENV:Body></SOAP-ENV:Envelope>`,
    cache: "no-store",
    signal: AbortSignal.timeout(ESPERA),
  });
  return { estado: r.status, texto: await r.text() };
}

export async function pedirTokenDte(ambiente: Ambiente, firmante: Firmante): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const base = SERVIDORES[ambiente];
  try {
    const s = await soap(`${base}/DTEWS/CrSeed.jws`, `<m:getSeed xmlns:m="${base}/DTEWS/CrSeed.jws"/>`);
    const semilla = etiqueta(retorno(s.texto, "getSeedReturn"), "SEMILLA");
    if (!semilla || !/^\d+$/.test(semilla)) return { ok: false, error: "El SII no entregó la semilla. Inténtalo más tarde." };

    const peticion = `<?xml version="1.0" encoding="UTF-8"?>${firmarDocumento(`<getToken><item><Semilla>${semilla}</Semilla></item></getToken>`, firmante)}`;
    const t = await soap(
      `${base}/DTEWS/GetTokenFromSeed.jws`,
      `<m:getToken xmlns:m="${base}/DTEWS/GetTokenFromSeed.jws"><pszXml xsi:type="xsd:string">${escapar(peticion)}</pszXml></m:getToken>`
    );
    const respuesta = retorno(t.texto, "getTokenReturn");
    const token = etiqueta(respuesta, "TOKEN");
    if (token) return { ok: true, token };
    const glosa = etiqueta(respuesta, "GLOSA");
    return { ok: false, error: `El SII no dio acceso (código ${etiqueta(respuesta, "ESTADO") ?? "desconocido"}${glosa ? `: ${glosa.slice(0, 200)}` : ""}).` };
  } catch (e) {
    console.error("SII DTE: sin conexión", ambiente, e instanceof Error ? e.message : "");
    return { ok: false, error: "No se pudo conectar con el SII. Inténtalo más tarde." };
  }
}

const partes = (rut: string) => rut.split("-") as [string, string];

/** El motivo del rechazo, que el SII escribe después del STATUS (no antes). */
function motivoDe(cuerpo: string) {
  for (const tag of ["ERROR", "GLOSA", "DETAIL"]) {
    const textos = [...cuerpo.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "gi"))].map((m) => m[1].replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()).filter(Boolean);
    if (textos.length) return textos.join(" · ").slice(0, 400);
  }
  const resto = cuerpo.split(/<\/STATUS>/i)[1]?.replace(/<\/RECEPCIONDTE>[\s\S]*$/i, "").replace(/<TRACKID>[\s\S]*?<\/TRACKID>/gi, "");
  const texto = resto?.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return texto ? texto.slice(0, 400) : null;
}

/**
 * Sube un sobre. El SII responde con el número de envío (TRACKID): eso es «recibido», no «aceptado». Si el mismo
 * archivo ya se había enviado, responde STATUS 99 con el envío anterior, y se da por bueno ese.
 */
export async function enviarSobreDte(
  ambiente: Ambiente,
  token: string,
  sobre: { rutEnvia: string; rutEmisor: string; bytes: Buffer; nombre: string }
): Promise<{ ok: true; trackId: string; repetido: boolean } | { ok: false; error: string }> {
  const [rutSender, dvSender] = partes(sobre.rutEnvia);
  const [rutCompany, dvCompany] = partes(sobre.rutEmisor);
  const formulario = new FormData();
  for (const [campo, valor] of Object.entries({ rutSender, dvSender, rutCompany, dvCompany })) formulario.set(campo, valor);
  formulario.set("archivo", new Blob([new Uint8Array(sobre.bytes)], { type: "text/xml" }), sobre.nombre);
  try {
    const r = await fetch(`${SERVIDORES[ambiente]}/cgi_dte/UPL/DTEUpload`, {
      method: "POST",
      headers: { ...CABECERAS, Cookie: `TOKEN=${token}` },
      body: formulario,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    const cuerpo = await r.text();
    const repetido = cuerpo.match(/ya fue enviado[\s\S]*?Trackid\s+(\d+)/i)?.[1];
    const trackId = cuerpo.match(/<TRACKID>\s*(\d+)\s*<\/TRACKID>/i)?.[1] ?? repetido;
    if (trackId) return { ok: true, trackId, repetido: Boolean(repetido) };
    const estado = cuerpo.match(/<STATUS>\s*(\d+)\s*<\/STATUS>/i)?.[1];
    const motivo = motivoDe(cuerpo);
    return { ok: false, error: `El SII rechazó el envío (estado ${estado ?? r.status}${motivo ? `: ${motivo}` : ""}).` };
  } catch (e) {
    console.error("SII DTE: falló un envío", ambiente, e instanceof Error ? e.message : "");
    return { ok: false, error: "No se pudo enviar al SII. Inténtalo más tarde." };
  }
}

const ACEPTADOS = new Set(["EPR", "LSO"]);
const EN_PROCESO = new Set(["REC", "SOK", "PRD", "PEN", "-11"]);
const RECHAZADOS = new Set(["RFR", "RPR", "RCH", "RSC", "RCT", "RLV", "VOF", "RDC"]);

export type EstadoEnvioDte = {
  estado: string | null;
  glosa: string | null;
  resultado: "aceptado" | "rechazado" | "en-proceso" | "desconocido";
  /** Por tipo de documento: cuántos informó, aceptó, rechazó y reparó el SII. */
  detalle: { tipo: number; informados: number; aceptados: number; rechazados: number; reparos: number }[];
};

/**
 * El estado de un envío. EPR es el veredicto del SOBRE, no el de cada documento: si el desglose trae rechazados, el
 * resultado es «rechazado» aunque el sobre diga EPR.
 */
export async function consultarEnvioDte(
  ambiente: Ambiente,
  token: string,
  rutEmisor: string,
  trackId: string
): Promise<{ ok: true; respuesta: EstadoEnvioDte } | { ok: false; error: string }> {
  const [rut, dv] = partes(rutEmisor);
  try {
    const s = await soap(
      `${SERVIDORES[ambiente]}/DTEWS/QueryEstUp.jws`,
      `<getEstUp xmlns="http://DefaultNamespace"><RutCompania xsi:type="xsd:string">${rut}</RutCompania><DvCompania xsi:type="xsd:string">${dv}</DvCompania><TrackId xsi:type="xsd:string">${escapar(trackId)}</TrackId><Token xsi:type="xsd:string">${escapar(token)}</Token></getEstUp>`,
      { Cookie: `TOKEN=${token}` }
    );
    const dentro = retorno(s.texto, "getEstUpReturn");
    const estados = [...dentro.matchAll(/<ESTADO>\s*([A-Za-z0-9-]+)\s*<\/ESTADO>/g)].map((m) => m[1].toUpperCase());
    const conocido = (e: string) => ACEPTADOS.has(e) || RECHAZADOS.has(e) || EN_PROCESO.has(e);
    const estado = estados.find(conocido) ?? estados.find((e) => e !== "0") ?? estados[0] ?? null;
    if (!estado) return { ok: false, error: "El SII respondió algo que no se entiende." };
    const glosa = [...dentro.matchAll(/<GLOSA(?:_ESTADO)?>\s*([\s\S]*?)\s*<\/GLOSA(?:_ESTADO)?>/g)].map((m) => m[1].trim()).find((g) => g && !/consulta correcta/i.test(g)) ?? null;

    const anclas = [...dentro.matchAll(/<TIPO_DOCTO>\s*(\d+)\s*<\/TIPO_DOCTO>/g)];
    const detalle = anclas.map((a, i) => {
      const trozo = dentro.slice(a.index! + a[0].length, i + 1 < anclas.length ? anclas[i + 1].index! : dentro.length);
      const n = (t: string) => Number(trozo.match(new RegExp(`<${t}>\\s*(\\d+)\\s*</${t}>`))?.[1] ?? 0);
      return { tipo: Number(a[1]), informados: n("INFORMADOS"), aceptados: n("ACEPTADOS"), rechazados: n("RECHAZADOS"), reparos: n("REPAROS") };
    });

    const base = ACEPTADOS.has(estado) ? "aceptado" : RECHAZADOS.has(estado) ? "rechazado" : EN_PROCESO.has(estado) ? "en-proceso" : "desconocido";
    const resultado = base === "aceptado" && detalle.some((d) => d.rechazados > 0) ? "rechazado" : base;
    return { ok: true, respuesta: { estado, glosa, resultado, detalle } };
  } catch (e) {
    console.error("SII DTE: falló una consulta", ambiente, e instanceof Error ? e.message : "");
    return { ok: false, error: "No se pudo consultar al SII. Inténtalo más tarde." };
  }
}
