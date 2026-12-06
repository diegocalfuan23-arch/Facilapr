/**
 * Guardar el mapa del sector para verlo sin señal. Los cuadritos que pide el mapa los guarda el service worker
 * (public/sw.js) al pasar por la red; aquí solo se calculan cuáles hacen falta y se piden de antemano.
 *
 * Es a propósito poco: la zona que se ve en pantalla, unos pocos acercamientos y un tope. Los servidores gratuitos de
 * mapas (OpenStreetMap, Esri) no permiten descargas masivas.
 */

export type Limites = { norte: number; sur: number; este: number; oeste: number };
export type CapaMapa = "mapa" | "satelite";

/** Cuántos cuadritos se piden como máximo en cada «Guardar mapa». */
export const MAX_TESELAS_GUARDAR = 150;
/** El acercamiento más fuerte que se guarda: con más, la casa ya se ve de sobra y el número de cuadritos se dispara. */
export const ZOOM_MAXIMO = 18;

const SUBDOMINIOS = "abc";

/** La dirección del cuadrito, igual a la que arma el mapa (así el service worker lo reconoce). */
export function urlDeTesela(capa: CapaMapa, z: number, x: number, y: number) {
  if (capa === "satelite") return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  return `https://${SUBDOMINIOS[Math.abs(x + y) % SUBDOMINIOS.length]}.tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

const aX = (lng: number, z: number) => Math.floor(((lng + 180) / 360) * 2 ** z);
const aY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

/**
 * Los cuadritos que cubren esos límites (con un cuadrito de margen) desde el acercamiento actual hasta el máximo.
 * Si son más que `tope`, se quedan los de los acercamientos menores (primero la vista general, después el detalle).
 */
export function teselasDeLimites(l: Limites, zoomActual: number, tope = MAX_TESELAS_GUARDAR) {
  const lista: { z: number; x: number; y: number }[] = [];
  const desde = Math.max(1, Math.floor(zoomActual) - 1);
  for (let z = desde; z <= ZOOM_MAXIMO; z++) {
    const n = 2 ** z;
    const x0 = Math.max(0, aX(l.oeste, z) - 1);
    const x1 = Math.min(n - 1, aX(l.este, z) + 1);
    const y0 = Math.max(0, aY(l.norte, z) - 1);
    const y1 = Math.min(n - 1, aY(l.sur, z) + 1);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) lista.push({ z, x, y });
    if (lista.length >= tope) break;
  }
  return lista.slice(0, tope);
}

/** Pide los cuadritos de a pocos, para no saturar el teléfono ni el servidor. Devuelve cuántos llegaron. */
export async function guardarTeselas(capa: CapaMapa, teselas: { z: number; x: number; y: number }[], alAvanzar?: (hechas: number) => void) {
  let hechas = 0;
  let buenas = 0;
  const fila = [...teselas];
  const trabajador = async () => {
    for (let t = fila.shift(); t; t = fila.shift()) {
      try {
        const r = await fetch(urlDeTesela(capa, t.z, t.x, t.y), { mode: "cors", credentials: "omit" });
        if (r.ok) buenas++;
      } catch {
        // Sin señal o servidor ocupado: ese cuadrito no se guarda y se sigue.
      }
      alAvanzar?.(++hechas);
    }
  };
  await Promise.all(Array.from({ length: 4 }, trabajador));
  return buenas;
}
