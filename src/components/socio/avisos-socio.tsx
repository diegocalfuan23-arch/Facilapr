"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { BORDE, CabeceraTarjeta, SinDatos, SUAVE, TARJETA, TENUE } from "@/components/socio/piezas";
import { cn } from "@/lib/utils";

export type AvisoSocio = { id: string; titulo: string; mensaje: string; dia: string; mes: string; nuevo: boolean };

const VISIBLES = 3;

/** Los avisos que publicó la directiva, con el día en que salieron. Al tocar uno se lee completo. */
export function AvisosSocio({ avisos, base }: { avisos: AvisoSocio[]; base: string }) {
  const [todos, setTodos] = useState(false);
  const [leyendo, setLeyendo] = useState<string | null>(null);
  const lista = todos ? avisos : avisos.slice(0, VISIBLES);

  return (
    <section id="avisos" className={cn(TARJETA, "flex scroll-mt-20 flex-col")}>
      <CabeceraTarjeta titulo="Avisos del comité">
        {avisos.length > VISIBLES ? (
          <button type="button" aria-expanded={todos} onClick={() => setTodos(!todos)} className="text-[13px] font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:underline">
            {todos ? "Ver menos" : `Ver los ${avisos.length}`}
          </button>
        ) : (
          <span className={cn("text-[12.5px]", SUAVE)}>{avisos.length}</span>
        )}
      </CabeceraTarjeta>
      {avisos.length === 0 ? (
        <div className="flex-1">
          <SinDatos>Sin avisos por ahora.</SinDatos>
        </div>
      ) : (
        <ul className="flex-1 divide-y divide-[#f0eff5]">
          {lista.map((a) => {
            const abierto = leyendo === a.id;
            return (
              <li key={a.id}>
                <button type="button" aria-expanded={abierto} onClick={() => setLeyendo(abierto ? null : a.id)} className="flex w-full items-start gap-3.5 px-5 py-4 text-left outline-none transition-colors hover:bg-[#fbfbfd] focus-visible:bg-[#f8f7fd]">
                  <span className={cn("flex w-11 flex-none flex-col items-center justify-center rounded-lg py-1.5 leading-none", a.nuevo ? "bg-[#fff5e2] text-[#8a5a00]" : "bg-[#f4f3f8] text-[#55526f]")}>
                    <span className="text-[16px] font-bold tabular-nums">{a.dia}</span>
                    <span className="mt-0.5 text-[10.5px] font-semibold">{a.mes}</span>
                  </span>
                  <span className="min-w-0 flex-1 pt-0.5">
                    <span className="block text-[14px] font-semibold break-words">{a.titulo}</span>
                    <span className={cn("block text-[12.5px] break-words", TENUE, abierto ? "whitespace-pre-line" : "line-clamp-2")}>{a.mensaje}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className={cn("border-t p-2", BORDE)}>
        <Link href={`${base}/solicitudes`} className="flex h-10 w-full items-center justify-between rounded-lg px-3 text-[13.5px] font-semibold text-primary no-underline outline-none hover:bg-[#f6f5fe] focus-visible:bg-[#f6f5fe]">
          Reportar un problema
          <ArrowUpRight className="size-4" />
        </Link>
      </div>
    </section>
  );
}
