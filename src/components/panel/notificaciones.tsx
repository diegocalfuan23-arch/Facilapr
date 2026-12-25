"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Bell, ClipboardList, Droplets, Gift, MessageCircle, Route, Scissors, UserCheck, Wallet, type LucideIcon } from "lucide-react";
import { consultarCampana, marcarNotificacionesVistas } from "@/app/panel/notificaciones-actions";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { INTERVALO_RAPIDO } from "@/lib/avisos-datos";
import { usePreferencia } from "@/lib/preferencia";
import type { NotificacionFila } from "@/lib/notificaciones";
import { cn } from "@/lib/utils";

/** Lo que espera una acción de quien mira: sale de los mismos números del menú lateral. Se va solo al resolverlo. */
export type Pendiente = { id: string; tipo: "solicitudes" | "cortes" | "ordenes" | "rutas" | "lecturas" | "mensajes" | "transferencias"; titulo: string; detalle: string; href: string; /** Cuándo llegó lo último (ms). */ cuando?: number };

const ICONOS: Record<string, LucideIcon> = { solicitudes: UserCheck, cortes: Scissors, ordenes: ClipboardList, rutas: Route, lecturas: Droplets, mensajes: MessageCircle, transferencias: Banknote, PAGO_ONLINE: Wallet, RECARGA: Gift };
const TONOS: Record<string, string> = { PAGO_ONLINE: "bg-[#e8f7ef] text-[#1f9d5c]", RECARGA: "bg-[#f1eefe] text-[#3A0CE3]" };
const TONO_BASE = "bg-[#f1eefe] text-primary";

/** «hace 5 min», «hace 3 h», «ayer», «12 dic». */
function hace(ms: number) {
  const min = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  if (d === 1) return "ayer";
  if (d < 7) return `hace ${d} días`;
  return new Date(ms).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
}

/** Con qué se recuerda que un pendiente ya se leyó. */
const llaveDe = (p: Pendiente) => `${p.id}|${p.cuando ?? p.titulo}`;

/** Leído hasta cierto momento: si después llega otro, vuelve a ser nuevo aunque la cantidad sea la misma. */
function yaLeido(p: Pendiente, leidos: string[]) {
  if (!p.cuando) return leidos.includes(llaveDe(p));
  const cuando = p.cuando;
  return leidos.some((l) => l.startsWith(`${p.id}|`) && Number(l.slice(p.id.length + 1)) >= cuando);
}

type Fila = { id: string; icono: string; titulo: string; detalle: string; href: string | null; leida: boolean; cuando: number | null; evento: boolean };

/**
 * La campana del encabezado: lo que está pendiente (se va al resolverlo) y lo que pasó (un pago en línea…), que
 * se marca como visto por cada persona del equipo.
 */
export function Notificaciones({ pendientes: pendientesIniciales, eventos: eventosIniciales }: { pendientes: Pendiente[]; eventos: NotificacionFila[] }) {
  const cliente = useQueryClient();
  // Parte con lo que calculó el servidor y se actualiza sola: cada medio minuto y al volver a la pestaña.
  const { data } = useQuery({
    queryKey: ["campana"],
    queryFn: () => consultarCampana(),
    initialData: { insignias: {}, pendientes: pendientesIniciales, eventos: eventosIniciales },
    refetchInterval: INTERVALO_RAPIDO * 3,
  });
  const { pendientes, eventos } = data;
  const [abierto, setAbierto] = useState(false);
  const [soloNuevas, setSoloNuevas] = useState(false);
  // Lo que se marcó en esta sesión se ve de inmediato, sin esperar a que el servidor devuelva la página.
  const [vistas, setVistas] = useState<string[]>([]);
  // Lo pendiente no se guarda en la base: se recuerda en este navegador hasta cuándo se leyó, así que lo que llegue después vuelve a ser nuevo.
  const [pendientesLeidos, guardarPendientesLeidos] = usePreferencia<string[]>("facilapr:campana-leidas");
  const [, empezar] = useTransition();

  const filas: Fila[] = [
    ...pendientes.map((p) => ({ id: `p:${p.id}`, icono: p.tipo, titulo: p.titulo, detalle: p.detalle, href: p.href, leida: yaLeido(p, pendientesLeidos ?? []), cuando: p.cuando ?? null, evento: false })),
    ...eventos.map((e) => ({ id: e.id, icono: e.tipo, titulo: e.titulo, detalle: e.detalle ?? "", href: e.href, leida: e.leida || vistas.includes(e.id), cuando: e.cuando, evento: true })),
  ];
  const nuevas = filas.filter((f) => !f.leida).length;
  const lista = soloNuevas ? filas.filter((f) => !f.leida) : filas;

  function marcar(ids?: string[]) {
    const objetivo = filas.filter((f) => !f.leida && (!ids || ids.includes(f.id)));
    const eventosIds = objetivo.filter((f) => f.evento).map((f) => f.id);
    const pendientesIds = objetivo.filter((f) => !f.evento).map((f) => f.id.slice(2));
    if (pendientesIds.length > 0) {
      const llaves = pendientes.filter((p) => pendientesIds.includes(p.id)).map(llaveDe);
      guardarPendientesLeidos([...(pendientesLeidos ?? []).slice(-50), ...llaves]);
    }
    if (eventosIds.length > 0) {
      setVistas((v) => [...v, ...eventosIds]);
      empezar(async () => {
        await marcarNotificacionesVistas(ids ? eventosIds : undefined);
        await cliente.invalidateQueries({ queryKey: ["campana"] });
      });
    }
  }

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger
        aria-label={nuevas ? `Notificaciones, ${nuevas} nuevas` : "Notificaciones"}
        className="relative grid size-11 flex-none place-items-center rounded-full border border-[#e6e4f1] bg-white text-[#6f6b8f] shadow-[0_1px_2px_rgb(29_15_134/0.04)] outline-none transition-colors hover:text-primary focus-visible:border-primary/60 focus-visible:shadow-[0_0_0_4px_rgb(58_12_227/0.10)] data-popup-open:border-[#d6d1f0] data-popup-open:text-primary"
      >
        <Bell className={cn("size-[19px]", nuevas > 0 && "origin-top motion-safe:animate-[campana_1.2s_ease-in-out_1]")} />
        {nuevas > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-white tabular-nums ring-2 ring-white">{nuevas}</span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={10} className="w-[min(92vw,360px)] overflow-hidden rounded-2xl border-0 p-0 ring-[#ebe9f5]">
        <div className="flex items-center gap-2 px-4 pt-3.5 pb-2.5">
          <p className="text-[15px] font-semibold text-[#1f1d33]">Notificaciones</p>
          <div className="ml-auto flex rounded-lg bg-[#f4f3fa] p-0.5 text-[12px] font-semibold" role="tablist">
            {[
              { v: false, t: "Todas" },
              { v: true, t: `Nuevas${nuevas ? ` (${nuevas})` : ""}` },
            ].map((o) => (
              <button
                key={o.t}
                type="button"
                role="tab"
                aria-selected={soloNuevas === o.v}
                onClick={() => setSoloNuevas(o.v)}
                className={cn(
                  "rounded-md px-2.5 py-1 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/25",
                  soloNuevas === o.v ? "bg-white text-[#1f1d33] shadow-[0_1px_2px_rgb(29_15_134/0.1)]" : "text-[#8f8bab] hover:text-[#4a4669]"
                )}
              >
                {o.t}
              </button>
            ))}
          </div>
        </div>

        <ul className="max-h-[340px] overflow-y-auto border-t border-[#f0eef8] p-1.5">
          {lista.length === 0 && <li className="px-3 py-8 text-center text-[13.5px] text-[#8f8bab]">Estás al día.</li>}
          {lista.map((f) => {
            const Icono = ICONOS[f.icono] ?? Bell;
            const contenido = (
              <>
                <span className={cn("grid size-9 flex-none place-items-center rounded-[10px] [&>svg]:size-[17px]", TONOS[f.icono] ?? TONO_BASE)}>
                  <Icono />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-[13.5px]", f.leida ? "font-medium text-[#6f6b8f]" : "font-semibold text-[#1f1d33]")}>{f.titulo}</span>
                  <span className="block truncate text-[12.5px] text-[#8f8bab]">
                    {[f.detalle, f.cuando ? hace(f.cuando) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {!f.leida && <span className="mt-1.5 size-2 flex-none rounded-full bg-primary" aria-label="Nueva" />}
              </>
            );
            const clase = "flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left no-underline outline-none transition-colors hover:bg-[#f6f5fc] focus-visible:bg-[#f6f5fc]";
            return (
              <li key={f.id}>
                {f.href ? (
                  <Link
                    href={f.href}
                    className={clase}
                    onClick={() => {
                      setAbierto(false);
                      if (!f.leida) marcar([f.id]);
                    }}
                  >
                    {contenido}
                  </Link>
                ) : (
                  <div className={clase}>{contenido}</div>
                )}
              </li>
            );
          })}
        </ul>

        <div className="flex items-center justify-between border-t border-[#f0eef8] px-2 py-1.5">
          <button type="button" disabled={!nuevas} onClick={() => marcar()} className="h-8 rounded-lg px-3 text-[12.5px] font-semibold text-primary outline-none hover:bg-[#f6f5fc] focus-visible:bg-[#f6f5fc] disabled:pointer-events-none disabled:opacity-40">
            Marcar como leídas
          </button>
          <Link href="/panel/notificaciones" onClick={() => setAbierto(false)} className="grid h-8 place-items-center rounded-lg px-3 text-[12.5px] font-semibold text-[#6f6b8f] no-underline outline-none hover:bg-[#f6f5fc] focus-visible:bg-[#f6f5fc]">
            Ver todas
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
