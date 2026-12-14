/*
 * Service worker del técnico de terreno. Hace dos cosas: que la pantalla de
 * cargar lecturas abra aunque no haya señal, para que la cola local del
 * formulario pueda seguir recibiendo lecturas (ver lecturas-offline.ts), y que
 * los cuadritos del mapa que ya se vieron (o se guardaron con «Guardar mapa»)
 * se vean sin señal (ver mapa-offline.ts).
 *
 * Es mínimo a propósito. No cachea datos de la API ni ninguna otra página:
 * un caché de páginas autenticadas es fácil de dejar desactualizado y
 * delicado en un teléfono compartido.
 *   - /panel/lecturas: red primero; si falla, la última copia buena.
 *   - /_next/static/*: archivos con hash en el nombre, no cambian; caché primero.
 * El caché se borra al cerrar sesión (sign-out-button.tsx).
 */
const CACHE = "facilapr-terreno-v1";
// Los cuadritos del mapa que ya se vieron (o se guardaron con «Guardar mapa»): son públicos y no cambian a menudo, así
// que sobreviven al cierre de sesión. Se limitan para no llenar el teléfono.
const CACHE_MAPA = "facilapr-mapa-v1";
// Los caminos del sector de cada ruta (ver lib/caminos.ts).
const CACHE_CAMINOS = "facilapr-caminos-v1";
const MAX_TESELAS = 1500;
const SERVIDORES_MAPA = ["tile.openstreetmap.org", "server.arcgisonline.com"];

/** Leaflet reparte OpenStreetMap entre a, b y c: para el caché son la misma imagen. */
const claveTesela = (url) => url.replace(/^https:\/\/[abc]\.tile\.openstreetmap\.org/, "https://tile.openstreetmap.org");
// Las dos pantallas de cargar lecturas: la del operador y el "Modo terreno" de
// la directiva. La tabla de la directiva (/panel/lecturas) tambien se guarda
// por ser la misma ruta, pero siempre se pide primero a la red.
const PAGINAS = new Set(["/panel/lecturas", "/panel/lecturas/terreno"]);

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((claves) =>
        Promise.all(claves.filter((c) => c !== CACHE && c !== CACHE_MAPA && c !== CACHE_CAMINOS).map((c) => caches.delete(c)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // Cuadritos del mapa: del caché si ya están; si no, de la red y se guardan.
  if (SERVIDORES_MAPA.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`))) {
    const clave = claveTesela(req.url);
    event.respondWith(
      caches.open(CACHE_MAPA).then(async (cache) => {
        const hit = await cache.match(clave);
        if (hit) return hit;
        // Con CORS la respuesta se puede guardar sin que el navegador le reserve varios MB de cuota (las opacas lo hacen).
        // Si el servidor no lo permite, se pide como la pidió el mapa y no se guarda.
        try {
          const res = await fetch(new Request(req.url, { mode: "cors", credentials: "omit" }));
          if (res.ok) {
            await cache.put(clave, res.clone());
            // Pasada la cuota, se borran los más antiguos.
            const claves = await cache.keys();
            if (claves.length > MAX_TESELAS) await Promise.all(claves.slice(0, claves.length - MAX_TESELAS).map((k) => cache.delete(k)));
          }
          return res;
        } catch {
          return fetch(req).catch(() => Response.error());
        }
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate" && PAGINAS.has(url.pathname)) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          // Una redirección (p. ej. a /login sin sesión) no se guarda: dejaría
          // la pantalla de login como si fuera la de lecturas.
          if (res.ok && !res.redirected) {
            const copia = res.clone();
            caches.open(CACHE).then((c) => c.put(url.pathname, copia));
          }
          return res;
        })
        .catch(() => caches.match(url.pathname).then((hit) => hit || Response.error()))
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copia = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copia));
            }
            return res;
          })
      )
    );
  }
});
