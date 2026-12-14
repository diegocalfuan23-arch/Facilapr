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
