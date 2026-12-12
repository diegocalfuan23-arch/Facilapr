import { firmarDocumento, type Firmante } from "@/lib/sii/dte/firma";

/**
 * La conexión con la API de boletas del SII (www4c.sii.cl/bolcoreinternetui/api). Para identificarse se pide una
 * semilla, se firma con el certificado del comité y se cambia por un token que dura una hora. El token y el
 * certificado no se registran.
 */

export type Ambiente = "certificacion" | "produccion";

/** El ambiente guardado del comité; ante la duda, pruebas. */
export const ambienteDe = (guardado: string | null | undefined): Ambiente => (guardado === "produccion" ? "produccion" : "certificacion");

const SERVIDORES: Record<Ambiente, string> = {
  certificacion: "https://apicert.sii.cl/recursos/v1",
  produccion: "https://api.sii.cl/recursos/v1",
};
/** Los envíos van a otros servidores. */
const SERVIDORES_DE_ENVIO: Record<Ambiente, string> = {
  certificacion: "https://pangal.sii.cl/recursos/v1",
  produccion: "https://rahue.sii.cl/recursos/v1",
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

const partes = (rut: string) => rut.split("-") as [string, string];

/** Manda un sobre de boletas. El SII responde con el número de envío con que después se consulta. */
export async function enviarSobre(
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
    const r = await fetch(`${SERVIDORES_DE_ENVIO[ambiente]}/boleta.electronica.envio`, {
      method: "POST",
      headers: { ...CABECERAS, Accept: "application/json", Cookie: `TOKEN=${token}` },
      body: formulario,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    const cuerpo = await r.text();
    if (!r.ok) return { ok: false, error: `El SII no recibió el envío (${r.status}${cuerpo ? `: ${cuerpo.slice(0, 200)}` : ""}).` };
    // El número puede venir como número o como texto: se lee tal como viene escrito.
    const trackId = cuerpo.match(/"trackid"\s*:\s*"?(\d{1,15})/i)?.[1];
    return trackId ? { ok: true, trackId } : { ok: false, error: `El SII respondió sin número de envío: ${cuerpo.slice(0, 200)}` };
  } catch (e) {
    console.error("SII: falló un envío", ambiente, e instanceof Error ? e.message : "");
    return { ok: false, error: "No se pudo enviar al SII. Inténtalo más tarde." };
  }
}

/** Lo que contesta el SII cuando ya tiene el documento (con los mismos datos, con otros, o con una nota encima). */
const RECIBIDO = new Set(["DOK", "DNK", "TMD", "TMC", "MMD", "MMC", "AND", "ANC"]);

/** Pregunta por una boleta suelta: sirve para no mandarla de nuevo si un envío anterior llegó y se perdió la respuesta. */
export async function consultarBoleta(
  ambiente: Ambiente,
  token: string,
  b: { rutEmisor: string; tipo: number; folio: number; rutReceptor: string; monto: number; fecha: string }
): Promise<{ ok: true; codigo: string; recibida: boolean } | { ok: false; error: string }> {
  const [rut, dv] = partes(b.rutReceptor.replace(/\./g, ""));
  const consulta = new URLSearchParams({ rut_receptor: rut, dv_receptor: dv, monto: String(b.monto), fechaEmision: b.fecha.split("-").reverse().join("-") });
  try {
    const cuerpo = await consultar(`${SERVIDORES[ambiente]}/boleta.electronica/${b.rutEmisor}-${b.tipo}-${b.folio}/estado?${consulta}`, {
      headers: { Accept: "application/json", Cookie: `TOKEN=${token}` },
    });
    const codigo = (JSON.parse(cuerpo) as { codigo?: unknown }).codigo;
    return typeof codigo === "string" ? { ok: true, codigo, recibida: RECIBIDO.has(codigo) } : { ok: false, error: "El SII respondió algo que no se entiende." };
  } catch (e) {
    console.error("SII: falló la consulta de una boleta", ambiente, e instanceof Error ? e.message : "");
    return { ok: false, error: "No se pudo confirmar con el SII si ya la tenía. Inténtalo más tarde." };
  }
}

export type EstadoEnvio = {
  /** REC, EPR, RSC, RFR… */
  estado: string;
  estadistica?: { tipo: number; informados: number; aceptados: number; rechazados: number; reparos: number }[];
  detalle_rep_rech?: {
    tipo: number | null;
    folio: number | null;
    estado: string;
    descripcion?: string;
    error?: { descripcion?: string; detalle?: string }[];
  }[];
};

export async function consultarEnvio(
  ambiente: Ambiente,
  token: string,
  rutEmisor: string,
  trackId: string
): Promise<{ ok: true; respuesta: EstadoEnvio } | { ok: false; error: string }> {
  try {
    const cuerpo = await consultar(`${SERVIDORES[ambiente]}/boleta.electronica.envio/${rutEmisor}-${trackId}`, {
      headers: { Accept: "application/json", Cookie: `TOKEN=${token}` },
    });
    const respuesta = JSON.parse(cuerpo) as EstadoEnvio;
    return typeof respuesta?.estado === "string" ? { ok: true, respuesta } : { ok: false, error: "El SII respondió algo que no se entiende." };
  } catch (e) {
    console.error("SII: falló una consulta", ambiente, e instanceof Error ? e.message : "");
    return { ok: false, error: "No se pudo consultar al SII. Inténtalo más tarde." };
  }
}
