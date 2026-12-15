"use client";

import { useQuery } from "@tanstack/react-query";
import { hojaDeCobro } from "@/app/panel/boletas/hoja-actions";
import { HojaAguaVista } from "@/components/recibos/hoja-agua-vista";

/** Pide la hoja de la boleta que se está mirando. `version` cambia cuando cambian sus montos, y se vuelve a pedir. */
export function HojaDeBoleta({ boletaId, documentoId, version }: { boletaId: string; documentoId?: string; version: string }) {
  const { data, isLoading } = useQuery({ queryKey: ["hoja-boleta", boletaId, documentoId, version], queryFn: () => hojaDeCobro(boletaId, documentoId) });

  if (isLoading) return <div aria-hidden className="h-[640px] flex-none animate-pulse rounded-lg border bg-white" />;
  if (!data) return <p className="rounded-xl border bg-white px-4 py-6 text-center text-[13px] text-muted-foreground">No pudimos mostrar la boleta.</p>;
  return <HojaAguaVista hoja={data} />;
}
