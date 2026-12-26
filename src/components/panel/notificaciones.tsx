"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, ChevronRight } from "lucide-react";
import { CAT } from "@/components/panel/notificaciones-centro/categorias";
import { useAvisos, useCampana } from "@/components/panel/use-campana";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { enSilencio, horaDe, urgentes, type Aviso } from "@/lib/avisos-comun";
import type { DatosCampana } from "@/lib/campana";
import { cn } from "@/lib/utils";

/** Dos notas cortas. Si el navegador todavía no permite sonido, no pasa nada. */
function sonar() {
  try {
    const ctx = new AudioContext();
    [660, 880].forEach((nota, i) => {
      const oscilador = ctx.createOscillator();
      const volumen = ctx.createGain();
      const inicio = ctx.currentTime + i * 0.13;
      oscilador.frequency.value = nota;
      volumen.gain.setValueAtTime(0.0001, inicio);
      volumen.gain.exponentialRampToValueAtTime(0.08, inicio + 0.02);
      volumen.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.25);
      oscilador.connect(volumen).connect(ctx.destination);
      oscilador.start(inicio);
      oscilador.stop(inicio + 0.26);
    });
    setTimeout(() => void ctx.close(), 800);
  } catch {
    // Sin sonido.
  }
}

/** La campana del encabezado: los últimos avisos, con los urgentes primero. Comparte datos con el centro de notificaciones. */
export function Notificaciones({ inicial }: { inicial: DatosCampana }) {
  const { preferencias } = useCampana(inicial);
  const { avisos, marcar } = useAvisos();
  const [abierto, setAbierto] = useState(false);
  const [soloNuevas, setSoloNuevas] = useState(false);

  // Suena cuando llega algo que no estaba, no con lo que ya había al abrir el panel.
  const conocidos = useRef<Set<string> | null>(null);
  useEffect(() => {
    const llaves = avisos.map((a) => `${a.id}|${a.cuando}`);
    const antes = conocidos.current;
    if (antes && avisos.some((a, i) => !a.leida && !antes.has(llaves[i])) && preferencias.sonido && !enSilencio(preferencias)) sonar();
    conocidos.current = new Set([...(antes ?? []), ...llaves]);
  }, [avisos, preferencias]);

  const sinLeer = avisos.filter((a) => !a.leida);
  const nuevas = sinLeer.length;
  const urg = urgentes(avisos);
  const lista = [...urg, ...(soloNuevas ? sinLeer : avisos).filter((a) => !urg.includes(a))].slice(0, 5);

  const alAbrir = (a: Aviso) => {
    setAbierto(false);
    if (!a.leida) marcar([a], true);
  };

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger
        aria-label={nuevas ? `Notificaciones, ${nuevas} nuevas` : "Notificaciones"}
        className="relative grid size-11 flex-none place-items-center rounded-full border border-[#e6e4f1] bg-white text-[#6f6b8f] shadow-[0_1px_2px_rgb(29_15_134/0.04)] outline-none transition-colors hover:text-primary focus-visible:border-primary/60 focus-visible:shadow-[0_0_0_4px_rgb(58_12_227/0.10)] data-popup-open:border-[#d6d1f0] data-popup-open:text-primary"
      >
        <Bell className={cn("size-[19px]", nuevas > 0 && "origin-top motion-safe:animate-[campana_1.2s_ease-in-out_1]")} />
        {nuevas > 0 && (
          <span className={cn("absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold text-white tabular-nums ring-2 ring-white", urg.length ? "bg-[#c8102e]" : "bg-primary")}>
            {nuevas}
          </span>
        )}
      </PopoverTrigger>

      <PopoverContent align="end" sideOffset={10} className="w-[min(92vw,380px)] gap-0 overflow-hidden rounded-2xl border-0 p-0 ring-[#ebe9f5]">
        <div className="flex items-center gap-2 px-4 pt-3.5 pb-3">
          <p className="text-[15px] font-bold text-[#1f1d33]">Notificaciones</p>
          <div className="ml-auto flex gap-0.5 rounded-xl bg-[#f3f1fb] p-1" role="group" aria-label="Vista">
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                aria-pressed={soloNuevas === v}
                onClick={() => setSoloNuevas(v)}
                className={cn(
                  "h-7 rounded-lg px-2.5 text-[12px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/25",
                  soloNuevas === v ? "bg-white font-semibold text-[#1d0f86] shadow-[0_1px_3px_rgb(29_15_134/0.14)]" : "font-medium text-[#6f6b8f] hover:text-[#1d0f86]"
                )}
              >
                {v ? `Nuevas${nuevas ? ` (${nuevas})` : ""}` : "Todas"}
              </button>
            ))}
          </div>
        </div>

        <ul className="max-h-[380px] overflow-y-auto border-t border-[#f0eef8] p-1.5">
          {lista.length === 0 && (
            <li className="grid place-items-center gap-2 px-3 py-9 text-center">
              <span className="grid size-10 place-items-center rounded-xl bg-[#f3f1fb] text-[#9a97b5]">
                <BellOff className="size-[18px]" />
              </span>
              <span className="text-[13.5px] font-semibold text-[#2a2745]">Estás al día</span>
            </li>
          )}
          {lista.map((a) => {
            const C = CAT[a.cat];
            const urgente = a.urgente && !a.leida;
            return (
              <li key={a.id}>
                <Link
                  href={a.href ?? "/panel/notificaciones"}
                  onClick={() => alAbrir(a)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left no-underline outline-none transition-colors",
                    urgente ? "bg-[#fff7f8] hover:bg-[#fff0f2] focus-visible:bg-[#fff0f2]" : "hover:bg-[#f6f5fc] focus-visible:bg-[#f6f5fc]"
                  )}
                >
                  <span className={cn("grid size-9 flex-none place-items-center rounded-[10px]", C.tono)}>
                    <C.icono className="size-[17px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("flex items-center gap-1.5 text-[13.5px]", a.leida ? "font-medium text-[#6f6b8f]" : "font-semibold text-[#1f1d33]")}>
                      {urgente && <span className="inline-flex h-[18px] flex-none items-center rounded-full bg-[#fdecef] px-1.5 text-[10.5px] font-semibold text-[#b3122e]">Urgente</span>}
                      <span className="truncate">{a.titulo}</span>
                    </span>
                    <span className="block truncate text-[12.5px] text-[#8f8bab]">{[a.sub, a.cuando ? horaDe(a.cuando) : null].filter(Boolean).join(" · ")}</span>
                  </span>
                  {!a.leida && <span className={cn("mt-1.5 size-2 flex-none rounded-full", urgente ? "bg-[#c8102e]" : "bg-primary")} role="img" aria-label="Nueva" />}
                </Link>
              </li>
            );
          })}
        </ul>

        <div className="flex items-center justify-between border-t border-[#f0eef8] px-2 py-1.5">
          <button
            type="button"
            disabled={!nuevas}
            onClick={() => marcar(sinLeer, true)}
            className="h-8 rounded-lg px-3 text-[12.5px] font-semibold text-primary outline-none hover:bg-[#f6f5fc] focus-visible:bg-[#f6f5fc] disabled:pointer-events-none disabled:opacity-40"
          >
            Marcar como leídas
          </button>
          <Link
            href="/panel/notificaciones"
            onClick={() => setAbierto(false)}
            className="flex h-8 items-center gap-1 rounded-lg pr-2 pl-3 text-[12.5px] font-semibold text-[#5f5a85] no-underline outline-none hover:bg-[#f6f5fc] focus-visible:bg-[#f6f5fc]"
          >
            Ver todas
            <ChevronRight className="size-4" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
