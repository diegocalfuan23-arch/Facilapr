"use client";

/** La pestaña Mapa de Arranques: los arranques y, encima, la red de agua (matrices, válvulas y estanques). */
import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleMarker, Polyline, useMapEvents } from "react-leaflet";
import { consultarRed, guardarElementoRed, quitarElementoRed } from "@/app/panel/arranques/red-actions";
import { MapaRed, type ArranqueMapa } from "@/components/panel/mapa-arranques";
import { useConfirmar } from "@/components/ui/confirmar";
import type { ElementoRed, TipoRed } from "@/lib/arranques-comun";

const TIPOS: Record<TipoRed, { texto: string; color: string }> = {
  MATRIZ: { texto: "Matriz", color: "#0284C7" },
  VALVULA: { texto: "Válvula", color: "#D97706" },
  ESTANQUE: { texto: "Estanque", color: "#059669" },
};
const BOTON = "inline-flex h-9 items-center gap-2 rounded-xl px-3 text-[13px] font-semibold ring-1 disabled:opacity-40";

function AlTocar({ onTocar }: { onTocar: (p: [number, number]) => void }) {
  useMapEvents({ click: (e) => onTocar([e.latlng.lat, e.latlng.lng]) });
  return null;
}

export function RedAgua({ arranques, onElegir }: { arranques: ArranqueMapa[]; onElegir: (id: string) => void }) {
  const cliente = useQueryClient();
  const { data: red = [] } = useQuery({ queryKey: ["red-agua"], queryFn: () => consultarRed() });
  const [modo, setModo] = useState<TipoRed | null>(null);
  const [trazo, setTrazo] = useState<[number, number][]>([]);
  const [ocupado, iniciar] = useTransition();
  const [error, setError] = useState(false);
  const { confirmar, dialogo } = useConfirmar();

  const elegirModo = (t: TipoRed | null) => {
    setModo(t);
    setTrazo([]);
    setError(false);
  };

  const guardar = (tipo: TipoRed, puntos: [number, number][]) =>
    iniciar(async () => {
      const r = await guardarElementoRed(tipo, puntos).catch(() => ({ ok: false }));
      if (!r.ok) return setError(true);
      await cliente.invalidateQueries({ queryKey: ["red-agua"] });
      elegirModo(null);
    });

  const tocar = (p: [number, number]) => {
    if (!modo || ocupado) return;
    if (modo === "MATRIZ") setTrazo((t) => [...t, p]);
    else guardar(modo, [p]);
  };

  async function quitar(e: ElementoRed) {
    if (modo) return;
    if (!(await confirmar({ titulo: `¿Quitar ${TIPOS[e.tipo].texto.toLowerCase()}?`, descripcion: "Se borra del mapa.", boton: "Quitar" }))) return;
    iniciar(async () => {
      await quitarElementoRed(e.id);
      await cliente.invalidateQueries({ queryKey: ["red-agua"] });
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(TIPOS) as TipoRed[]).map((t) => (
          <button key={t} type="button" aria-pressed={modo === t} onClick={() => elegirModo(modo === t ? null : t)} className={`${BOTON} ${modo === t ? "bg-[#F1EEFF] ring-[#D9D1FF]" : "ring-[#E7E5F0]"}`}>
            <span className="size-2.5 rounded-full" style={{ background: TIPOS[t].color }} />
            {TIPOS[t].texto}
          </button>
        ))}
        {modo && <span className="text-[13px] text-[#8D89A6]">Toca el mapa</span>}
        {modo === "MATRIZ" && (
          <>
            <button type="button" disabled={trazo.length === 0} onClick={() => setTrazo((t) => t.slice(0, -1))} className={`${BOTON} ring-[#E7E5F0]`}>
              Deshacer
            </button>
            <button type="button" disabled={trazo.length < 2 || ocupado} onClick={() => guardar("MATRIZ", trazo)} className={`${BOTON} bg-[#3A0CE3] text-white ring-[#3A0CE3]`}>
              Guardar
            </button>
          </>
        )}
        {error && <span className="text-[13px] text-[#A32020]">No se pudo guardar</span>}
      </div>
      <div className={`overflow-hidden rounded-xl ${modo ? "[&_.leaflet-container]:cursor-crosshair" : ""}`}>
        <MapaRed arranques={arranques} sel={null} onElegir={onElegir} alto={420} extra={red.flatMap((e) => e.puntos)}>
          <AlTocar onTocar={tocar} />
          {red.map((e) =>
            e.tipo === "MATRIZ" ? (
              <Polyline key={e.id} positions={e.puntos} bubblingMouseEvents={false} pathOptions={{ color: TIPOS.MATRIZ.color, weight: 5 }} eventHandlers={{ click: () => void quitar(e) }} />
            ) : (
              <CircleMarker key={e.id} center={e.puntos[0]} radius={e.tipo === "ESTANQUE" ? 11 : 7} bubblingMouseEvents={false} pathOptions={{ color: "#fff", weight: 2, fillColor: TIPOS[e.tipo].color, fillOpacity: 1 }} eventHandlers={{ click: () => void quitar(e) }} />
            ),
          )}
          {trazo.length > 0 && <Polyline positions={trazo} pathOptions={{ color: TIPOS.MATRIZ.color, weight: 4, dashArray: "6 8" }} />}
          {trazo.map((p, i) => (
            <CircleMarker key={i} center={p} radius={4} pathOptions={{ color: TIPOS.MATRIZ.color, fillColor: "#fff", fillOpacity: 1 }} />
          ))}
        </MapaRed>
      </div>
      {dialogo}
    </div>
  );
}
