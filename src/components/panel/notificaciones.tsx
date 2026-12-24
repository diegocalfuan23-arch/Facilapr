"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, ClipboardList, Route, Scissors, UserCheck, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** Lo que espera una acción de quien mira: sale de los mismos números del menú lateral. */
export type Pendiente = { id: string; tipo: "solicitudes" | "cortes" | "ordenes" | "rutas"; titulo: string; detalle: string; href: string };

const ICONOS: Record<Pendiente["tipo"], LucideIcon> = { solicitudes: UserCheck, cortes: Scissors, ordenes: ClipboardList, rutas: Route };
const TONO = "bg-[#f1eefe] text-primary";

/** La campana del encabezado: abre la lista de lo que está pendiente y lleva a cada pantalla. */
export function Notificaciones({ pendientes }: { pendientes: Pendiente[] }) {
  const [abierto, setAbierto] = useState(false);
  const total = pendientes.length;

  return (
    <Popover open={abierto} onOpenChange={setAbierto}>
      <PopoverTrigger
        aria-label={total ? `Pendientes, ${total}` : "Pendientes"}
        className="relative grid size-11 flex-none place-items-center rounded-full border border-[#e6e4f1] bg-white text-[#6f6b8f] shadow-[0_1px_2px_rgb(29_15_134/0.04)] outline-none transition-colors hover:text-primary focus-visible:border-primary/60 focus-visible:shadow-[0_0_0_4px_rgb(58_12_227/0.10)] data-popup-open:border-[#d6d1f0] data-popup-open:text-primary"
      >
        <Bell className="size-[19px]" />
        {total > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-bold text-white tabular-nums ring-2 ring-white">{total}</span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={10} className="w-[min(92vw,360px)] overflow-hidden rounded-2xl border-0 p-0 ring-[#ebe9f5]">
        <p className="px-4 pt-3.5 pb-2.5 text-[15px] font-semibold text-[#1f1d33]">Pendientes</p>
        <ul className="max-h-[340px] overflow-y-auto border-t border-[#f0eef8] p-1.5">
          {total === 0 && <li className="px-3 py-8 text-center text-[13.5px] text-[#8f8bab]">Estás al día.</li>}
          {pendientes.map((n) => {
            const Icono = ICONOS[n.tipo];
            return (
              <li key={n.id}>
                <Link
                  href={n.href}
                  onClick={() => setAbierto(false)}
                  className="flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left no-underline outline-none transition-colors hover:bg-[#f6f5fc] focus-visible:bg-[#f6f5fc]"
                >
                  <span className={cn("grid size-9 flex-none place-items-center rounded-[10px] [&>svg]:size-[17px]", TONO)}>
                    <Icono />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-[#1f1d33]">{n.titulo}</span>
                    <span className="block truncate text-[12.5px] text-[#8f8bab]">{n.detalle}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
