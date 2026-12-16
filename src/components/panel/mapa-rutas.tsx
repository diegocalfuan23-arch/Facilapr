"use client";

/**
 * El mapa de la página Rutas (Leaflet + OpenStreetMap): la ruta elegida numerada, las demás atenuadas o a todo color, y
 * las líneas siguiendo los caminos (ver lib/caminos.ts). Se carga solo en el navegador (`next/dynamic`, ssr: false).
 */
import { useEffect, useRef, useState } from "react";
import { CircleMarker, MapContainer, Marker, Polyline, ScaleControl, TileLayer, Tooltip } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Layers, Minus, Plus } from "lucide-react";
import { redDeCaminos, trazarRecorrido } from "@/lib/caminos";
import { cn } from "@/lib/utils";

export type ParadaMapa = { id: string; n: number; nombre: string; lat: number; lng: number; porConfirmar: boolean; /** Las labores que se hacen en este socio, ya con su número («L-3 Cambio de medidor»). */ labores: string[] };
export type RutaDelMapa = { id: string; nombre: string; color: string; total: number; paradas: ParadaMapa[] };
/** Lo que mide cada ruta por los caminos: el total y el tramo que llega a cada socio. */
export type MedidasRuta = { metros: number; tramos: Record<string, number> };

const CENTRO: [number, number] = [-38.7714, -72.5937];

const marca = (n: number, color: string, grande: boolean) => {
  const lado = grande ? 34 : 28;
  return L.divIcon({
    className: "",
    iconSize: [lado, lado],
    iconAnchor: [lado / 2, lado / 2],
    html: `<div style="width:${lado}px;height:${lado}px;display:grid;place-items:center;border-radius:99px;border:3px solid #fff;background:${color};color:#fff;font:700 13px system-ui;box-shadow:0 3px 8px rgba(29,15,134,.3)">${Number(n)}</div>`,
  });
};

export function MapaRutas({
  rutas,
  selId,
  hover,
  onHover,
  onElegir,
  onMedidas,
}: {
  rutas: RutaDelMapa[];
  selId: string | null;
  hover: string | null;
  onHover: (socioId: string | null) => void;
  onElegir: (rutaId: string) => void;
  onMedidas: (m: Record<string, MedidasRuta>) => void;
}) {
  const [mapa, setMapa] = useState<L.Map | null>(null);
  const [vista, setVista] = useState<"una" | "todas">("una");
  const sel = rutas.find((r) => r.id === selId) ?? null;
  const otras = rutas.filter((r) => r.id !== selId);

  // Por los caminos: se recalcula solo cuando cambian las paradas.
  const clave = rutas
    .filter((r) => r.paradas.length > 0)
    .map((r) => `${r.id}~${r.paradas.map((p) => `${p.id},${p.lat},${p.lng}`).join("|")}`)
    .join(";");
  // Cada línea recuerda de qué paradas salió: al mover una, las rutas que no cambiaron no se redibujan.
  const [lineas, setLineas] = useState<Record<string, { paradas: string; linea: [number, number][] }>>({});
  useEffect(() => {
    let vigente = true;
    const datos = clave
      .split(";")
      .filter(Boolean)
      .map((t) => {
        const [id, paradas] = t.split("~");
        return { id, paradas: paradas.split("|").map((p) => p.split(",")).map(([socio, lat, lng]) => ({ socio, lat: Number(lat), lng: Number(lng) })) };
      });
    const todas = datos.flatMap((d) => d.paradas);
    if (todas.length < 2) return;
    redDeCaminos(todas)
      .then((red) => {
        if (!vigente) return;
        const porRuta: Record<string, { paradas: string; linea: [number, number][] }> = {};
        const medidas: Record<string, MedidasRuta> = {};
        for (const d of datos) {
          const t = trazarRecorrido(red, d.paradas);
          porRuta[d.id] = { paradas: d.paradas.map((p) => `${p.lat},${p.lng}`).join("|"), linea: t.linea };
          medidas[d.id] = { metros: t.metros, tramos: Object.fromEntries(t.tramos.map((m, i) => [d.paradas[i + 1].socio, m])) };
        }
        setLineas(porRuta);
        onMedidas(medidas);
      })
      .catch((e) => console.warn("Rutas por caminos:", e));
    return () => {
      vigente = false;
    };
  }, [clave, onMedidas]);

  const linea = (r: RutaDelMapa) => {
    const l = lineas[r.id];
    return l?.linea.length && l.paradas === r.paradas.map((p) => `${p.lat},${p.lng}`).join("|") ? l.linea : r.paradas.map((p) => [p.lat, p.lng] as [number, number]);
  };

  // Encuadre: la ruta elegida o todas, cuando cambia lo que se mira. Marcar o corregir un punto no mueve el mapa.
  const mirando = vista === "todas" ? rutas : sel ? [sel] : [];
  const encuadre = mirando.flatMap((r) => r.paradas.map((p) => `${p.lat},${p.lng}`)).join("|");
  const marco = `${vista}|${mirando.map((r) => `${r.id}:${r.total}`).join(",")}|${encuadre ? "con" : "sin"}`;
  const encuadrado = useRef<{ mapa: L.Map; marco: string } | null>(null);
  useEffect(() => {
    if (!mapa || !encuadre || (encuadrado.current?.mapa === mapa && encuadrado.current.marco === marco)) return;
    encuadrado.current = { mapa, marco };
    const puntos = encuadre.split("|").map((t) => t.split(",").map(Number) as [number, number]);
    if (puntos.length === 1) mapa.setView(puntos[0], 16);
    else mapa.fitBounds(L.latLngBounds(puntos), { padding: [70, 70], maxZoom: 17 });
  }, [mapa, encuadre, marco]);

  const boton = "grid h-9 place-items-center outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-primary/40";

  return (
    <div className="relative isolate size-full">
      <MapContainer ref={setMapa} center={CENTRO} zoom={12} zoomControl={false} scrollWheelZoom className="size-full" style={{ background: "#eef1e8" }}>
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · OpenFreeMap' />
        <ScaleControl position="bottomright" imperial={false} />

        {otras.map((r) => (
          <Polyline
            key={`${r.id}-${vista}`}
            positions={linea(r)}
            pathOptions={vista === "todas" ? { color: r.color, weight: 4, opacity: 0.85 } : { color: "#8f8aa8", weight: 4, opacity: 0.45, dashArray: "1 8" }}
            eventHandlers={{ click: () => onElegir(r.id) }}
          />
        ))}
        {otras.flatMap((r) =>
          r.paradas.map((p) => (
            <CircleMarker key={`${r.id}-${p.id}-${vista}`} center={[p.lat, p.lng]} radius={6} pathOptions={{ color: "#fff", weight: 2, fillColor: vista === "todas" ? r.color : "#8f8aa8", fillOpacity: vista === "todas" ? 1 : 0.6 }} eventHandlers={{ click: () => onElegir(r.id) }} />
          ))
        )}

        {sel ? (
          <>
            <Polyline key={`${sel.id}-borde`} positions={linea(sel)} pathOptions={{ color: "#fff", weight: 10 }} />
            <Polyline key={`${sel.id}-linea`} positions={linea(sel)} pathOptions={{ color: sel.color, weight: 5 }} />
            {sel.paradas
              .filter((p) => p.porConfirmar)
              .map((p) => (
                <CircleMarker key={`${p.id}-conf`} center={[p.lat, p.lng]} radius={24} pathOptions={{ color: "#c98a00", weight: 2, dashArray: "5 5", fillColor: "#fff1d6", fillOpacity: 0.6 }} />
              ))}
            {sel.paradas.map((p, i) => (
              <Marker
                key={`${p.id}-${hover === p.id}`}
                position={[p.lat, p.lng]}
                icon={marca(p.n, sel.color, hover === p.id)}
                zIndexOffset={hover === p.id ? 1000 : 0}
                eventHandlers={{ mouseover: () => onHover(p.id), mouseout: () => onHover(null) }}
              >
                {hover === p.id ? (
                  <Tooltip permanent direction="top" offset={[0, -16]}>
                    <b>{p.nombre}</b>
                    {p.labores.slice(0, 3).map((l) => (
                      <div key={l}>{l}</div>
                    ))}
                    {p.labores.length > 3 ? <div>y {p.labores.length - 3} más</div> : null}
                  </Tooltip>
                ) : i === 0 ? (
                  <Tooltip permanent direction="right" offset={[16, 0]}>
                    Inicio
                  </Tooltip>
                ) : null}
              </Marker>
            ))}
          </>
        ) : null}
      </MapContainer>

      {sel ? (
        <div className="absolute top-3 left-3 z-[500] flex max-w-[calc(100%-230px)] items-center gap-2 rounded-xl border bg-white/95 py-1.5 pr-3 pl-2.5 text-[13px] shadow-sm">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: sel.color }} />
          <b className="truncate font-semibold">{sel.nombre}</b>
          <span className="shrink-0 text-muted-foreground max-sm:hidden">
            {sel.paradas.length} de {sel.total} en el mapa
          </span>
        </div>
      ) : null}

      <div role="group" aria-label="Rutas visibles" className="absolute top-3 right-3 z-[500] flex rounded-xl border bg-white/95 p-0.5 shadow-sm">
        {(
          [
            ["una", "Esta ruta"],
            ["todas", "Todas"],
          ] as const
        ).map(([v, t]) => (
          <button key={v} type="button" aria-pressed={vista === v} onClick={() => setVista(v)} className={cn("flex h-8 items-center gap-1 rounded-lg px-3 text-[12.5px] font-medium", vista === v && "bg-[#efeafe] text-primary")}>
            {v === "todas" ? <Layers className="size-3.5" aria-hidden /> : null}
            {t}
          </button>
        ))}
      </div>

      <div className="absolute top-16 right-3 z-[500] flex w-9 flex-col overflow-hidden rounded-xl border bg-white shadow-sm">
        <button type="button" aria-label="Acercar" title="Acercar" className={boton} onClick={() => mapa?.zoomIn()}>
          <Plus className="size-4" />
        </button>
        <button type="button" aria-label="Alejar" title="Alejar" className={cn(boton, "border-t")} onClick={() => mapa?.zoomOut()}>
          <Minus className="size-4" />
        </button>
      </div>

      {sel ? (
        <div className="absolute bottom-3 left-3 z-[500] flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-white/95 px-3 py-2 text-[12px] shadow-sm">
          <span className="flex items-center gap-1.5">
            <span className="grid size-4 place-items-center rounded-full text-[9px] font-bold text-white" style={{ background: sel.color }}>
              1
            </span>
            Orden de visita
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-3.5 rounded-full border-2 border-dashed border-[#c98a00] bg-[#fff1d6]" />
            Por confirmar
          </span>
          {vista === "todas" && otras[0] ? (
            <span className="flex items-center gap-1.5">
              <span className="h-1 w-4 rounded" style={{ background: otras[0].color }} />
              Otras rutas
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
