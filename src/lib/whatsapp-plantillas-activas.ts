import { plantillasEnMeta } from "@/lib/whatsapp-plantillas";
import { PLANTILLA_BOLETA_VENCIDA, type PlantillaAvisoCorte, type PlantillaBoleta } from "@/lib/whatsapp";

/**
 * Qué plantillas de la boleta usar, según lo que Meta tiene aprobado en el número de Facilapr. Así una plantilla nueva
 * se empieza a usar sola cuando Meta la aprueba, sin tocar variables en Vercel. Solo en el servidor.
 *
 * La lista se pide a Meta como mucho cada 5 minutos. Si Meta no responde se sigue con la última que se conoció, y si
 * nunca se conoció se usa lo de siempre (`boleta_disponible`, sin el recordatorio de vencida).
 *
 * Solo cuentan las de utilidad: si Meta pasa una a marketing, cuesta más y puede no llegar, así que se deja de usar.
 */
const VIGENCIA_MS = 5 * 60_000;
let memoria: { en: number; aprobadas: Set<string> } | null = null;

async function aprobadas(): Promise<Set<string> | null> {
  if (memoria && Date.now() - memoria.en < VIGENCIA_MS) return memoria.aprobadas;
  const idioma = process.env.WHATSAPP_IDIOMA?.trim() || "es_CL";
  const r = await plantillasEnMeta().catch(() => null);
  if (r?.ok) {
    memoria = { en: Date.now(), aprobadas: new Set(r.datos.filter((p) => p.estado === "APPROVED" && p.idioma === idioma && p.categoria === "UTILITY").map((p) => p.nombre)) };
  } else if (memoria) {
    // Meta no respondió: se conserva lo último que se supo y se reintenta en un rato.
    memoria = { ...memoria, en: Date.now() - VIGENCIA_MS + 60_000 };
  }
  return memoria?.aprobadas ?? null;
}

/** La plantilla de la boleta nueva: la versión 2 (con consumo y cómo pagar) apenas Meta la aprueba. */
export async function plantillaBoletaActiva(): Promise<PlantillaBoleta> {
  return (await aprobadas())?.has("boleta_disponible_v2") ? "boleta_disponible_v2" : "boleta_disponible";
}

/** ¿Está aprobado el recordatorio de boleta vencida? */
export async function boletaVencidaActiva(): Promise<boolean> {
  return (await aprobadas())?.has(PLANTILLA_BOLETA_VENCIDA) ?? false;
}

/** La plantilla del aviso de corte: la v3 (sin pedir respuesta) apenas Meta la aprueba como utilidad. */
export async function plantillaAvisoCorteActiva(): Promise<PlantillaAvisoCorte> {
  return (await aprobadas())?.has("aviso_corte_v3") ? "aviso_corte_v3" : "aviso_corte_v2";
}
