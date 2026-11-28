import { firmarDocumento, type Firmante } from "@/lib/sii/dte/firma";

/**
 * La conexión con la API de boletas del SII (www4c.sii.cl/bolcoreinternetui/api). Para identificarse se pide una
 * semilla, se firma con el certificado del comité y se cambia por un token que dura una hora. El token y el
 * certificado no se registran.
 */

export type Ambiente = "certificacion" | "produccion";

const SERVIDORES: Record<Ambiente, string> = {
  certificacion: "https://apicert.sii.cl/recursos/v1",
  produccion: "https://api.sii.cl/recursos/v1",
};

/** La identificación de programa que el SII pide en sus ejemplos. */
const CABECERAS = { "User-Agent": "Mozilla/4.0 ( compatible; PROG 1.0; Windows NT)", Accept: "application/xml" };
const ESPERA = 20_000;

const etiqueta = (xml: string, nombre: string) => xml.match(new RegExp(`<(?:[\\w-]+:)?${nombre}>\\s*([^<]*?)\\s*</`))?.[1] ?? null;

/** Por qué el SII no dio el token, según sus códigos. */
function motivo(estado: string | null, glosa: string | null) {
  const codigo = Number(estado);
  if (codigo === -7) return "El SII no reconoce a la persona del certificado: debe estar registrada para entrar con certificado digital.";
  if (codigo === 5 || codigo === 21) return "El SII rechazó la firma.";
  return `El SII no dio acceso (código ${estado ?? "desconocido"}${glosa ? `: ${glosa.slice(0, 200)}` : ""}).`;
}

async function consultar(url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, headers: { ...CABECERAS, ...init.headers }, cache: "no-store", signal: AbortSignal.timeout(ESPERA) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

/** El documento que se manda a cambio del token: dos líneas, y la firma sin saltos antes ni después. */
export function peticionDeToken(semilla: string, firmante: Firmante) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n${firmarDocumento(`<getToken><item><Semilla>${semilla}</Semilla></item></getToken>`, firmante)}`;
}

export async function pedirToken(ambiente: Ambiente, firmante: Firmante): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const base = SERVIDORES[ambiente];
  try {
    const semilla = etiqueta(await consultar(`${base}/boleta.electronica.semilla`), "SEMILLA");
    if (!semilla || !/^\d+$/.test(semilla)) return { ok: false, error: "El SII no entregó la semilla. Inténtalo más tarde." };

    const respuesta = await consultar(`${base}/boleta.electronica.token`, {
      method: "POST",
      headers: { "Content-Type": "application/xml" },
      body: peticionDeToken(semilla, firmante),
    });
    const token = etiqueta(respuesta, "TOKEN");
    return token ? { ok: true, token } : { ok: false, error: motivo(etiqueta(respuesta, "ESTADO"), etiqueta(respuesta, "GLOSA")) };
  } catch (e) {
    console.error("SII: sin conexión", ambiente, e instanceof Error ? e.message : "");
    return { ok: false, error: "No se pudo conectar con el SII. Inténtalo más tarde." };
  }
}
