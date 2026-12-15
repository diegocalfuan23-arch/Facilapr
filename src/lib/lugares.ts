export type Lugar = { lat: number; lng: number; nombre: string };

/** Los enlaces cortos de Google Maps no traen las coordenadas: hay que seguirlos desde el servidor. */
export const esEnlaceCorto = (t: string) => /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(t.trim());

const NUM = String.raw`(-?\d{1,3}\.\d+)`;

/**
 * Coordenadas escritas («-38.77, -72.59») o metidas en un enlace de mapas. El orden importa: en un enlace de Google,
 * `!3d…!4d…` es el lugar marcado y `@…` solo el centro de la pantalla.
 */
export function coordenadasDe(texto: string): { lat: number; lng: number } | null {
  let t = texto.trim();
  try {
    t = decodeURIComponent(t);
  } catch {
    // Un % suelto: se lee tal cual.
  }
  const patrones = [
    new RegExp(`!3d${NUM}!4d${NUM}`),
    new RegExp(`[?&](?:q|query|ll|destination)=(?:loc:)?${NUM},\\s*\\+?${NUM}`),
    new RegExp(`/(?:search|place|dir)/${NUM},\\s*\\+?${NUM}`),
    new RegExp(`[?&]mlat=${NUM}&mlon=${NUM}`),
    new RegExp(`@${NUM},${NUM}`),
    new RegExp(`^(?:geo:)?${NUM}\\s*[,; ]\\s*${NUM}`),
  ];
  for (const p of patrones) {
    const m = t.match(p);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

/* ─────────── Búsqueda por nombre ─────────── */

type Punto = { lat: number; lng: number };

/** Palabras que dicen qué es el lugar pero no cómo se llama: se sacan si con ellas no aparece nada. */
const GENERICAS = new Set(["cementerio", "iglesia", "capilla", "escuela", "colegio", "liceo", "posta", "sede", "cancha", "sector", "comunidad", "camino", "fundo", "parcela", "de", "del", "la", "el", "los", "las"]);

/** Photon (OpenStreetMap) aguanta errores de escritura y palabras de más; Nominatim no, pero conoce direcciones. */
async function enPhoton(texto: string, centro?: Punto): Promise<Lugar[]> {
  const q = new URLSearchParams({ q: texto, limit: "6", bbox: "-76,-56,-66,-17" });
  if (centro) {
    q.set("lat", String(centro.lat));
    q.set("lon", String(centro.lng));
  }
  const r = await fetch(`https://photon.komoot.io/api/?${q}`);
  if (!r.ok) throw new Error(String(r.status));
  const datos = (await r.json()) as {
    features: { geometry: { coordinates: [number, number] }; properties: { countrycode?: string; name?: string; street?: string; city?: string; county?: string } }[];
  };
  return datos.features
    .filter((f) => f.properties.countrycode === "CL")
    .map(({ geometry, properties: p }) => ({
      lat: geometry.coordinates[1],
      lng: geometry.coordinates[0],
      nombre: [...new Set([p.name, p.street, p.city, p.county].filter(Boolean))].join(", "),
    }));
}

async function enNominatim(texto: string, centro?: Punto): Promise<Lugar[]> {
  const q = new URLSearchParams({ format: "jsonv2", q: texto, countrycodes: "cl", limit: "5", "accept-language": "es" });
  if (centro) q.set("viewbox", [centro.lng - 0.5, centro.lat + 0.5, centro.lng + 0.5, centro.lat - 0.5].join(","));
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${q}`);
  if (!r.ok) throw new Error(String(r.status));
  const datos = (await r.json()) as { lat: string; lon: string; display_name: string }[];
  return datos.map((d) => ({ lat: Number(d.lat), lng: Number(d.lon), nombre: d.display_name }));
}

async function enAmbos(texto: string, centro?: Punto): Promise<Lugar[]> {
  const respuestas = await Promise.allSettled([enNominatim(texto, centro), enPhoton(texto, centro)]);
  if (respuestas.every((r) => r.status === "rejected")) throw new Error("sin conexión");
  const vistos = new Set<string>();
  return respuestas
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .filter((l) => {
      // Los dos suelen traer el mismo lugar: se deja uno cada ~100 m.
      const k = `${l.lat.toFixed(3)},${l.lng.toFixed(3)}`;
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    })
    .slice(0, 6);
}

/** Lugares con ese nombre; si no hay, los parecidos o los del sector que se nombra (`parecidos`). Lanza si no hay conexión. */
export async function buscarLugares(texto: string, centro?: Punto): Promise<{ lugares: Lugar[]; parecidos: boolean }> {
  const lugares = await enAmbos(texto, centro);
  if (lugares.length > 0) return { lugares, parecidos: false };

  // Se va soltando lo que sobra: primero las palabras genéricas y al final queda solo la última, que suele ser el sector.
  const palabras = texto.split(/\s+/);
  const propias = palabras.filter((p) => !GENERICAS.has(p.toLowerCase()));
  const sector = propias[propias.length - 1];
  if (!sector) return { lugares, parecidos: false };
  const intentos = [propias.join(" "), palabras.length > 2 ? `${palabras[0]} ${sector}` : "", sector];
  for (const intento of new Set(intentos)) {
    if (!intento || intento === texto) continue;
    const cerca = await enPhoton(intento, centro).catch(() => []);
    if (cerca.length > 0) return { lugares: cerca, parecidos: true };
  }
  return { lugares, parecidos: false };
}
