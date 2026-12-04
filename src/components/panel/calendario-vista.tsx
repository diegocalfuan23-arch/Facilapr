"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { CalendarPlus, ChevronLeft, ChevronRight, Copy, Plus, Repeat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { COLOR_CATEGORIA, EventoDialog } from "@/components/panel/evento-dialog";
import type { EventoCalendario, TipoEvento } from "@/lib/calendario";
import type { EventoPropio } from "@/lib/calendario-comun";
import { cn } from "@/lib/utils";

export type Vista = "mes" | "semana" | "agenda";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DIAS_LARGOS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const SOMBRA = "shadow-[0_8px_24px_rgba(58,12,227,0.08)]";
const GRIS = "text-[#5B5970]";

const ESTILO: Record<TipoEvento, { chip: string; punto: string; etiqueta: string }> = {
  EVENTO: { chip: "bg-[#E4ECFB] text-[#1D4CA8]", punto: "bg-[#3B6FE0]", etiqueta: "Eventos" },
  LABOR: { chip: "bg-[#ECE8FD] text-[#2A07A8]", punto: "bg-[#7C5CF5]", etiqueta: "Labores" },
  INCIDENTE: { chip: "bg-[#FDECEC] text-[#A32020]", punto: "bg-[#D6403D]", etiqueta: "Incidentes" },
  AUSENCIA: { chip: "bg-[#E2F2FC] text-[#0A5F91]", punto: "bg-[#0B8BD3]", etiqueta: "Ausencias" },
  FERIADO: { chip: "bg-[#FBEAF2] text-[#9B2C5E]", punto: "bg-[#C2477F]", etiqueta: "Feriados" },
  VENCIMIENTO: { chip: "bg-[#FFEEDC] text-[#8F4400]", punto: "bg-[#E58200]", etiqueta: "Vencimientos" },
};

/** Los eventos anotados a mano llevan el color de su categoría. */
const estiloDe = (e: EventoCalendario) => (e.tipo === "EVENTO" && e.categoria && COLOR_CATEGORIA[e.categoria] ? COLOR_CATEGORIA[e.categoria] : ESTILO[e.tipo]);

const DIA = 86_400_000;
const aUtc = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};
const aIso = (d: Date) => d.toISOString().slice(0, 10);
const sumar = (iso: string, n: number) => aIso(new Date(aUtc(iso).getTime() + n * DIA));
const sumarMeses = (iso: string, n: number) => {
  const d = aUtc(iso);
  return aIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
};
const fechaLarga = (iso: string) => `${Number(iso.slice(8))} de ${MESES[Number(iso.slice(5, 7)) - 1]}`;
const diaSemana = (iso: string) => DIAS_LARGOS[aUtc(iso).getUTCDay()];
const horario = (e: EventoCalendario) => (e.hora ? (e.horaFin ? `${e.hora}–${e.horaFin}` : e.hora) : null);

function tituloPeriodo(vista: Vista, fecha: string, desde: string, hasta: string) {
  if (vista === "mes") {
    const m = MESES[Number(fecha.slice(5, 7)) - 1];
    return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${fecha.slice(0, 4)}`;
  }
  if (vista === "semana") {
    const mismoMes = desde.slice(0, 7) === hasta.slice(0, 7);
    return mismoMes ? `${Number(desde.slice(8))} – ${fechaLarga(hasta)} ${hasta.slice(0, 4)}` : `${fechaLarga(desde)} – ${fechaLarga(hasta)} ${hasta.slice(0, 4)}`;
  }
  return `Desde el ${fechaLarga(desde)}`;
}

export function CalendarioVista({
  vista,
  fecha,
  hoy,
  desde,
  hasta,
  eventos,
  propios,
  enlace,
}: {
  vista: Vista;
  fecha: string;
  hoy: string;
  desde: string;
  hasta: string;
  eventos: EventoCalendario[];
  propios: EventoPropio[];
  enlace: string;
}) {
  const [dia, setDia] = useState(hoy >= desde && hoy <= hasta ? hoy : fecha);
  const [google, setGoogle] = useState(false);
  const [ocultos, setOcultos] = useState<TipoEvento[]>([]);
  // null: cerrado; { evento: null }: uno nuevo.
  const [editor, setEditor] = useState<{ evento: EventoPropio | null; fecha: string } | null>(null);

  const visibles = eventos.filter((e) => !ocultos.includes(e.tipo));
  const delDia = (d: string) => visibles.filter((e) => e.desde <= d && e.hasta >= d);
  const tipos = (Object.keys(ESTILO) as TipoEvento[]).filter((t) => t === "EVENTO" || eventos.some((e) => e.tipo === t));

  const anterior = vista === "mes" ? sumarMeses(fecha, -1) : sumar(vista === "semana" ? desde : fecha, vista === "semana" ? -7 : -60);
  const siguiente = vista === "mes" ? sumarMeses(fecha, 1) : sumar(vista === "semana" ? desde : fecha, vista === "semana" ? 7 : 60);
  const url = (v: Vista, f: string) => `/panel/calendario?vista=${v}&fecha=${f}`;
  const webcal = enlace.replace(/^https?:/, "webcal:");

  function abrir(e: EventoCalendario) {
    const propio = e.eventoId ? propios.find((p) => p.id === e.eventoId) : undefined;
    if (propio) setEditor({ evento: propio, fecha: e.desde });
  }

  /** Un evento en una lista: los anotados a mano se editan aquí; los demás llevan a su módulo. */
  function item(e: EventoCalendario) {
    const contenido = (
      <>
        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", estiloDe(e).punto)} />
        <span className="min-w-0">
          <span className="flex items-center gap-1 text-sm font-medium">
            {e.titulo}
            {e.repite ? <Repeat className={cn("size-3 shrink-0", GRIS)} aria-label="Se repite" /> : null}
          </span>
          {(horario(e) || e.detalle) && <span className={cn("block text-xs", GRIS)}>{[horario(e), e.detalle].filter(Boolean).join(" · ")}</span>}
        </span>
      </>
    );
    const clase = "flex w-full gap-2 rounded-lg p-2 text-left transition-colors hover:bg-[#F7F6FC]";
    return e.eventoId ? (
      <button type="button" onClick={() => abrir(e)} className={clase}>
        {contenido}
      </button>
    ) : (
      <Link href={e.href} className={clase}>
        {contenido}
      </Link>
    );
  }

  const dias: string[] = [];
  for (let d = desde; d <= hasta; d = sumar(d, 1)) dias.push(d);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[1.35rem] font-semibold tracking-tight">Calendario</h1>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => setGoogle(true)}>
            <CalendarPlus />
            <span className="hidden sm:inline">Google Calendar</span>
          </Button>
          <Button onClick={() => setEditor({ evento: null, fecha: dia })}>
            <Plus />
            Nuevo evento
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1">
          <Button variant="ghost" nativeButton={false} render={<Link href={url(vista, hoy)} />} className="h-9 rounded-lg px-3 text-sm font-semibold">
            Hoy
          </Button>
          <Button variant="ghost" size="icon" aria-label="Anterior" nativeButton={false} render={<Link href={url(vista, anterior)} />} className="size-9 rounded-lg">
            <ChevronLeft />
          </Button>
          <Button variant="ghost" size="icon" aria-label="Siguiente" nativeButton={false} render={<Link href={url(vista, siguiente)} />} className="size-9 rounded-lg">
            <ChevronRight />
          </Button>
          <h2 className="ml-2 text-lg font-semibold tracking-tight">{tituloPeriodo(vista, fecha, desde, hasta)}</h2>
        </div>
        <div role="tablist" aria-label="Vista" className="grid grid-cols-3 gap-1 rounded-xl bg-[#F4F3F9] p-1">
          {(["mes", "semana", "agenda"] as Vista[]).map((v) => (
            <Link key={v} role="tab" aria-selected={v === vista} href={url(v, dia)} className={cn("flex h-8 items-center justify-center rounded-lg px-4 text-[13px] font-semibold capitalize", v === vista ? "bg-white shadow-sm" : `${GRIS} hover:text-[#15132B]`)}>
              {v}
            </Link>
          ))}
        </div>
      </div>

      {vista === "mes" && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className={cn("rounded-2xl bg-card p-4", SOMBRA)}>
            <div className={cn("grid grid-cols-7 text-center text-xs font-medium", GRIS)}>
              {DIAS.map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {dias.map((d) => {
                const lista = delDia(d);
                const fuera = d.slice(0, 7) !== fecha.slice(0, 7);
                const activo = d === dia;
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={activo}
                    aria-label={`${fechaLarga(d)}${lista.length ? `, ${lista.length} ${lista.length === 1 ? "evento" : "eventos"}` : ""}`}
                    onClick={() => setDia(d)}
                    onDoubleClick={() => setEditor({ evento: null, fecha: d })}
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
                        <span key={e.id} className={cn("size-1.5 rounded-full", estiloDe(e).punto)} />
                      ))}
                    </span>
                    <span className="hidden min-w-0 flex-col gap-1 sm:flex">
                      {lista.slice(0, 3).map((e) => (
                        <span key={e.id} className={cn("truncate rounded px-1 py-0.5 text-[11px] font-medium", estiloDe(e).chip)}>
                          {e.hora && e.desde === d ? `${e.hora} ` : ""}
                          {e.titulo}
                        </span>
                      ))}
                      {lista.length > 3 && <span className={cn("px-1 text-[11px]", GRIS)}>+{lista.length - 3} más</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={cn("rounded-2xl bg-card p-4", SOMBRA)}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">
                <span className={cn("font-normal capitalize", GRIS)}>{diaSemana(dia)} </span>
                {fechaLarga(dia)}
              </h2>
              <Button variant="ghost" size="icon" aria-label="Agregar evento este día" onClick={() => setEditor({ evento: null, fecha: dia })} className="size-8 rounded-lg">
                <Plus />
              </Button>
            </div>
            {delDia(dia).length === 0 ? (
              <p className={cn("mt-4 text-sm", GRIS)}>Sin eventos.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-1">
                {delDia(dia).map((e) => (
                  <li key={e.id}>
                    {item(e)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {vista === "semana" && (
        <div className={cn("grid gap-1 rounded-2xl bg-card p-4 md:grid-cols-7", SOMBRA)}>
          {dias.map((d) => {
            const lista = delDia(d);
            return (
              <div key={d} className="flex min-w-0 flex-col gap-1 rounded-xl p-1 md:min-h-[320px]">
                <button type="button" onClick={() => setEditor({ evento: null, fecha: d })} aria-label={`Agregar evento el ${fechaLarga(d)}`} className="flex items-center gap-2 rounded-lg p-1 text-left hover:bg-[#F7F6FC] md:flex-col md:gap-1">
                  <span className={cn("text-xs font-medium uppercase", GRIS)}>{DIAS[(aUtc(d).getUTCDay() + 6) % 7]}</span>
                  <span className={cn("flex size-8 items-center justify-center rounded-full text-base font-semibold", d === hoy && "bg-primary text-white")}>{Number(d.slice(8))}</span>
                </button>
                {lista.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => (e.eventoId ? abrir(e) : undefined)}
                    className={cn("w-full rounded-lg px-2 py-1 text-left text-xs", estiloDe(e).chip, !e.eventoId && "cursor-default")}
                  >
                    {horario(e) && e.desde === d ? <span className="block font-semibold">{horario(e)}</span> : null}
                    <span className="line-clamp-2 font-medium">{e.titulo}</span>
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      )}

      {vista === "agenda" && (
        <div className={cn("rounded-2xl bg-card p-4", SOMBRA)}>
          {dias.filter((d) => delDia(d).length > 0).length === 0 ? (
            <p className={cn("text-sm", GRIS)}>Sin eventos en los próximos 60 días.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-[#F3F1F8]">
              {dias
                .filter((d) => delDia(d).length > 0)
                .map((d) => (
                  <li key={d} className="grid gap-2 py-4 sm:grid-cols-[160px_minmax(0,1fr)]">
                    <p className="pt-2 text-sm font-semibold">
                      <span className={cn("font-normal capitalize", GRIS)}>{diaSemana(d).slice(0, 3)} </span>
                      {fechaLarga(d)}
                      {d === hoy ? <span className="ml-2 text-xs text-primary">Hoy</span> : null}
                    </p>
                    <div className="flex flex-col">
                      {delDia(d).map((e) => (
                        <div key={e.id}>{item(e)}</div>
                      ))}
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </div>
      )}

      <div className={cn("flex flex-wrap gap-2 text-xs", GRIS)}>
        {tipos.map((t) => {
          const visible = !ocultos.includes(t);
          return (
            <button
              key={t}
              type="button"
              aria-pressed={visible}
              onClick={() => setOcultos((o) => (visible ? [...o, t] : o.filter((x) => x !== t)))}
              className={cn("flex h-8 items-center gap-2 rounded-full px-4 ring-1 ring-[#E4E1F0] transition-opacity", !visible && "opacity-45 line-through")}
            >
              <span className={cn("size-2 rounded-full", ESTILO[t].punto)} />
              {ESTILO[t].etiqueta}
            </button>
          );
        })}
      </div>

      {editor && <EventoDialog evento={editor.evento} fechaInicial={editor.fecha} onCerrar={() => setEditor(null)} />}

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
