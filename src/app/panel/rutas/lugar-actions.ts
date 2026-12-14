"use server";

import { requireApr } from "@/lib/apr-session";
import { coordenadasDe, esEnlaceCorto } from "@/lib/lugares";

// Solo se siguen saltos hacia Google: el texto lo escribe una persona y el servidor no debe pedir cualquier dirección.
const PERMITIDOS = /^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.(com|cl))$/i;

/** Sigue un enlace corto de Google Maps (el que llega por WhatsApp) hasta dar con las coordenadas. */
export async function resolverEnlaceMapa(enlace: string): Promise<{ lat: number; lng: number } | null> {
  await requireApr({ secretario: true });
  if (!esEnlaceCorto(enlace)) return null;
  let url = enlace.trim();
  try {
    for (let salto = 0; salto < 4; salto++) {
      const u = new URL(url);
      if (u.protocol !== "https:" || !PERMITIDOS.test(u.hostname)) return null;
      const r = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(6000) });
      const siguiente = r.headers.get("location");
      if (!siguiente) return null;
      url = new URL(siguiente, u).toString();
      const punto = coordenadasDe(url);
      if (punto) return punto;
    }
  } catch {
    return null;
  }
  return null;
}
