"use server";

import { requireApr } from "@/lib/apr-session";
import { coordenadasDe, esEnlaceCorto, type Lugar } from "@/lib/lugares";

// Solo se siguen saltos hacia Google: el texto lo escribe una persona y el servidor no debe pedir cualquier dirección.
const PERMITIDOS = /^(maps\.app\.goo\.gl|goo\.gl|(www\.|maps\.)?google\.(com|cl))$/i;

/**
 * Busca un lugar por nombre en Google (Places API). Null si no hay clave o Google no respondió: ahí se usa el buscador
 * gratis. Las coordenadas sirven para llevar el mapa hasta allá; la ubicación que se guarda la toca la persona.
 */
export async function buscarEnGoogle(texto: string, centro?: { lat: number; lng: number }): Promise<Lugar[] | null> {
  await requireApr({ secretario: true });
  const clave = process.env.API_GOOGLE_MAPS;
  const consulta = String(texto ?? "").trim().slice(0, 100);
  if (!clave || !consulta) return null;
  try {
    const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "content-type": "application/json", "X-Goog-Api-Key": clave, "X-Goog-FieldMask": "places.displayName,places.formattedAddress,places.location" },
      body: JSON.stringify({
        textQuery: consulta,
        languageCode: "es",
        regionCode: "CL",
        pageSize: 5,
        ...(centro && Number.isFinite(centro.lat) && Number.isFinite(centro.lng)
          ? { locationBias: { circle: { center: { latitude: centro.lat, longitude: centro.lng }, radius: 50_000 } } }
          : {}),
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) {
      console.error("Lugares: Google respondió", r.status);
      return null;
    }
    const datos = (await r.json()) as { places?: { displayName?: { text?: string }; formattedAddress?: string; location?: { latitude: number; longitude: number } }[] };
    return (datos.places ?? []).flatMap((p) =>
      p.location ? [{ lat: p.location.latitude, lng: p.location.longitude, nombre: [p.displayName?.text, p.formattedAddress].filter(Boolean).join(", ") }] : []
    );
  } catch (error) {
    console.error("Lugares: no se pudo preguntar a Google:", error);
    return null;
  }
}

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
