"use client";

/** El mapa de las instalaciones del comité (Leaflet). Se carga solo en el navegador (`next/dynamic` con ssr: false). */
import { useEffect, useState } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Layers } from "lucide-react";
import type { Punto } from "@/lib/arranques-comun";

export type PuntoActivo = { id: string; nombre: string; lat: number; lng: number; mantencion: boolean };

/** Centro cuando todavía no hay ninguna instalación ubicada (La Araucanía). */
const CENTRO: Punto = { lat: -38.7714, lng: -72.5937 };

const CAPAS = {
  mapa: { url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", attr: "&copy; OpenStreetMap" },
  satelite: { url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", attr: "Imágenes &copy; Esri" },
} as const;

/** La gota de la maqueta. El nombre del activo elegido va en un nodo de texto, para que no pueda inyectar nada. */
function gota(p: PuntoActivo, activa: boolean) {
  const raiz = document.createElement("div");
  raiz.style.cssText = "position:relative;width:32px;height:32px";
  const pin = document.createElement("div");
  const fondo = activa ? "#3607f3" : p.mantencion ? "#f0a020" : "#fff";
  pin.style.cssText = `width:32px;height:32px;border-radius:50% 50% 0 50%;transform:rotate(45deg) scale(${activa ? 1.2 : 1});background:${fondo};border:2px solid #fff;box-shadow:0 3px 8px rgba(15,18,34,.3);display:grid;place-items:center`;
  const punto = document.createElement("div");
  punto.style.cssText = `width:9px;height:9px;border-radius:99px;background:${activa || p.mantencion ? "#fff" : "#3607f3"}`;
  pin.append(punto);
  raiz.append(pin);
  if (activa) {
    const nombre = document.createElement("div");
    nombre.style.cssText = "position:absolute;bottom:42px;left:50%;transform:translateX(-50%);white-space:nowrap;background:#0f1222;color:#fff;font:600 11px/1.2 system-ui;padding:4px 8px;border-radius:6px";
    nombre.textContent = p.nombre;
    raiz.append(nombre);
  }
  return L.divIcon({ className: "", iconSize: [32, 32], iconAnchor: [16, 38], html: raiz });
}

function AlTocar({ onTocar }: { onTocar: (p: Punto) => void }) {
  useMapEvents({ click: (e) => onTocar({ lat: e.latlng.lat, lng: e.latlng.lng }) });
  return null;
}

/** Acerca el mapa a los puntos cuando cambian de verdad. */
function Encuadrar({ clave }: { clave: string }) {
  const map = useMap();
  useEffect(() => {
    const puntos = clave ? clave.split("|").map((t) => t.split(",").map(Number) as [number, number]) : [];
    if (puntos.length === 1) map.setView(puntos[0], 16);
    else if (puntos.length > 1) map.fitBounds(L.latLngBounds(puntos), { padding: [48, 48], maxZoom: 16 });
  }, [map, clave]);
  return null;
}

export default function MapaActivos({ puntos, activa, enfocar, colocando, onElegir, onColocar }: { puntos: PuntoActivo[]; activa?: string | null; /** Si viene, el mapa se centra en ese punto. */ enfocar?: string; colocando?: boolean; onElegir?: (id: string) => void; onColocar?: (p: Punto) => void }) {
  const [capa, setCapa] = useState<keyof typeof CAPAS>("mapa");
  const visibles = enfocar ? puntos.filter((p) => p.id === enfocar) : puntos;
  const clave = visibles.map((p) => `${p.lat},${p.lng}`).join("|");
  return (
    <div className={`relative isolate size-full ${colocando ? "cursor-crosshair" : ""}`}>
      <MapContainer center={[CENTRO.lat, CENTRO.lng]} zoom={13} scrollWheelZoom={false} className="size-full" style={{ background: "#e9efe4", cursor: colocando ? "crosshair" : undefined }}>
        <TileLayer key={capa} url={CAPAS[capa].url} attribution={CAPAS[capa].attr} />
        {puntos.map((p) => (
          <Marker key={p.id} position={[p.lat, p.lng]} icon={gota(p, activa === p.id)} title={p.nombre} eventHandlers={{ click: () => onElegir?.(p.id) }} />
        ))}
        <Encuadrar clave={clave} />
        {colocando && onColocar ? <AlTocar onTocar={onColocar} /> : null}
      </MapContainer>
      <button type="button" onClick={() => setCapa(capa === "mapa" ? "satelite" : "mapa")} className="absolute top-2 right-2 z-[500] flex h-8 items-center gap-1.5 rounded-lg bg-white/95 px-2.5 text-xs font-semibold text-[#15132B] shadow-md">
        <Layers className="size-3.5" aria-hidden />
        {capa === "mapa" ? "Satélite" : "Mapa"}
      </button>
      {colocando && <div className="pointer-events-none absolute inset-0 z-[400] border-2 border-dashed border-primary/60" />}
    </div>
  );
}
