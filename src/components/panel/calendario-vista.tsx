"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CalendarPlus, ChevronLeft, ChevronRight, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { EventoCalendario, TipoEvento } from "@/lib/calendario";
import { cn } from "@/lib/utils";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const SOMBRA = "shadow-[0_8px_24px_rgba(58,12,227,0.08)]";
const GRIS = "text-[#5B5970]";

const ESTILO: Record<TipoEvento, { chip: string; punto: string; etiqueta: string }> = {
  LABOR: { chip: "bg-[#ECE8FD] text-[#2A07A8]", punto: "bg-[#7C5CF5]", etiqueta: "Labores" },
  INCIDENTE: { chip: "bg-[#FDECEC] text-[#A32020]", punto: "bg-[#D6403D]", etiqueta: "Incidentes" },
  AUSENCIA: { chip: "bg-[#E2F2FC] text-[#0A5F91]", punto: "bg-[#0B8BD3]", etiqueta: "Ausencias" },
  FERIADO: { chip: "bg-[#FBEAF2] text-[#9B2C5E]", punto: "bg-[#C2477F]", etiqueta: "Feriados" },
  VENCIMIENTO: { chip: "bg-[#FFEEDC] text-[#8F4400]", punto: "bg-[#E58200]", etiqueta: "Vencimientos" },
};

const aUtc = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};
const aIso = (d: Date) => d.toISOString().slice(0, 10);
const sumar = (iso: string, n: number) => aIso(new Date(aUtc(iso).getTime() + n * 86_400_000));
const mesVecino = (mes: string, delta: number) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + delta, 1)).toISOString().slice(0, 7);
};
const fechaLarga = (iso: string) => `${Number(iso.slice(8))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;

export function CalendarioVista({
  mes,
  hoy,
  desde,
  hasta,
  eventos,
  enlace,
}: {
  mes: string;
  hoy: string;
  desde: string;
  hasta: string;
  eventos: EventoCalendario[];
  enlace: string;
}) {
  const [dia, setDia] = useState(hoy.startsWith(mes) ? hoy : `${mes}-01`);
  const [google, setGoogle] = useState(false);

  const dias: string[] = [];
  for (let d = desde; d <= hasta; d = sumar(d, 1)) dias.push(d);
  const delDia = (d: string) => eventos.filter((e) => e.desde <= d && e.hasta >= d);
  const elegidos = delDia(dia);

  const nombreMes = MESES[Number(mes.slice(5, 7)) - 1];
  const webcal = enlace.replace(/^https?:/, "webcal:");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[1.35rem] font-semibold tracking-tight">Calendario</h1>
        <Button variant="outline" onClick={() => setGoogle(true)}>
          <CalendarPlus />
          Google Calendar
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className={cn("rounded-2xl bg-card p-4", SOMBRA)}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight">
              {nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1)} {mes.slice(0, 4)}
            </h2>
            <div className="flex items-center gap-1">
              <Button variant="ghost" nativeButton={false} render={<Link href="/panel/calendario" />} className="h-9 rounded-lg px-3 text-sm font-semibold">
                Hoy
              </Button>
              <Button variant="ghost" size="icon" aria-label="Mes anterior" nativeButton={false} render={<Link href={`/panel/calendario?mes=${mesVecino(mes, -1)}`} />} className="size-9 rounded-lg">
                <ChevronLeft />
              </Button>
              <Button variant="ghost" size="icon" aria-label="Mes siguiente" nativeButton={false} render={<Link href={`/panel/calendario?mes=${mesVecino(mes, 1)}`} />} className="size-9 rounded-lg">
                <ChevronRight />
              </Button>
            </div>
          </div>

          <div className={cn("mt-4 grid grid-cols-7 text-center text-xs font-medium", GRIS)}>
            {DIAS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {dias.map((d) => {
              const lista = delDia(d);
              const fuera = !d.startsWith(mes);
              const activo = d === dia;
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={activo}
                  aria-label={`${fechaLarga(d)}${lista.length ? `, ${lista.length} ${lista.length === 1 ? "evento" : "eventos"}` : ""}`}
                  onClick={() => setDia(d)}
                  className={cn(
                    "flex min-h-[88px] min-w-0 flex-col gap-1 rounded-xl p-1 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    activo ? "bg-[#ECE8FD]" : "hover:bg-[#F7F6FC]",
                    fuera && "opacity-45"
                  )}
                >
                  <span className={cn("flex size-6 items-center justify-center rounded-full text-xs font-semibold", d === hoy && "bg-primary text-white")}>{Number(d.slice(8))}</span>
                  {/* En pantalla chica no caben los títulos: solo un punto por evento. */}
                  <span className="flex flex-wrap gap-1 px-1 sm:hidden">
                    {lista.slice(0, 4).map((e) => (
                      <span key={e.id} className={cn("size-1.5 rounded-full", ESTILO[e.tipo].punto)} />
                    ))}
                  </span>
                  <span className="hidden min-w-0 flex-col gap-1 sm:flex">
                    {lista.slice(0, 3).map((e) => (
                      <span key={e.id} className={cn("truncate rounded px-1 py-0.5 text-[11px] font-medium", ESTILO[e.tipo].chip)}>
                        {e.titulo}
                      </span>
                    ))}
                    {lista.length > 3 && <span className={cn("px-1 text-[11px]", GRIS)}>+{lista.length - 3} más</span>}
                  </span>
                </button>
              );
            })}
          </div>

          <div className={cn("mt-4 flex flex-wrap gap-4 text-xs", GRIS)}>
            {(Object.keys(ESTILO) as TipoEvento[]).map((t) => (
              <span key={t} className="flex items-center gap-1">
                <span className={cn("size-2 rounded-full", ESTILO[t].punto)} />
                {ESTILO[t].etiqueta}
              </span>
            ))}
          </div>
        </div>

        <div className={cn("rounded-2xl bg-card p-4", SOMBRA)}>
          <h2 className="text-base font-semibold">{fechaLarga(dia)}</h2>
          {elegidos.length === 0 ? (
            <p className={cn("mt-4 text-sm", GRIS)}>Sin eventos.</p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2">
              {elegidos.map((e) => (
                <li key={e.id}>
                  <Link href={e.href} className="flex gap-2 rounded-lg p-2 transition-colors hover:bg-[#F7F6FC]">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", ESTILO[e.tipo].punto)} />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{e.titulo}</span>
                      {(e.hora || e.detalle) && (
                        <span className={cn("block text-xs", GRIS)}>{[e.hora && (e.horaFin ? `${e.hora}–${e.horaFin}` : e.hora), e.detalle].filter(Boolean).join(" · ")}</span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <Dialog open={google} onOpenChange={setGoogle}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Google Calendar</DialogTitle>
          <div className="flex flex-col gap-4">
            <Button nativeButton={false} render={<a href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`} target="_blank" rel="noopener" />}>
              <CalendarPlus />
              Agregar a Google Calendar
            </Button>
            <div className="flex items-center gap-2">
              <input readOnly value={enlace} aria-label="Enlace del calendario" onFocus={(e) => e.currentTarget.select()} className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-muted px-3 font-mono text-xs" />
              <Button
                variant="outline"
                size="icon"
                aria-label="Copiar enlace"
                onClick={() => {
                  void navigator.clipboard?.writeText(enlace).then(() => toast.success("Enlace copiado."));
                }}
              >
                <Copy />
              </Button>
            </div>
            <p className={cn("text-xs", GRIS)}>Enlace privado: quien lo tenga ve el calendario. Google lo actualiza cada algunas horas.</p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
