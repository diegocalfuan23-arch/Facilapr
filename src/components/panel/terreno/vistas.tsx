"use client";

import { useState } from "react";
import { Check, CloudOff, CloudUpload, ExternalLink, LoaderCircle, MapPin, Smartphone } from "lucide-react";
import { textoDistancia } from "@/lib/ubicacion";
import type { PermisoUbicacion } from "@/components/panel/terreno/ubicacion";
import { ORDEN_TIPOS, porHacer, horaDe, TIPOS, type Tarea, type Tipo } from "@/components/panel/terreno/comun";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const pillFiltro = (activo: boolean) =>
  cn("flex-none rounded-full border bg-white px-3 py-1.5 text-xs font-semibold", activo ? "border-primary bg-[#ECE8FD] text-primary" : "border-border text-muted-foreground");

export function Terminado({ enCola, onHistorial }: { enCola: number; onHistorial: () => void }) {
  return (
    <div className="grid flex-1 place-items-center p-8 text-center">
      <div>
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-[#e7f8ef] text-[#0b7a46]">
          <Check className="size-7" strokeWidth={3} aria-hidden />
        </span>
        <p className="mt-4 text-xl font-extrabold">Terminaste las tareas de hoy</p>
        <p className="mt-1 text-sm text-muted-foreground">{enCola ? `${enCola} aún están en el teléfono. Se envían solas cuando haya señal.` : "Todo llegó a la oficina."}</p>
        <Button type="button" variant="outline" className="mt-5 rounded-xl" onClick={onHistorial}>
          Ver historial
        </Button>
      </div>
    </div>
  );
}

/* ───────────── Tareas ───────────── */

export type OrdenTareas = "ruta" | "cerca" | "lejos";

const ETIQUETA_ORDEN: Record<OrdenTareas, string> = { ruta: "Orden de ruta", cerca: "Más cerca primero", lejos: "Más lejos primero" };

export function VistaTareas({
  tareas,
  actual,
  onIr,
  orden,
  onOrden,
  distancias,
  permiso,
  onActualizar,
}: {
  tareas: Tarea[];
  actual: string | null;
  onIr: (key: string) => void;
  orden: OrdenTareas;
  onOrden: (o: OrdenTareas) => void;
  /** Metros desde donde se ordenó hasta cada tarea con ubicación. */
  distancias: Map<string, number>;
  permiso: PermisoUbicacion;
  /** Vuelve a medir desde donde está ahora. */
  onActualizar: () => void;
}) {
  const [filtro, setFiltro] = useState<Tipo | "todas">("todas");
  const pendientes = tareas.filter(porHacer);
  const items = pendientes.filter((t) => filtro === "todas" || t.tipo === filtro);
  const urgentes = items.filter((t) => t.urgente);
  const resto = items.filter((t) => !t.urgente);

  const fila = (t: Tarea) => {
    const tipo = TIPOS[t.tipo];
    return (
      <li key={t.key} className="min-w-0">
        <button type="button" onClick={() => onIr(t.key)} className={cn("flex w-full min-w-0 items-center gap-3 rounded-xl p-2.5 text-left", t.key === actual ? "bg-[#ECE8FD]/70" : "hover:bg-muted/50")}>
          <span className="grid size-10 flex-none place-items-center rounded-xl" style={{ background: tipo.bg, color: tipo.color }}>
            <tipo.icon className="size-[18px]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-sm font-semibold">{t.nombre}</span>
              {t.estado === "saltada" && <span className="flex-none rounded bg-[#fff1d6] px-1.5 text-[10px] font-bold text-[#8a5a00]">Saltada</span>}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{t.resultado ?? t.contexto ?? `${tipo.label} · ${t.numero ? `N.º ${t.numero}` : t.direccion}`}</span>
          </span>
          {orden !== "ruta" && distancias.has(t.key) && <span className="flex-none text-xs font-semibold tabular-nums text-muted-foreground">{textoDistancia(distancias.get(t.key)!)}</span>}
          {t.key === actual && <span className="flex-none text-xs font-semibold text-primary">Actual</span>}
        </button>
      </li>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none]">
      <div className="flex flex-none gap-1.5 overflow-x-auto bg-white px-3 py-2.5 [scrollbar-width:none]">
        {(["todas", ...ORDEN_TIPOS] as const).map((t) => {
          const n = t === "todas" ? pendientes.length : pendientes.filter((x) => x.tipo === t).length;
          if (t !== "todas" && n === 0) return null;
          return (
            <button key={t} type="button" aria-pressed={filtro === t} onClick={() => setFiltro(t)} className={pillFiltro(filtro === t)}>
              {t === "todas" ? "Todas" : TIPOS[t].label} {n}
            </button>
          );
        })}
      </div>
      <div className="flex flex-none flex-wrap items-center gap-1.5 bg-white px-3 pb-2.5">
        {(Object.keys(ETIQUETA_ORDEN) as OrdenTareas[]).map((o) => (
          <button key={o} type="button" aria-pressed={orden === o} onClick={() => onOrden(o)} className={pillFiltro(orden === o)}>
            {ETIQUETA_ORDEN[o]}
          </button>
        ))}
        {orden !== "ruta" && permiso === "granted" && (
          <button type="button" onClick={onActualizar} className="flex flex-none items-center gap-1 rounded-full px-2 py-1.5 text-xs font-semibold text-primary">
            <MapPin className="size-3.5" aria-hidden /> Medir desde aquí
          </button>
        )}
      </div>
      {orden !== "ruta" && permiso === "denied" && <p className="mx-3 mb-1 rounded-xl bg-[#fff1d6] px-3 py-2 text-xs font-medium text-[#8a5a00]">Sin tu ubicación no se puede medir la distancia. Actívala en los ajustes del navegador.</p>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 p-3">
        {urgentes.length > 0 && (
          <section className="rounded-2xl border border-[#f6c7cf] bg-white p-2">
            <p className="px-2 pt-1 pb-1.5 text-xs font-bold text-[#b3122e]">Urgentes</p>
            <ul>{urgentes.map(fila)}</ul>
          </section>
        )}
        <section className="rounded-2xl bg-white p-2">
          <p className="px-2 pt-1 pb-1.5 text-xs font-bold text-muted-foreground">{ETIQUETA_ORDEN[orden]}</p>
          {resto.length ? <ul>{resto.map(fila)}</ul> : <p className="px-2 py-3 text-sm text-muted-foreground">No hay más tareas de este tipo.</p>}
        </section>
      </div>
    </div>
  );
}

/* ───────────── Ruta ───────────── */

export const colorPin = (t: Tarea, actual: boolean) =>
  t.estado === "hecha" ? "#1faa63" : t.estado === "no-realizada" ? "#c8102e" : actual ? "#3607f3" : t.estado === "saltada" ? "#e0a100" : "#9a94b8";

export function VistaRuta({
  tareas,
  actual,
  elegida,
  onElegir,
  onIr,
  filtros,
  mapa,
  pie,
}: {
  tareas: Tarea[];
  actual: string | null;
  elegida: Tarea | null;
  onElegir: (key: string) => void;
  onIr: (key: string) => void;
  filtros: React.ReactNode;
  mapa: React.ReactNode;
  pie: React.ReactNode;
}) {
  const t = elegida;
  const tipo = t ? TIPOS[t.tipo] : null;
  const posicion = t ? tareas.findIndex((x) => x.key === t.key) + 1 : 0;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none]">
      <div className="flex flex-none flex-wrap gap-1.5 bg-white px-3 py-2.5">{filtros}</div>
      <div className="flex-none p-3 pb-9">{mapa}</div>

      {t && tipo && (
        <section className="relative z-10 -mt-6 flex-none rounded-t-3xl bg-white px-4 pt-3 pb-4 shadow-[0_-14px_34px_-26px_rgb(29_15_134/.55)]">
          <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-muted" />
          <div className="flex items-start gap-3">
            <span className="grid size-10 flex-none place-items-center rounded-xl" style={{ background: tipo.bg, color: tipo.color }}>
              <tipo.icon className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-bold">
                {posicion}. {t.nombre}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {tipo.label} · {t.direccion}
              </p>
              <p className={cn("mt-1 text-xs font-semibold", t.estado === "hecha" ? "text-[#0b7a46]" : t.estado === "no-realizada" ? "text-[#b3122e]" : t.estado === "saltada" ? "text-[#8a5a00]" : t.key === actual ? "text-primary" : "text-muted-foreground")}>
                {t.resultado ?? (t.estado === "hecha" ? "Hecha" : t.estado === "saltada" ? "La saltaste. Sigue pendiente" : t.key === actual ? "Es tu tarea actual" : (t.contexto ?? "Pendiente"))}
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {t.ubicacion ? (
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${t.ubicacion.lat},${t.ubicacion.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-11 items-center justify-center gap-2 rounded-xl border border-border text-sm font-medium"
              >
                <ExternalLink className="size-4" aria-hidden /> Cómo llegar
              </a>
            ) : (
              <Button type="button" variant="outline" className="h-11 rounded-xl" disabled>
                Sin ubicación
              </Button>
            )}
            <Button type="button" className="h-11 rounded-xl" disabled={t.estado === "hecha"} onClick={() => onIr(t.key)}>
              {t.estado === "hecha" ? "Hecha" : t.estado === "no-realizada" ? "Reintentar" : t.key === actual ? "Continuar" : "Hacer esta"}
            </Button>
          </div>
        </section>
      )}

      <section className="flex-none bg-white px-4 pb-4">
        <p className="mb-2 text-xs font-semibold text-muted-foreground">Orden de la ruta</p>
        <ol className="grid gap-1">
          {tareas.map((x, i) => {
            const k = TIPOS[x.tipo];
            return (
              <li key={x.key}>
                <button type="button" onClick={() => onElegir(x.key)} className={cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left", x.key === t?.key ? "bg-[#ECE8FD]/70" : "hover:bg-muted/60")}>
                  <span className="grid size-6 flex-none place-items-center rounded-full text-[11px] font-extrabold text-white" style={{ background: colorPin(x, x.key === actual) }}>
                    {x.estado === "hecha" ? <Check className="size-3" strokeWidth={3.5} aria-label="Hecha" /> : i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{x.nombre}</span>
                  <span className="flex flex-none items-center gap-1 text-xs" style={{ color: k.color }}>
                    <k.icon className="size-3.5" aria-hidden /> {k.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {pie}
      </section>
    </div>
  );
}

/* ───────────── Historial ───────────── */

export type Registro = {
  id: string;
  tipo: Tipo;
  nombre: string;
  resultado: string;
  /** Cuándo se hizo (ms). */
  cuando: number;
  estado: "hecha" | "no-realizada";
  envio: "en-cola" | "enviando" | "enviada";
  /** La tarea a la que se puede volver (una lectura rechazada). */
  repetir?: string;
};

function Envio({ envio }: { envio: Registro["envio"] }) {
  if (envio === "enviada")
    return (
      <span className="flex items-center justify-end gap-1 text-[11px] font-semibold text-[#0b7a46]">
        <Check className="size-3" strokeWidth={3} aria-hidden /> Enviada
      </span>
    );
  if (envio === "enviando")
    return (
      <span className="flex items-center justify-end gap-1 text-[11px] font-semibold text-primary">
        <LoaderCircle className="size-3 animate-spin" aria-hidden /> Enviando
      </span>
    );
  return (
    <span className="flex items-center justify-end gap-1 text-[11px] font-semibold text-[#8a5a00]">
      <Smartphone className="size-3" aria-hidden /> En el teléfono
    </span>
  );
}

const inicioDelDia = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
function nombreDia(dia: number) {
  const hoy = inicioDelDia(Date.now());
  if (dia === hoy) return "Hoy";
  const texto = new Date(dia).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "short" });
  if (dia === inicioDelDia(hoy - 1)) return `Ayer, ${new Date(dia).toLocaleDateString("es-CL", { day: "numeric", month: "short" })}`;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function VistaHistorial({
  registros,
  enLinea,
  porEnviar,
  onReintentar,
  onRepetir,
  avisos,
}: {
  registros: Registro[];
  enLinea: boolean;
  porEnviar: number;
  onReintentar: () => void;
  onRepetir: (key: string) => void;
  avisos: React.ReactNode;
}) {
  const [filtro, setFiltro] = useState<Tipo | "todas">("todas");
  const [hoy] = useState(() => inicioDelDia(Date.now()));
  const deHoy = registros.filter((r) => inicioDelDia(r.cuando) === hoy);
  const noRealizadas = deHoy.filter((r) => r.estado === "no-realizada").length;
  const visibles = registros.filter((r) => filtro === "todas" || r.tipo === filtro).sort((a, b) => b.cuando - a.cuando);
  const dias = [...new Set([hoy, ...visibles.map((r) => inicioDelDia(r.cuando))])];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-width:none] lg:px-[max(0px,calc((100%-640px)/2))] lg:pt-2">
      <div className="grid flex-none grid-cols-3 gap-2 p-3 pb-0">
        {[
          ["Enviadas hoy", deHoy.filter((r) => r.envio === "enviada").length, "text-[#0b7a46]"],
          ["Por enviar", porEnviar, porEnviar ? "text-[#8a5a00]" : ""],
          ["No se pudo", noRealizadas, noRealizadas ? "text-[#b3122e]" : ""],
        ].map(([t, n, c]) => (
          <div key={t as string} className="rounded-2xl bg-white p-3 text-center">
            <p className={cn("text-2xl font-extrabold", c as string)}>{n}</p>
            <p className="text-[11px] text-muted-foreground">{t}</p>
          </div>
        ))}
      </div>

      {porEnviar > 0 && (
        <div className="mx-3 mt-3 flex-none rounded-2xl bg-white p-3">
          <div className="flex items-start gap-2.5 rounded-xl bg-[#fff8e6] p-3">
            {enLinea ? <CloudUpload className="mt-0.5 size-4 flex-none text-[#8a5a00]" aria-hidden /> : <CloudOff className="mt-0.5 size-4 flex-none text-[#8a5a00]" aria-hidden />}
            <p className="text-[13px] text-[#6b4700]">{enLinea ? `Enviando ${porEnviar} a la oficina.` : `${porEnviar} guardadas en este teléfono. Se envían solas cuando vuelva la señal. No cierres sesión.`}</p>
          </div>
          {enLinea && (
            <Button type="button" variant="outline" className="mt-2 h-10 w-full rounded-xl" onClick={onReintentar}>
              <CloudUpload /> Enviar ahora
            </Button>
          )}
        </div>
      )}
      {avisos}

      <div className="flex flex-none gap-1.5 overflow-x-auto px-3 pt-3 [scrollbar-width:none]">
        {(["todas", ...ORDEN_TIPOS] as const).map((t) => (
          <button key={t} type="button" aria-pressed={filtro === t} onClick={() => setFiltro(t)} className={pillFiltro(filtro === t)}>
            {t === "todas" ? "Todas" : TIPOS[t].label}
          </button>
        ))}
      </div>

      <div className="grid gap-3 p-3">
        {dias.map((dia) => {
          const items = visibles.filter((r) => inicioDelDia(r.cuando) === dia);
          return (
            <section key={dia} className="rounded-2xl bg-white p-3">
              <p className="mb-1 px-1 text-sm font-bold">{nombreDia(dia)}</p>
              {items.length ? (
                <ul className="divide-y divide-border">
                  {items.map((r) => {
                    const tipo = TIPOS[r.tipo];
                    const Fila = r.repetir ? "button" : "div";
                    return (
                      <li key={r.id}>
                        <Fila type={r.repetir ? "button" : undefined} onClick={r.repetir ? () => onRepetir(r.repetir!) : undefined} className={cn("flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left", r.repetir && "hover:bg-muted/50")}>
                          <span className="grid size-9 flex-none place-items-center rounded-xl" style={{ background: tipo.bg, color: tipo.color }}>
                            <tipo.icon className="size-4" aria-hidden />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{r.nombre}</span>
                            <span className={cn("block truncate text-xs", r.estado === "no-realizada" ? "text-[#b3122e]" : "text-muted-foreground")}>{r.resultado}</span>
                          </span>
                          <span className="flex-none text-right">
                            <span className="block text-xs text-muted-foreground">{horaDe(r.cuando)}</span>
                            {r.repetir ? <span className="text-[11px] font-semibold text-primary">Repetir</span> : <Envio envio={r.envio} />}
                          </span>
                        </Fila>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-1 py-3 text-sm text-muted-foreground">Nada todavía.</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
