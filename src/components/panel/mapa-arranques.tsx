"use client";

/**
 * Mapas de arranques con Leaflet + OpenStreetMap (gratis, sin clave). Se cargan solo en el navegador
 * (`next/dynamic` con ssr: false) porque Leaflet necesita `window`.
 */
import { useEffect, useRef, useState } from "react";
import { Circle, CircleMarker, MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Download, Layers, LocateFixed } from "lucide-react";
import type { Punto } from "@/lib/arranques-comun";
import { guardarTeselas, teselasDeLimites } from "@/lib/mapa-offline";
import { redDeCaminos, trazarRecorrido } from "@/lib/caminos";

export type ArranqueMapa = { id: string; nombre: string; lat: number | null; lng: number | null; titular: string | null };

/** Centro por defecto del mapa cuando todavía no hay ningún arranque ubicado (La Araucanía). */
const CENTRO_POR_DEFECTO: Punto = { lat: -38.7714, lng: -72.5937 };

const CAPAS = {
  mapa: {
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attr: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
  satelite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attr: "Imágenes &copy; Esri",
  },
} as const;

const pin = (activo = true) =>
  L.divIcon({
    className: "",
    iconSize: [30, 38],
    iconAnchor: [15, 36],
    html: `<svg width="30" height="38" viewBox="0 0 30 38" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 4px rgba(21,19,43,.25))"><path d="M15 37s12-12.2 12-21.5C27 8.6 21.6 3 15 3S3 8.6 3 15.5C3 24.8 15 37 15 37z" fill="${activo ? "#3A0CE3" : "#8F78F2"}" stroke="#fff" stroke-width="2.5"/><circle cx="15" cy="15.5" r="4.5" fill="#fff"/></svg>`,
  });

/** El nombre va en un nodo de texto (no en HTML) para que un nombre con símbolos no rompa ni inyecte nada. */
const etiqueta = (nombre: string, titular: string | null, activo: boolean) => {
  const raiz = document.createElement("div");
  raiz.style.cssText = "transform:translate(-50%,-100%);display:flex;flex-direction:column;align-items:center";
  const chip = document.createElement("div");
  chip.style.cssText = `white-space:nowrap;padding:5px 9px;border-radius:9px;font:600 12px/1.2 system-ui;background:${activo ? "#3A0CE3" : "#fff"};color:${activo ? "#fff" : "#15132B"};box-shadow:0 4px 12px rgba(21,19,43,.18)`;
  chip.append(document.createTextNode(`${nombre} `));
  const cuenta = document.createElement("span");
  cuenta.style.cssText = "opacity:.7;font-weight:500";
  cuenta.textContent = titular ? `· ${titular}` : "· sin titular";
  chip.append(cuenta);
  const palo = document.createElement("div");
  palo.style.cssText = `width:2px;height:8px;background:${activo ? "#3A0CE3" : "#fff"}`;
  const punto = document.createElement("div");
  punto.style.cssText = `width:10px;height:10px;border-radius:99px;background:${activo ? "#3A0CE3" : "#6B46F5"};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.25)`;
  raiz.append(chip, palo, punto);
  return L.divIcon({ className: "", iconSize: [0, 0], iconAnchor: [0, 0], html: raiz });
};

function SinPrefijo() {
  const map = useMap();
  useEffect(() => {
    map.attributionControl?.setPrefix(false);
  }, [map]);
  return null;
}

function AlTocar({ onTocar }: { onTocar: (p: Punto) => void }) {
  useMapEvents({ click: (e) => onTocar({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** Acerca el mapa a los puntos. Solo se mueve cuando cambian de verdad, no en cada pintado. */
function Encuadrar({ clave }: { clave: string }) {
  const map = useMap();
  useEffect(() => {
    const puntos = clave ? clave.split("|").map((t) => t.split(",").map(Number) as [number, number]) : [];
    if (puntos.length === 1) map.setView(puntos[0], 15);
    else if (puntos.length > 1) map.fitBounds(L.latLngBounds(puntos), { padding: [48, 48] });
  }, [map, clave]);
  return null;
}

function SelectorCapa({ capa, onCambio }: { capa: keyof typeof CAPAS; onCambio: (c: keyof typeof CAPAS) => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onCambio(capa === "mapa" ? "satelite" : "mapa");
      }}
      className="absolute top-2 right-2 z-[500] flex h-8 items-center gap-1.5 rounded-lg bg-white/95 px-2.5 text-xs font-semibold text-[#15132B] shadow-md hover:bg-white focus-visible:ring-2 focus-visible:ring-[#6B46F5] focus-visible:outline-none"
    >
      <Layers className="size-3.5" aria-hidden />
      {capa === "mapa" ? "Satélite" : "Mapa"}
    </button>
  );
}

const clavePuntos = (ps: Punto[]) => ps.map((p) => `${p.lat},${p.lng}`).join("|");

/** Mapa chico del detalle. Si `editable`, tocar el mapa elige el punto. */
export function MapaArranque({ punto, editable, onElegir, alto = 180 }: { punto?: Punto; editable?: boolean; onElegir?: (p: Punto) => void; alto?: number }) {
  const [capa, setCapa] = useState<keyof typeof CAPAS>("mapa");
  const [buscando, setBuscando] = useState(false);
  const [errorGps, setErrorGps] = useState(false);
  const usarGps = () => {
    if (!navigator.geolocation || !onElegir) return;
    setBuscando(true);
    setErrorGps(false);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        onElegir({ lat: p.coords.latitude, lng: p.coords.longitude });
        setBuscando(false);
      },
      () => {
        setBuscando(false);
        setErrorGps(true);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };
  const centro = punto ?? CENTRO_POR_DEFECTO;
  return (
    <div className={`relative isolate overflow-hidden rounded-xl border border-[#ECEAF4] ${editable ? "cursor-crosshair" : ""}`} style={{ height: alto }}>
      <MapContainer center={[centro.lat, centro.lng]} zoom={punto ? 15 : 13} scrollWheelZoom={false} zoomControl={false} attributionControl className="size-full" style={{ background: "#EEF0F4" }}>
        <TileLayer key={capa} url={CAPAS[capa].url} attribution={CAPAS[capa].attr} />
        <SinPrefijo />
        {punto ? <Marker position={[punto.lat, punto.lng]} icon={pin()} /> : null}
        {punto ? <Encuadrar clave={clavePuntos([punto])} /> : null}
        {editable && onElegir ? <AlTocar onTocar={onElegir} /> : null}
      </MapContainer>
      <SelectorCapa capa={capa} onCambio={setCapa} />
      {editable ? (
        <button
          type="button"
          onClick={usarGps}
          className="absolute bottom-2 left-2 z-[500] flex h-8 items-center gap-1.5 rounded-lg bg-[#15132B] px-2.5 text-xs font-semibold text-white shadow-md hover:bg-[#15132B]/90 focus-visible:ring-2 focus-visible:ring-[#6B46F5] focus-visible:outline-none"
        >
          <LocateFixed className="size-3.5" aria-hidden />
          {buscando ? "Buscando…" : errorGps ? "No se pudo, reintentar" : "Mi ubicación"}
        </button>
      ) : null}
    </div>
  );
}

/**
 * El mapa de quien sale a terreno: su posición en vivo (punto azul con el margen de error del GPS) y, si el socio tiene
 * ubicación, su casa y una línea hasta ella. Se acerca a los dos al abrirse, pero no se mueve solo después: no le
 * quita el mapa de las manos a quien lo está arrastrando. Satélite de entrada, que es donde se ve la casa en el campo.
 */
export function MapaTerreno({ casa, yo, alto = 200 }: { casa?: Punto; yo?: (Punto & { precision: number }) | null; alto?: number }) {
  const [capa, setCapa] = useState<keyof typeof CAPAS>("satelite");
  const mapa = useRef<L.Map | null>(null);
  // null = sin hacer; un número = guardando (cuántos van); "listo" / "error" al terminar.
  const [guardado, setGuardado] = useState<null | number | "listo" | "error">(null);

  async function guardarMapa() {
    const m = mapa.current;
    // Sin el service worker mandando en la página, los cuadritos no quedan guardados: se avisa en vez de aparentar que sí.
    if (!m || !navigator.onLine || !("serviceWorker" in navigator) || !navigator.serviceWorker.controller) return setGuardado("error");
    const b = m.getBounds();
    const teselas = teselasDeLimites({ norte: b.getNorth(), sur: b.getSouth(), este: b.getEast(), oeste: b.getWest() }, m.getZoom());
    setGuardado(0);
    const buenas = await guardarTeselas(capa, teselas, setGuardado);
    setGuardado(buenas > 0 ? "listo" : "error");
  }
  const centro = casa ?? yo ?? CENTRO_POR_DEFECTO;
  // Se vuelve a encuadrar cuando cambia la casa o cuando aparece la posición por primera vez; no en cada lectura del GPS.
  const clave = `${casa ? `${casa.lat},${casa.lng}` : ""}|${yo ? "yo" : ""}`;
  const puntos = [...(casa ? [casa] : []), ...(yo ? [yo] : [])];
  return (
    <div className="relative isolate overflow-hidden rounded-xl border border-[#ECEAF4]" style={{ height: alto }}>
      <MapContainer center={[centro.lat, centro.lng]} zoom={16} scrollWheelZoom={false} zoomControl={false} className="size-full" style={{ background: "#EEF0F4" }}>
        <TileLayer key={capa} url={CAPAS[capa].url} attribution={CAPAS[capa].attr} />
        <SinPrefijo />
        {casa ? <Marker position={[casa.lat, casa.lng]} icon={pin()} /> : null}
        {yo ? (
          <>
            <Circle center={[yo.lat, yo.lng]} radius={yo.precision} pathOptions={{ color: "#2F6BFF", weight: 1, fillColor: "#2F6BFF", fillOpacity: 0.12 }} />
            <CircleMarker center={[yo.lat, yo.lng]} radius={7} pathOptions={{ color: "#fff", weight: 3, fillColor: "#2F6BFF", fillOpacity: 1 }} />
          </>
        ) : null}
        {casa && yo ? <Polyline positions={[[yo.lat, yo.lng], [casa.lat, casa.lng]]} pathOptions={{ color: "#3A0CE3", weight: 3, dashArray: "6 8" }} /> : null}
        <EncuadrarUnaVez clave={clave} puntos={puntos} />
        <GuardaMapa destino={mapa} />
      </MapContainer>
      <SelectorCapa capa={capa} onCambio={(c) => { setCapa(c); setGuardado(null); }} />
      <button
        type="button"
        onClick={guardarMapa}
        disabled={typeof guardado === "number"}
        className="absolute bottom-2 left-2 z-[500] flex h-8 items-center gap-1.5 rounded-lg bg-[#15132B] px-2.5 text-xs font-semibold text-white shadow-md hover:bg-[#15132B]/90 focus-visible:ring-2 focus-visible:ring-[#6B46F5] focus-visible:outline-none disabled:opacity-80"
      >
        <Download className="size-3.5" aria-hidden />
        {typeof guardado === "number" ? "Guardando…" : guardado === "listo" ? "Mapa guardado" : guardado === "error" ? "No se pudo, reintentar" : "Guardar mapa"}
      </button>
    </div>
  );
}

/** Le entrega el mapa de Leaflet al botón «Guardar mapa», que vive fuera del contenedor. */
function GuardaMapa({ destino }: { destino: { current: L.Map | null } }) {
  const map = useMap();
  useEffect(() => {
    destino.current = map;
    return () => {
      destino.current = null;
    };
  }, [map, destino]);
  return null;
}

/** Acerca el mapa a los puntos dados solo cuando cambia `clave`; el resto del tiempo lo deja quieto. */
function EncuadrarUnaVez({ clave, puntos }: { clave: string; puntos: Punto[] }) {
  const map = useMap();
  useEffect(() => {
    const pts = puntos.map((p) => [p.lat, p.lng] as [number, number]);
    if (pts.length === 1) map.setView(pts[0], 17);
    else if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 18 });
    // Solo reacciona a la clave: `puntos` cambia en cada lectura del GPS y no debe mover el mapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, clave]);
  return null;
}

/** Mapa grande con todos los arranques ubicados. */
export function MapaRed({ arranques, sel, onElegir, alto = 460, extra = [], children }: { arranques: ArranqueMapa[]; sel: string | null; onElegir: (id: string) => void; alto?: number; /** Otros puntos dibujados: sirven para encuadrar si no hay arranques ubicados. */ extra?: [number, number][]; children?: React.ReactNode }) {
  const [capa, setCapa] = useState<keyof typeof CAPAS>("mapa");
  const ubicados = arranques.filter((a): a is ArranqueMapa & { lat: number; lng: number } => a.lat !== null && a.lng !== null);
  const puntos = ubicados.map((a) => ({ lat: a.lat, lng: a.lng }));
  const centro = puntos[0] ?? CENTRO_POR_DEFECTO;
  return (
    <div className="relative isolate" style={{ height: alto }}>
      <MapContainer center={[centro.lat, centro.lng]} zoom={13} scrollWheelZoom className="size-full" style={{ background: "#EEF0F4" }}>
        <TileLayer key={capa} url={CAPAS[capa].url} attribution={CAPAS[capa].attr} />
        <SinPrefijo />
        {ubicados.map((a) => (
          <Marker key={a.id} position={[a.lat, a.lng]} icon={etiqueta(a.nombre, a.titular, a.id === sel)} eventHandlers={{ click: () => onElegir(a.id) }} />
        ))}
        {/* Con arranques ubicados se encuadra en ellos; así dibujar la red no mueve el mapa. */}
        <Encuadrar clave={clavePuntos(puntos.length ? puntos : extra.slice(0, 1).map(([lat, lng]) => ({ lat, lng })))} />
        {children}
      </MapContainer>
      <SelectorCapa capa={capa} onCambio={setCapa} />
    </div>
  );
}

export type PuntoRuta = { n: number; lat: number; lng: number; color: string; actual?: boolean; urgente?: boolean };

/** El número del recorrido en un círculo del color de su estado; el actual, más grande. */
const numero = (p: PuntoRuta) => {
  const lado = p.actual ? 30 : 24;
  return L.divIcon({
    className: "",
    iconSize: [lado, lado],
    iconAnchor: [lado / 2, lado / 2],
    html: `<div style="width:${lado}px;height:${lado}px;display:grid;place-items:center;border-radius:99px;border:2px solid ${p.urgente ? "#c8102e" : "#fff"};background:${p.color};color:#fff;font:700 12px system-ui;box-shadow:0 2px 6px rgba(21,19,43,.4)">${Number(p.n)}</div>`,
  });
};

/** El recorrido de la ruta sobre el mapa real: satélite de entrada, que es donde se ven los caminos y las casas. */
export function MapaRuta({ puntos, onElegir, alto = 220 }: { puntos: PuntoRuta[]; onElegir: (n: number) => void; alto?: number }) {
  const [capa, setCapa] = useState<keyof typeof CAPAS>("satelite");
  const [yo, setYo] = useState<Punto | null>(null);
  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (p) => setYo({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);
  const centro = puntos[0] ?? CENTRO_POR_DEFECTO;

  // La línea por los caminos se calcula aparte; mientras tanto, o si no se puede, va de casa en casa en recto.
  const clave = clavePuntos(puntos);
  const [trazo, setTrazo] = useState<({ clave: string } & ReturnType<typeof trazarRecorrido>) | null>(null);
  useEffect(() => {
    let vigente = true;
    const paradas = clave.split("|").map((t) => {
      const [lat, lng] = t.split(",").map(Number);
      return { lat, lng };
    });
    if (paradas.length < 2) return;
    redDeCaminos(paradas)
      .then((red) => vigente && setTrazo({ clave, ...trazarRecorrido(red, paradas) }))
      .catch((e) => console.warn("Ruta por caminos:", e));
    return () => {
      vigente = false;
    };
  }, [clave]);
  const porCaminos = trazo?.clave === clave ? trazo : null;

  return (
    <div className="relative isolate overflow-hidden rounded-xl border border-[#ECEAF4]" style={{ height: alto }}>
      <MapContainer center={[centro.lat, centro.lng]} zoom={16} scrollWheelZoom className="size-full" style={{ background: "#EEF0F4" }}>
        {/* En el campo el satélite no siempre tiene el último nivel: se agranda el anterior en vez de quedar en blanco. */}
        <TileLayer key={capa} url={CAPAS[capa].url} attribution={`${CAPAS[capa].attr} · Caminos: OpenFreeMap, &copy; OpenStreetMap`} maxNativeZoom={17} maxZoom={19} />
        <SinPrefijo />
        {porCaminos ? (
          <Polyline positions={porCaminos.linea} pathOptions={{ color: "#3A0CE3", weight: 4 }} />
        ) : (
          <Polyline positions={puntos.map((p) => [p.lat, p.lng] as [number, number])} pathOptions={{ color: "#3A0CE3", weight: 3, dashArray: "6 8" }} />
        )}
        {puntos.map((p) => (
          <Marker key={p.n} position={[p.lat, p.lng]} icon={numero(p)} eventHandlers={{ click: () => onElegir(p.n) }} />
        ))}
        {yo ? <CircleMarker center={[yo.lat, yo.lng]} radius={7} pathOptions={{ color: "#fff", weight: 3, fillColor: "#2F6BFF", fillOpacity: 1 }} /> : null}
        {/* Se encuadra en la ruta, no en quien mira: desde la oficina puede estar muy lejos. */}
        <EncuadrarUnaVez clave={clave} puntos={puntos} />
      </MapContainer>
      <SelectorCapa capa={capa} onCambio={setCapa} />
      {porCaminos ? (
        <span className="absolute bottom-5 left-2 z-[500] rounded-lg bg-white/95 px-2.5 py-1 text-xs font-semibold text-[#15132B] shadow-md">
          {(porCaminos.metros / 1000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} km{porCaminos.sinCamino > 0 ? " aprox." : " por camino"}
        </span>
      ) : null}
    </div>
  );
}

export type RutaEnMapa = { id: string; color: string; puntos: Punto[] };

/** Todas las rutas a la vez, cada una de su color y siguiendo los caminos; la elegida, más gruesa. */
export function MapaRutas({ rutas, sel, onElegir, alto = 360 }: { rutas: RutaEnMapa[]; sel: string | null; onElegir: (id: string) => void; alto?: number }) {
  const [capa, setCapa] = useState<keyof typeof CAPAS>("mapa");
  const todos = rutas.flatMap((r) => r.puntos);
  const clave = rutas.map((r) => `${r.id}:${clavePuntos(r.puntos)}`).join(";");
  const [lineas, setLineas] = useState<{ clave: string; porRuta: Record<string, [number, number][]> } | null>(null);
  useEffect(() => {
    let vigente = true;
    const datos = clave
      .split(";")
      .filter(Boolean)
      .map((t) => {
        const [id, puntos] = t.split(":");
        return { id, puntos: puntos.split("|").map((p) => ({ lat: Number(p.split(",")[0]), lng: Number(p.split(",")[1]) })) };
      });
    const juntos = datos.flatMap((d) => d.puntos);
    if (juntos.length < 2) return;
    redDeCaminos(juntos)
      .then((red) => vigente && setLineas({ clave, porRuta: Object.fromEntries(datos.map((d) => [d.id, trazarRecorrido(red, d.puntos).linea])) }))
      .catch((e) => console.warn("Rutas por caminos:", e));
    return () => {
      vigente = false;
    };
  }, [clave]);
  const centro = todos[0] ?? CENTRO_POR_DEFECTO;
  return (
    <div className="relative isolate overflow-hidden rounded-xl border border-[#ECEAF4]" style={{ height: alto }}>
      <MapContainer center={[centro.lat, centro.lng]} zoom={14} scrollWheelZoom={false} className="size-full" style={{ background: "#EEF0F4" }}>
        <TileLayer key={capa} url={CAPAS[capa].url} attribution={`${CAPAS[capa].attr} · Caminos: OpenFreeMap, &copy; OpenStreetMap`} maxNativeZoom={17} maxZoom={19} />
        <SinPrefijo />
        {rutas.map((r) => {
          const porCaminos = lineas?.clave === clave ? lineas.porRuta[r.id] : undefined;
          return (
            <Polyline
              key={r.id}
              positions={porCaminos?.length ? porCaminos : r.puntos.map((p) => [p.lat, p.lng] as [number, number])}
              pathOptions={{ color: r.color, weight: r.id === sel ? 6 : 3, opacity: r.id === sel ? 1 : 0.75 }}
              eventHandlers={{ click: () => onElegir(r.id) }}
            />
          );
        })}
        {rutas.flatMap((r) =>
          r.puntos.map((p, i) => (
            <CircleMarker key={`${r.id}-${i}`} center={[p.lat, p.lng]} radius={r.id === sel ? 7 : 5} pathOptions={{ color: "#fff", weight: 2, fillColor: r.color, fillOpacity: 1 }} eventHandlers={{ click: () => onElegir(r.id) }} />
          ))
        )}
        <EncuadrarUnaVez clave={clavePuntos(todos)} puntos={todos} />
      </MapContainer>
      <SelectorCapa capa={capa} onCambio={setCapa} />
    </div>
  );
}
