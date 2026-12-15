/**
 * El camino entre las casas de una ruta, calculado en el propio aparato. Los caminos del sector se bajan una vez de
 * OpenFreeMap (datos de OpenStreetMap, gratis y sin clave; solo se piden los cuadritos del sector, no las casas) y
 * quedan guardados para usarlos sin señal.
 */
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";

export type PuntoGeo = { lat: number; lng: number };

/** Se conserva al actualizar la app: está en la lista de cachés que respeta `public/sw.js`. */
const CACHE = "facilapr-caminos-v1";
const INDICE = "https://tiles.openfreemap.org/planet";
/** El nivel con todos los caminos: cada cuadrito mide unos 2 km de lado en el sur de Chile. */
const Z = 14;
const LADO = 2 ** Z;
/** Más cuadritos que esto es casi siempre una ubicación mal marcada. */
const MAX_CUADRITOS = 150;
/** Cuánto se amplía el rectángulo: el camino entre dos casas puede rodear por fuera de ellas (~2 km). */
const MARGEN = 0.02;
/** Huellas, senderos y vías de tren no sirven para llegar en vehículo. */
const CLASES = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service", "track"]);

/** Un tramo de camino. Los puntos van en unidades del cuadrito (4096 por lado) contadas desde el origen del mundo. */
type Via = { puntos: [x: number, y: number][]; sentido: number };

export type RedDeCaminos = {
  nodos: PuntoGeo[];
  /** Por cada nodo, a cuáles se llega desde él y a cuántos metros. */
  vecinos: [nodo: number, metros: number][][];
};

/** Metros entre dos puntos. A la escala de un comité basta la aproximación plana. */
const metros = (a: PuntoGeo, b: PuntoGeo) => Math.hypot((a.lat - b.lat) * 111_320, (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180));

const columna = (lng: number) => Math.floor(((lng + 180) / 360) * LADO);
const fila = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * LADO);
const EXTENSION = 4096;
const aGeo = (x: number, y: number): PuntoGeo => ({
  lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / (EXTENSION * LADO)))) * 180) / Math.PI,
  lng: (x / (EXTENSION * LADO)) * 360 - 180,
});

/** Las vías dibujadas en un cuadrito. */
function viasDe(datos: ArrayBuffer, x: number, y: number): Via[] {
  const capa = new VectorTile(new PbfReader(datos)).layers.transportation;
  const vias: Via[] = [];
  if (!capa) return vias;
  for (let i = 0; i < capa.length; i++) {
    const f = capa.feature(i);
    if (f.type !== 2 || !CLASES.has(String(f.properties.class))) continue;
    const escala = EXTENSION / f.extent;
    for (const linea of f.loadGeometry()) {
      vias.push({ puntos: linea.map((p) => [x * EXTENSION + Math.round(p.x * escala), y * EXTENSION + Math.round(p.y * escala)]), sentido: Number(f.properties.oneway) || 0 });
    }
  }
  return vias;
}

/** Las vías del sector: de lo guardado, y lo que falte se baja. */
async function viasDelSector(puntos: PuntoGeo[]): Promise<Via[]> {
  const lats = puntos.map((p) => p.lat);
  const lngs = puntos.map((p) => p.lng);
  const [x0, x1] = [columna(Math.min(...lngs) - MARGEN), columna(Math.max(...lngs) + MARGEN)];
  const [y0, y1] = [fila(Math.max(...lats) + MARGEN), fila(Math.min(...lats) - MARGEN)];
  if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_CUADRITOS) throw new Error("El sector es demasiado grande.");

  const cache = typeof caches === "undefined" ? null : await caches.open(CACHE).catch(() => null);
  // La dirección de los cuadritos cambia con cada actualización de los datos: se consulta solo si falta alguno.
  let plantilla: Promise<string> | null = null;
  const direccion = () =>
    (plantilla ??= fetch(INDICE, { signal: AbortSignal.timeout(20_000) }).then(async (r) => ((await r.json()) as { tiles: string[] }).tiles[0]));

  async function cuadrito(x: number, y: number) {
    const clave = `/caminos-sector/${Z}/${x}/${y}`;
    const guardado = await cache?.match(clave);
    if (guardado) return viasDe(await guardado.arrayBuffer(), x, y);
    const url = (await direccion()).replace("{z}", String(Z)).replace("{x}", String(x)).replace("{y}", String(y));
    const r = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`Caminos: ${r.status}`);
    const datos = await r.arrayBuffer();
    await cache?.put(clave, new Response(datos)).catch(() => {});
    return viasDe(datos, x, y);
  }

  const todos: Promise<Via[]>[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) todos.push(cuadrito(x, y));
  return (await Promise.all(todos)).flat();
}

export function armarRed(vias: Via[]): RedDeCaminos {
  const indice = new Map<string, number>();
  const nodos: PuntoGeo[] = [];
  const vecinos: RedDeCaminos["vecinos"] = [];
  const nodo = ([x, y]: [number, number]) => {
    const clave = `${x},${y}`;
    let i = indice.get(clave);
    if (i === undefined) {
      i = nodos.push(aGeo(x, y)) - 1;
      indice.set(clave, i);
      vecinos.push([]);
    }
    return i;
  };
  const unir = (a: number, b: number) => vecinos[a].push([b, metros(nodos[a], nodos[b])]);

  const tramos: [number, number, number][] = [];
  for (const v of vias) {
    for (let k = 1; k < v.puntos.length; k++) {
      const a = nodo(v.puntos[k - 1]);
      const b = nodo(v.puntos[k]);
      if (a === b) continue;
      if (v.sentido !== -1) unir(a, b);
      if (v.sentido !== 1) unir(b, a);
      tramos.push([a, b, v.sentido]);
    }
  }
  unirPuntas(nodos, vecinos, tramos);
  return { nodos, vecinos };
}

/**
 * En los cuadritos, un camino que termina sobre otro (un cruce en T o el borde de dos cuadritos) no siempre comparte el
 * punto. Cada punta suelta se une al tramo sobre el que está apoyada.
 */
function unirPuntas(nodos: PuntoGeo[], vecinos: RedDeCaminos["vecinos"], tramos: [number, number, number][]) {
  const CELDA = 0.001; // unos 100 m
  const celda = (lat: number, lng: number) => `${Math.floor(lat / CELDA)},${Math.floor(lng / CELDA)}`;
  const rejilla = new Map<string, number[]>();
  tramos.forEach(([a, b], t) => {
    const [p, q] = [nodos[a], nodos[b]];
    for (let i = Math.floor(Math.min(p.lat, q.lat) / CELDA); i <= Math.floor(Math.max(p.lat, q.lat) / CELDA); i++) {
      for (let j = Math.floor(Math.min(p.lng, q.lng) / CELDA); j <= Math.floor(Math.max(p.lng, q.lng) / CELDA); j++) {
        const clave = `${i},${j}`;
        const lista = rejilla.get(clave);
        if (lista) lista.push(t);
        else rejilla.set(clave, [t]);
      }
    }
  });
  const enlaces = new Map<number, Set<number>>();
  for (const [a, b] of tramos) {
    (enlaces.get(a) ?? enlaces.set(a, new Set()).get(a)!).add(b);
    (enlaces.get(b) ?? enlaces.set(b, new Set()).get(b)!).add(a);
  }
  const unir = (a: number, b: number) => vecinos[a].push([b, metros(nodos[a], nodos[b])]);
  for (const [punta, juntos] of enlaces) {
    if (juntos.size !== 1) continue;
    const p = nodos[punta];
    const k = Math.cos((p.lat * Math.PI) / 180);
    for (const t of rejilla.get(celda(p.lat, p.lng)) ?? []) {
      const [a, b, sentido] = tramos[t];
      if (a === punta || b === punta) continue;
      const [ax, ay] = [(nodos[a].lng - p.lng) * 111_320 * k, (nodos[a].lat - p.lat) * 111_320];
      const [dx, dy] = [(nodos[b].lng - nodos[a].lng) * 111_320 * k, (nodos[b].lat - nodos[a].lat) * 111_320];
      const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(ax + u * dx, ay + u * dy) > 4) continue;
      // Se respeta el sentido del tramo: por uno de una vía se entra desde `a` y se sale hacia `b`.
      if (sentido !== -1) {
        unir(a, punta);
        unir(punta, b);
      }
      if (sentido !== 1) {
        unir(b, punta);
        unir(punta, a);
      }
    }
  }
}

export async function redDeCaminos(puntos: PuntoGeo[]): Promise<RedDeCaminos> {
  const red = armarRed(await viasDelSector(puntos));
  if (red.nodos.length === 0) throw new Error("No hay caminos dibujados en el sector.");
  return red;
}

/** El punto de un camino más cercano a una casa. */
function engancharEn(red: RedDeCaminos, p: PuntoGeo) {
  let mejor = 0;
  let minimo = Infinity;
  red.nodos.forEach((n, i) => {
    const d = metros(n, p);
    if (d < minimo) {
      minimo = d;
      mejor = i;
    }
  });
  return mejor;
}

/** Dijkstra desde un nodo: la distancia a todos los demás y por dónde se llega. */
function desde(red: RedDeCaminos, origen: number) {
  const dist = new Float64Array(red.nodos.length).fill(Infinity);
  const antes = new Int32Array(red.nodos.length).fill(-1);
  dist[origen] = 0;
  const cola: [number, number][] = [[0, origen]];
  while (cola.length > 0) {
    const [d, actual] = cola[0];
    const ultimo = cola.pop()!;
    if (cola.length > 0) {
      let i = 0;
      for (;;) {
        let h = 2 * i + 1;
        if (h >= cola.length) break;
        if (h + 1 < cola.length && cola[h + 1][0] < cola[h][0]) h++;
        if (cola[h][0] >= ultimo[0]) break;
        cola[i] = cola[h];
        i = h;
      }
      cola[i] = ultimo;
    }
    if (d > dist[actual]) continue;
    for (const [vecino, m] of red.vecinos[actual]) {
      const nueva = d + m;
      if (nueva >= dist[vecino]) continue;
      dist[vecino] = nueva;
      antes[vecino] = actual;
      let i = cola.push([nueva, vecino]) - 1;
      while (i > 0) {
        const padre = (i - 1) >> 1;
        if (cola[padre][0] <= nueva) break;
        cola[i] = cola[padre];
        i = padre;
      }
      cola[i] = [nueva, vecino];
    }
  }
  return { dist, antes };
}

/**
 * La línea que pasa por las casas en el orden dado, siguiendo los caminos. Del camino a cada casa va en línea recta.
 * Un tramo sin camino que lo una también queda recto, y se cuenta en `sinCamino`.
 */
export function trazarRecorrido(red: RedDeCaminos, paradas: PuntoGeo[]) {
  const enganches = paradas.map((p) => engancharEn(red, p));
  const linea: [number, number][] = [];
  const par = (p: PuntoGeo): [number, number] => [p.lat, p.lng];
  const tramos: number[] = [];
  let sinCamino = 0;
  for (let k = 1; k < paradas.length; k++) {
    const [a, b] = [enganches[k - 1], enganches[k]];
    const { dist, antes } = desde(red, a);
    linea.push(par(paradas[k - 1]));
    if (Number.isFinite(dist[b])) {
      const tramo: [number, number][] = [];
      for (let n = b; n !== -1; n = antes[n]) tramo.push(par(red.nodos[n]));
      linea.push(...tramo.reverse());
      tramos.push(dist[b] + metros(paradas[k - 1], red.nodos[a]) + metros(paradas[k], red.nodos[b]));
    } else {
      sinCamino++;
      tramos.push(metros(paradas[k - 1], paradas[k]));
    }
    linea.push(par(paradas[k]));
  }
  return { linea, metros: tramos.reduce((s, m) => s + m, 0), tramos, sinCamino };
}

/**
 * El orden de visita que acorta el recorrido por los caminos: parte de la primera casa, va siempre a la más cercana y
 * después da vuelta tramos mientras eso lo acorte. Es una buena aproximación, no el óptimo exacto. Devuelve índices.
 */
export function ordenPorCaminos(red: RedDeCaminos, paradas: PuntoGeo[]): number[] {
  const enganches = paradas.map((p) => engancharEn(red, p));
  const tabla = paradas.map((p, i) => {
    const { dist } = desde(red, enganches[i]);
    // Sin camino que las una, se penaliza la línea recta para preferir las que sí lo tienen.
    return paradas.map((q, j) => (Number.isFinite(dist[enganches[j]]) ? dist[enganches[j]] : metros(p, q) * 3));
  });
  const faltan = new Set(paradas.map((_, i) => i).slice(1));
  const orden = [0];
  while (faltan.size > 0) {
    const ultimo = orden[orden.length - 1];
    let mejor = -1;
    for (const i of faltan) if (mejor < 0 || tabla[ultimo][i] < tabla[ultimo][mejor]) mejor = i;
    faltan.delete(mejor);
    orden.push(mejor);
  }
  const total = (o: number[]) => o.reduce((s, x, i) => (i ? s + tabla[o[i - 1]][x] : 0), 0);
  let mejorTotal = total(orden);
  for (let vuelta = 0, cambio = true; cambio && vuelta < 5; vuelta++) {
    cambio = false;
    for (let i = 1; i < orden.length - 1; i++) {
      for (let j = i + 1; j < orden.length; j++) {
        const prueba = [...orden.slice(0, i), ...orden.slice(i, j + 1).reverse(), ...orden.slice(j + 1)];
        const t = total(prueba);
        if (t < mejorTotal - 1) {
          orden.splice(0, orden.length, ...prueba);
          mejorTotal = t;
          cambio = true;
        }
      }
    }
    // Con rutas muy largas cada vuelta cuesta demasiado: basta con el vecino más cercano.
    if (orden.length > 150) break;
  }
  return orden;
}

/**
 * Mejora el orden actual dejando una parada (`fijo`) exactamente donde está, y la primera también: lo que queda antes y
 * lo que queda después se reacomodan por separado para acortar el recorrido por los caminos. Devuelve índices.
 */
export function ordenConFijo(red: RedDeCaminos, paradas: PuntoGeo[], fijo: number): number[] {
  const enganches = paradas.map((p) => engancharEn(red, p));
  const tabla = paradas.map((p, i) => {
    const { dist } = desde(red, enganches[i]);
    return paradas.map((q, j) => (Number.isFinite(dist[enganches[j]]) ? dist[enganches[j]] : metros(p, q) * 3));
  });
  const orden = paradas.map((_, i) => i);
  const largo = (a: number, b: number) => orden.slice(a, b + 1).reduce((s, x, k) => (k ? s + tabla[orden[a + k - 1]][x] : 0), 0);
  /** Da vuelta tramos entre `ini` y `fin` mientras eso acorte el recorrido; `finFijo` deja la última de ese tramo donde está. */
  const mejorar = (ini: number, fin: number, finFijo: boolean) => {
    const tope = finFijo ? fin - 1 : fin;
    for (let vuelta = 0, cambio = true; cambio && vuelta < 8; vuelta++) {
      cambio = false;
      for (let i = ini + 1; i <= tope; i++) {
        for (let j = i + 1; j <= tope; j++) {
          const antes = largo(ini, fin);
          const tramo = orden.slice(i, j + 1).reverse();
          orden.splice(i, tramo.length, ...tramo);
          if (largo(ini, fin) < antes - 1) cambio = true;
          else orden.splice(i, tramo.length, ...tramo.reverse());
        }
      }
      if (paradas.length > 150) break;
    }
  };
  mejorar(0, fijo, true);
  // Lo que sigue parte del vecino más cercano y después se pule.
  const faltan = new Set(orden.slice(fijo + 1));
  let ultimo = orden[fijo];
  let pos = fijo + 1;
  while (faltan.size > 0) {
    let mejor = -1;
    for (const i of faltan) if (mejor < 0 || tabla[ultimo][i] < tabla[ultimo][mejor]) mejor = i;
    faltan.delete(mejor);
    orden[pos++] = mejor;
    ultimo = mejor;
  }
  mejorar(fijo, orden.length - 1, false);
  return orden;
}
