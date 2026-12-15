import { firmarDocumento, type Firmante } from "@/lib/sii/dte/firma";
import type { Ambiente } from "@/lib/sii/conexion";

/**
 * La conexión con los servicios de factura electrónica del SII (maullin = pruebas, palena = producción). Es otro canal
 * que el de boletas: la semilla y el token se piden por SOAP, el sobre se sube por formulario y el estado se consulta
 * por SOAP. La semilla de pruebas está comprobada en vivo; el resto, sin probar hasta tener el set de pruebas.
 */

const SERVIDORES: Record<Ambiente, string> = { certificacion: "https://maullin.sii.cl", produccion: "https://palena.sii.cl" };
const CABECERAS = { "User-Agent": "Mozilla/4.0 ( compatible; PROG 1.0; Windows NT)" };
const ESPERA = 20_000;

const sinEscapes = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const etiqueta = (xml: string, nombre: string) => xml.match(new RegExp(`<(?:[\\w-]+:)?${nombre}>\\s*([^<]*?)\\s*</`))?.[1] ?? null;

async function soap(url: string, cuerpo: string) {
  const r = await fetch(url, {
    method: "POST",
    headers: { ...CABECERAS, "Content-Type": "text/xml; charset=utf-8", SOAPAction: '""' },
    body: `<?xml version="1.0" encoding="UTF-8"?><soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body>${cuerpo}</soapenv:Body></soapenv:Envelope>`,
    cache: "no-store",
    signal: AbortSignal.timeout(ESPERA),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return sinEscapes(await r.text());
}

export async function pedirTokenDte(ambiente: Ambiente, firmante: Firmante): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const base = SERVIDORES[ambiente];
  try {
    const semilla = etiqueta(await soap(`${base}/DTEWS/CrSeed.jws`, "<getSeed/>"), "SEMILLA");
    if (!semilla || !/^\d+$/.test(semilla)) return { ok: false, error: "El SII no entregó la semilla. Inténtalo más tarde." };
    const peticion = firmarDocumento(`<getToken><item><Semilla>${semilla}</Semilla></item></getToken>`, firmante);
    const respuesta = await soap(`${base}/DTEWS/GetTokenFromSeed.jws`, `<getToken><pszXml><![CDATA[<?xml version="1.0" encoding="UTF-8"?>\n${peticion}]]></pszXml></getToken>`);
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

/** Sube un sobre EnvioDTE. El SII responde con el número de envío (TRACKID). Se manda UNA vez: no reintentar a ciegas. */
export async function enviarSobreDte(
  ambiente: Ambiente,
  token: string,
  sobre: { rutEnvia: string; rutEmisor: string; bytes: Buffer; nombre: string }
): Promise<{ ok: true; trackId: string } | { ok: false; error: string }> {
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
    if (!r.ok) return { ok: false, error: `El SII no recibió el envío (${r.status}).` };
    const trackId = cuerpo.match(/<TRACKID>\s*(\d{1,15})\s*<\/TRACKID>/i)?.[1];
    if (trackId) return { ok: true, trackId };
    const estado = etiqueta(cuerpo, "STATUS");
    const glosa = etiqueta(cuerpo, "GLOSA");
    return { ok: false, error: `El SII rechazó el envío (estado ${estado ?? "?"}${glosa ? `: ${glosa.slice(0, 200)}` : ""}).` };
  } catch (e) {
    console.error("SII DTE: falló un envío", ambiente, e instanceof Error ? e.message : "");
    return { ok: false, error: "No se pudo enviar al SII. Inténtalo más tarde." };
  }
}

export type EstadoEnvioDte = { estado: string; glosa: string | null; informados: number | null; aceptados: number | null; rechazados: number | null; reparos: number | null };

/** El estado de un envío: EPR procesado, RPR con rechazos, RSC/RFR/RCT rechazado, REC/SOK/CRT todavía en revisión. */
export async function consultarEnvioDte(
  ambiente: Ambiente,
  token: string,
  rutEmisor: string,
  trackId: string
): Promise<{ ok: true; respuesta: EstadoEnvioDte } | { ok: false; error: string }> {
  const [rut, dv] = partes(rutEmisor);
  try {
    const cuerpo = await soap(
      `${SERVIDORES[ambiente]}/DTEWS/QueryEstUp.jws`,
      `<getEstUp><Rut>${rut}</Rut><Dv>${dv}</Dv><TrackId>${trackId}</TrackId><Token>${token}</Token></getEstUp>`
    );
    const estado = etiqueta(cuerpo, "ESTADO");
    if (!estado) return { ok: false, error: "El SII respondió algo que no se entiende." };
    const n = (t: string) => {
      const v = etiqueta(cuerpo, t);
      return v && /^\d+$/.test(v) ? Number(v) : null;
    };
    return {
      ok: true,
      respuesta: { estado, glosa: etiqueta(cuerpo, "GLOSA"), informados: n("INFORMADOS"), aceptados: n("ACEPTADOS"), rechazados: n("RECHAZADOS"), reparos: n("REPAROS") },
    };
  } catch (e) {
    console.error("SII DTE: falló una consulta", ambiente, e instanceof Error ? e.message : "");
    return { ok: false, error: "No se pudo consultar al SII. Inténtalo más tarde." };
  }
}
