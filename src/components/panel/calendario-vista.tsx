"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight, Clock, Loader2, MapPin, Megaphone, Pencil, Plus, Repeat, Trash2, type LucideIcon } from "lucide-react";
import { avisarSocios, eliminarEvento } from "@/app/panel/calendario/actions";
import { consultarCalendario } from "@/app/panel/calendario/consulta-actions";
import { EventoDialog, Hoja } from "@/components/panel/evento-dialog";
import { GestionTipos } from "@/components/panel/tipos-evento";
import type { EventoCalendario } from "@/lib/calendario";
import { mapaDeTipos, rangoDelMes, REPETICIONES, TIPO_FERIADO, TIPO_OTRO, type EstiloTipo, type EventoPropio } from "@/lib/calendario-comun";
import type { DatosCalendario } from "@/lib/calendario-datos";
import { avisarCambio, INTERVALO_RAPIDO } from "@/lib/avisos-datos";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DIAS_LARGOS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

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
/** 0 = lunes. */
const dow = (iso: string) => (aUtc(iso).getUTCDay() + 6) % 7;
const largo = (iso: string) => {
  const t = `${DIAS_LARGOS[dow(iso)]} ${Number(iso.slice(8))} de ${MESES[Number(iso.slice(5, 7)) - 1].toLowerCase()}`;
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const diasEntre = (a: string, b: string) => Math.round((aUtc(b).getTime() - aUtc(a).getTime()) / DIA);
const corto = (iso: string) => `${Number(iso.slice(8))} ${MESES[Number(iso.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;

export type VistaCalendario = "mes" | "semana" | "dia";
const VISTAS: [VistaCalendario, string][] = [
  ["mes", "Mes"],
  ["semana", "Semana"],
  ["dia", "Día"],
];

/* La grilla por horas de Semana y Día: de 07:00 a 22:00, 52 px por hora. */
const H0 = 7;
const H1 = 22;
const PX = 52;
const minutos = (h: string) => {
  const [a, b] = h.split(":").map(Number);
  return a * 60 + (b || 0);
};
const enGrilla = (m: number) => Math.min(Math.max(m - H0 * 60, 0), (H1 - H0) * 60);

/** La hora de ahora en Chile, en minutos; null en el servidor. Se actualiza cada minuto. */
const suscribirReloj = (aviso: () => void) => {
  const id = setInterval(aviso, 60_000);
  return () => clearInterval(id);
};
const minutoChile = () => {
  const [h, m] = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":");
  return Number(h) * 60 + Number(m);
};

/** El tipo con que se muestra un evento: su categoría, o el más parecido si viene de otro módulo (o «Otro» si el comité lo eliminó). */
function tipoSegun(e: EventoCalendario, mapa: Record<string, EstiloTipo>) {
  const pedido = e.tipo === "EVENTO" ? e.categoria : e.tipo === "FERIADO" ? TIPO_FERIADO : e.tipo === "VENCIMIENTO" ? "PLAZO" : e.tipo === "AUSENCIA" ? TIPO_OTRO : "MANTENCION";
  return pedido && mapa[pedido] ? pedido : TIPO_OTRO;
}

const horario = (e: EventoCalendario) =>
  e.hora ? (e.horaFin ? `${e.hora} – ${e.horaFin}` : e.hora) : e.hasta > e.desde ? `Del ${Number(e.desde.slice(8))} al ${Number(e.hasta.slice(8))}, todo el día` : "Todo el día";
const ordenar = (a: EventoCalendario, b: EventoCalendario) => (a.hora ? 1 : 0) - (b.hora ? 1 : 0) || (a.hora ?? "").localeCompare(b.hora ?? "");

function Detalle({ e, propio, c }: { e: EventoCalendario; propio?: EventoPropio; c: EstiloTipo }) {
  const fila = (Icono: LucideIcon, contenido: React.ReactNode) => (
    <div className="flex gap-3 py-3">
      <Icono className="mt-0.5 size-4 shrink-0 text-[#A9A6B8]" aria-hidden />
      <div className="min-w-0 text-[14px] text-[#2B2745]">{contenido}</div>
    </div>
  );
  const repite = propio && propio.repetir !== "NO" ? REPETICIONES.find((r) => r.valor === propio.repetir)?.texto : null;
  const detalle = propio ? propio.descripcion : e.detalle;
  return (
    <div className="px-6 py-5">
      <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12px] font-semibold" style={{ background: c.soft, color: c.ink }}>
        <span className="size-1.5 rounded-full" style={{ background: c.c }} />
        {c.texto}
      </span>
      <h3 className="mt-3 text-[22px] leading-tight font-semibold tracking-tight">{e.titulo}</h3>
      <div className="mt-4 divide-y divide-[#F3F2F8]">
        {fila(
          Clock,
          <>
            <p className="font-medium">{largo(e.desde)}</p>
            <p className="text-[#6E6A86]">{horario(e)}</p>
          </>
        )}
        {repite && fila(Repeat, repite)}
        {propio?.lugar && fila(MapPin, propio.lugar)}
        {detalle && fila(Pencil, <p className="leading-relaxed text-[#5E5A78]">{detalle}</p>)}
      </div>
      {propio && (
        <div className={`mt-5 rounded-2xl p-4 ${propio.avisadoAt ? "bg-emerald-50" : "bg-[#F7F6FB]"}`}>
          <p className={`flex items-center gap-2 text-[14px] font-medium ${propio.avisadoAt ? "text-emerald-800" : ""}`}>
            <Megaphone className="size-4" />
            {propio.avisadoAt ? "Socios avisados por WhatsApp" : "Los socios no han sido avisados"}
          </p>
          {!propio.avisadoAt && <p className="mt-1 pl-6 text-[12.5px] text-[#8D89A6]">Les llega un WhatsApp con la fecha y el lugar. Descuenta de la cuota mensual de plantillas.</p>}
        </div>
      )}
    </div>
  );
}

export function CalendarioVista({
  vista: vistaInicial,
  fecha,
  hoy,
  datos,
}: {
  vista: VistaCalendario;
  /** El día elegido al abrir. */
  fecha: string;
  hoy: string;
  /** Los eventos del mes de `fecha`, ya cargados por el servidor. */
  datos: DatosCalendario;
}) {
  const [aviso, setAviso] = useState("");
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisar = useCallback((texto: string) => {
    setAviso(texto);
    if (reloj.current) clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setAviso(""), 2200);
  }, []);
  const [borrando, iniciar] = useTransition();
  const cliente = useQueryClient();
  const [vista, setVista] = useState(vistaInicial);
  const [sel, setSel] = useState(fecha);
  const ahora = useSyncExternalStore(suscribirReloj, minutoChile, () => null);

  // El mes del día elegido: se pide al servidor (y se guarda) cada vez que cambia; mientras llega, se ve el anterior.
  const { mes, desde, hasta } = rangoDelMes(sel);
  const mesInicial = rangoDelMes(fecha).mes;
  const { data } = useQuery({
    queryKey: ["calendario", mes],
    queryFn: () => consultarCalendario(mes),
    initialData: mes === mesInicial ? datos : undefined,
    placeholderData: keepPreviousData,
    refetchInterval: INTERVALO_RAPIDO,
  });
  const { eventos, propios, proximo, tipos } = data ?? datos;
  const TIPO_EVENTO = mapaDeTipos(tipos);
  const TIPOS = Object.keys(TIPO_EVENTO);
  const tipoDe = (e: EventoCalendario) => tipoSegun(e, TIPO_EVENTO);
  const [gestionando, setGestionando] = useState(false);
  // Deja listos el mes anterior y el siguiente, para que cambiar de mes sea instantáneo.
  useEffect(() => {
    for (const n of [-1, 1]) {
      const otro = sumarMeses(mes, n);
      void cliente.prefetchQuery({ queryKey: ["calendario", otro], queryFn: () => consultarCalendario(otro), staleTime: 60_000 });
    }
  }, [cliente, mes]);
  const refrescar = useCallback(() => {
    void cliente.invalidateQueries({ queryKey: ["calendario"] });
    avisarCambio("calendario");
  }, [cliente]);
  const guardado = useCallback(
    (mensaje: string) => {
      refrescar();
      avisar(mensaje);
    },
    [refrescar, avisar],
  );
  const [ocultos, setOcultos] = useState<string[]>([]);
  const [abierto, setAbierto] = useState<EventoCalendario | null>(null);
  // null: cerrado; { evento: null }: uno nuevo.
  const [editor, setEditor] = useState<{ evento: EventoPropio | null; fecha: string } | null>(null);
  const cerrarEditor = () => setEditor(null);

  const visibles = eventos.filter((e) => !ocultos.includes(tipoDe(e)));
  const delDia = (d: string) => visibles.filter((e) => e.desde <= d && e.hasta >= d).sort(ordenar);
  const celdas: string[] = [];
  for (let d = desde; d <= hasta; d = sumar(d, 1)) celdas.push(d);
  const delMes = (d: string) => d.slice(0, 7) === mes.slice(0, 7);
  const cuenta = (t: string) => eventos.filter((e) => tipoDe(e) === t && delMes(e.desde)).length;
  const diasConEventos = celdas.filter((d) => delMes(d) && delDia(d).length > 0);
  const semanaSel = Math.floor(Math.max(0, celdas.indexOf(sel)) / 7) * 7;

  const url = (f: string, v: VistaCalendario = vista) => `/panel/calendario?fecha=${f}${v === "mes" ? "" : `&vista=${v}`}`;
  // Cambia el día y la vista sin recargar; la dirección queda al día por si se recarga o se comparte.
  const irA = (d: string, v: VistaCalendario = vista) => {
    setSel(d);
    setVista(v);
    window.history.replaceState(null, "", url(d, v));
  };
  const lunesSel = sumar(sel, -dow(sel));
  const semana = Array.from({ length: 7 }, (_, i) => sumar(lunesSel, i));
  const mover = (n: number) => irA(vista === "mes" ? sumarMeses(mes, n) : sumar(sel, n * (vista === "semana" ? 7 : 1)));
  const propioDe = (e: EventoCalendario) => (e.eventoId ? propios.find((p) => p.id === e.eventoId) : undefined);
  const alternar = (t: string) => setOcultos((o) => (o.includes(t) ? o.filter((x) => x !== t) : [...o, t]));
  const crearEn = (d: string) => {
    setSel(d);
    setEditor({ evento: null, fecha: d });
  };

  function borrar(p: EventoPropio) {
    iniciar(async () => {
      const r = await eliminarEvento(p.id);
      if (r.ok) {
        setAbierto(null);
        refrescar();
        avisar("Evento eliminado");
      } else avisar(r.error);
    });
  }

  function avisarASocios(p: EventoPropio) {
    iniciar(async () => {
      const r = await avisarSocios(p.id);
      if (r.ok) {
        setAbierto(null);
        refrescar();
        avisar(r.mensaje ?? "Socios avisados");
      } else avisar(r.error);
    });
  }

  const navegacion = (
    <>
      <div role="tablist" aria-label="Vista" className="flex rounded-xl bg-white p-1 ring-1 ring-[#E4E0F2]">
        {VISTAS.map(([v, texto]) => (
          <button key={v} type="button" role="tab" aria-selected={vista === v} onClick={() => irA(sel, v)} className={`h-8 rounded-lg px-3 text-[13px] font-medium transition ${vista === v ? "bg-[#110C2E] text-white" : "text-[#5E5A78] hover:text-[#16132B]"}`}>
            {texto}
          </button>
        ))}
      </div>
      <div className="flex items-center rounded-xl bg-white ring-1 ring-[#E4E0F2]">
        <button type="button" onClick={() => mover(-1)} aria-label="Anterior" className="grid size-10 place-items-center text-[#5E5A78] hover:text-[#16132B]">
          <ChevronLeft className="size-4" />
        </button>
        <button type="button" onClick={() => irA(hoy)} className="grid h-10 place-items-center border-x border-[#F0EEF8] px-3.5 text-[13.5px] font-semibold">
          Hoy
        </button>
        <button type="button" onClick={() => mover(1)} aria-label="Siguiente" className="grid size-10 place-items-center text-[#5E5A78] hover:text-[#16132B]">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </>
  );

  /** La grilla por horas de uno o varios días (Semana y Día). */
  const grilla = (ds: string[]) => {
    const una = ds.length === 1;
    const columnas = { gridTemplateColumns: `56px repeat(${ds.length}, minmax(0,1fr))` };
    return (
      <div className="overflow-x-auto">
        <div className={una ? "" : "min-w-[680px]"}>
          <div className="grid border-b border-[#F0EEF8]" style={columnas}>
            <span />
            {ds.map((d) => (
              <button key={d} type="button" onClick={() => irA(d, "dia")} className={`flex items-center gap-2 border-l border-[#F0EEF8] px-3 py-2.5 text-left ${una ? "" : "justify-center"}`}>
                <span className={`text-[12px] font-medium ${dow(d) > 4 ? "text-[#A9A6B8]" : "text-[#6E6A86]"}`}>{una ? DIAS_LARGOS[dow(d)].replace(/^./, (c) => c.toUpperCase()) : DIAS[dow(d)]}</span>
                <span className={`grid size-7 place-items-center rounded-full text-[14px] font-semibold tabular-nums ${d === hoy ? "bg-[#3A0CE3] text-white" : d === sel && !una ? "bg-[#EEEAFF] text-[#3A0CE3]" : ""}`}>{Number(d.slice(8))}</span>
              </button>
            ))}
          </div>
          <div className="grid border-b border-[#F0EEF8]" style={columnas}>
            <span className="py-2 pr-2 text-right text-[11px] text-[#A9A6B8]">Día</span>
            {ds.map((d) => (
              <div key={d} className="min-h-[34px] space-y-0.5 border-l border-[#F0EEF8] p-1">
                {delDia(d)
                  .filter((e) => !e.hora)
                  .map((e) => {
                    const c = TIPO_EVENTO[tipoDe(e)];
                    return (
                      <button key={e.id} type="button" onClick={() => setAbierto(e)} className="block w-full truncate rounded-md px-2 py-[3px] text-left text-[12px] font-medium" style={{ background: c.soft, color: c.ink, boxShadow: `inset 3px 0 0 ${c.c}` }}>
                        {e.titulo}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
          <div className="grid" style={columnas}>
            <div className="relative" style={{ height: (H1 - H0) * PX }}>
              {Array.from({ length: H1 - H0 }, (_, h) => (
                <p key={h} style={{ top: h * PX - (h ? 7 : 0) }} className="absolute right-2 text-[11px] text-[#A9A6B8] tabular-nums">
                  {String(h + H0).padStart(2, "0")}:00
                </p>
              ))}
            </div>
            {ds.map((d) => (
              <div
                key={d}
                onDoubleClick={() => crearEn(d)}
                className={`relative border-l border-[#F0EEF8] ${dow(d) > 4 ? "bg-[#FBFAFD]" : ""}`}
                style={{ height: (H1 - H0) * PX, backgroundImage: "linear-gradient(#F1F0F6 1px, transparent 1px)", backgroundSize: `100% ${PX}px` }}
              >
                {d === hoy && ahora !== null && ahora >= H0 * 60 && ahora <= H1 * 60 && (
                  <div className="pointer-events-none absolute inset-x-0 z-10 flex items-center" style={{ top: (enGrilla(ahora) / 60) * PX }}>
                    <span className="-ml-1 size-2 rounded-full bg-rose-500" />
                    <span className="h-px flex-1 bg-rose-500" />
                  </div>
                )}
                {delDia(d)
                  .filter((e) => e.hora)
                  .map((e) => {
                    const c = TIPO_EVENTO[tipoDe(e)];
                    const ini = minutos(e.hora as string);
                    const fin = e.horaFin && minutos(e.horaFin) > ini ? minutos(e.horaFin) : ini + 60;
                    const top = (enGrilla(ini) / 60) * PX;
                    const alto = Math.max(30, ((enGrilla(fin) - enGrilla(ini)) / 60) * PX - 3);
                    const lugar = propioDe(e)?.lugar;
                    const detalle = propioDe(e)?.descripcion ?? e.detalle;
                    return (
                      <button key={e.id} type="button" onClick={() => setAbierto(e)} style={{ top, height: alto, background: c.soft, boxShadow: `inset 3px 0 0 ${c.c}` }} className="absolute inset-x-1 overflow-hidden rounded-lg px-2.5 py-1.5 text-left transition hover:brightness-[0.98]">
                        <p className="truncate text-[12.5px] font-semibold" style={{ color: c.ink }}>
                          {e.titulo}
                        </p>
                        {alto > 40 && (
                          <p className="truncate text-[11.5px] text-[#6E6A86] tabular-nums">
                            {horario(e)}
                            {una && lugar ? ` · ${lugar}` : ""}
                          </p>
                        )}
                        {una && alto > 90 && detalle && <p className="mt-1 line-clamp-2 text-[12px] text-[#6E6A86]">{detalle}</p>}
                        {propioDe(e)?.avisadoAt && alto > 40 && <Megaphone className="absolute top-2 right-2 size-3.5 text-emerald-600" aria-label="Socios avisados" />}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const abiertoPropio = abierto ? propioDe(abierto) : undefined;

  return (
    <div className="-mx-4 -mt-4 text-[#15132B] sm:-mx-6 sm:-mt-6 lg:-mb-28 lg:grid lg:h-[calc(100svh-3.5rem)] lg:grid-cols-[288px_1fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      {/* ── Columna izquierda ── */}
      <aside className="hidden min-h-0 flex-col gap-6 overflow-y-auto border-r border-[#E9E7F2] bg-white px-5 py-6 *:shrink-0 lg:flex">
        <button
          type="button"
          onClick={() => crearEn(sel)}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#3A0CE3] text-[14px] font-semibold text-white shadow-[0_10px_24px_-12px_rgba(58,12,227,0.8)] hover:bg-[#3209C9]"
        >
          <Plus className="size-4" />
          Nuevo evento
        </button>

        <div>
          <div className="flex items-center justify-between px-1">
            <p className="text-[14px] font-semibold">
              {MESES[Number(mes.slice(5, 7)) - 1]} {mes.slice(0, 4)}
            </p>
            <div className="flex">
              <button type="button" onClick={() => irA(sumarMeses(mes, -1))} aria-label="Mes anterior" className="grid size-7 place-items-center rounded-lg text-[#6E6A86] hover:bg-[#F4F3FA]">
                <ChevronLeft className="size-4" />
              </button>
              <button type="button" onClick={() => irA(sumarMeses(mes, 1))} aria-label="Mes siguiente" className="grid size-7 place-items-center rounded-lg text-[#6E6A86] hover:bg-[#F4F3FA]">
                <ChevronRight className="size-4" />
              </button>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-7 text-center">
            {DIAS.map((d) => (
              <span key={d} className="py-1 text-[11px] font-medium text-[#A9A6B8]">
                {d[0]}
              </span>
            ))}
            {celdas.map((d) => {
              const tiene = delDia(d).length > 0;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => irA(d)}
                  className={`relative mx-auto grid size-8 place-items-center rounded-full text-[12.5px] tabular-nums transition ${d === hoy ? "bg-[#3A0CE3] font-semibold text-white" : d === sel ? "bg-[#EEEAFF] font-semibold text-[#3A0CE3]" : !delMes(d) ? "text-[#CFCCDC]" : "text-[#3F3B58] hover:bg-[#F4F3FA]"}`}
                >
                  {Number(d.slice(8))}
                  {tiene && d !== hoy && <span className="absolute bottom-0.5 size-1 rounded-full bg-[#8F7BFF]" />}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between px-1">
            <p className="text-[11.5px] font-semibold tracking-[0.08em] text-[#A9A6B8] uppercase">Tipos de evento</p>
            <button type="button" onClick={() => setGestionando(true)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-[#3A0CE3] hover:bg-[#F1EEFF]">
              <Pencil className="size-3" />
              Editar
            </button>
          </div>
          <ul className="mt-2 space-y-0.5">
            {TIPOS.map((t) => {
              const off = ocultos.includes(t);
              const n = cuenta(t);
              return (
                <li key={t}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-lg px-1.5 py-1.5 hover:bg-[#F7F6FB]">
                    <input type="checkbox" checked={!off} onChange={() => alternar(t)} className="sr-only" />
                    <span className="grid size-[18px] place-items-center rounded-[5px] border-[1.5px]" style={off ? { borderColor: "#D4D0E2" } : { background: TIPO_EVENTO[t].c, borderColor: TIPO_EVENTO[t].c }}>
                      {!off && <Check className="size-3 text-white" strokeWidth={3} />}
                    </span>
                    <span className={`flex-1 text-[13.5px] ${off ? "text-[#A9A6B8]" : "text-[#2B2745]"}`}>{TIPO_EVENTO[t].texto}</span>
                    <span className="text-[12px] text-[#A9A6B8] tabular-nums">{n || ""}</span>
                  </label>
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={() => setGestionando(true)} className="mt-1 flex w-full items-center gap-3 rounded-lg px-1.5 py-1.5 text-[13.5px] font-medium text-[#3A0CE3] hover:bg-[#F7F6FB]">
            <span className="grid size-[18px] place-items-center rounded-[5px] border-[1.5px] border-dashed border-[#B9ACFF]">
              <Plus className="size-3" />
            </span>
            Agregar tipo
          </button>
        </div>

        {proximo && (
          <button type="button" onClick={() => setAbierto(proximo)} className="mt-auto rounded-2xl bg-[#110C2E] p-4 text-left text-white">
            <p className="text-[12px] text-white/55">Próximo · {diasEntre(hoy, proximo.desde) === 0 ? "hoy" : diasEntre(hoy, proximo.desde) === 1 ? "mañana" : `en ${diasEntre(hoy, proximo.desde)} días`}</p>
            <p className="mt-1 text-[15px] leading-snug font-semibold">{proximo.titulo}</p>
            <p className="mt-1.5 text-[12.5px] text-white/60">
              {largo(proximo.desde)}
              {proximo.hora ? ` · ${proximo.hora}` : ""}
            </p>
          </button>
        )}
      </aside>

      {/* ── Grilla del mes ── */}
      <main className="flex min-h-0 min-w-0 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <h1 className="text-[24px] font-semibold tracking-[-0.02em] sm:text-[28px]">
            {vista === "mes" ? MESES[Number(mes.slice(5, 7)) - 1] : vista === "semana" ? `${corto(semana[0])} – ${corto(semana[6])}` : largo(sel)}
            {vista !== "dia" && <span className="ml-2 font-normal text-[#A9A6B8]">{vista === "semana" ? semana[6].slice(0, 4) : mes.slice(0, 4)}</span>}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            {navegacion}
            <button type="button" onClick={() => crearEn(sel)} aria-label="Nuevo evento" className="grid size-10 place-items-center rounded-xl bg-[#3A0CE3] text-white lg:hidden">
              <Plus className="size-4" />
            </button>
          </div>
        </div>

        {vista !== "mes" && <div className="mx-4 mb-6 overflow-hidden rounded-[20px] bg-white ring-1 ring-[#E9E7F2] sm:mx-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">{grilla(vista === "semana" ? semana : [sel])}</div>}

        {/* PC y tablet: la grilla */}
        <div className={`mx-4 mb-4 hidden min-h-0 flex-1 flex-col overflow-y-auto rounded-[20px] bg-white ring-1 ring-[#E9E7F2] sm:mx-6 sm:mb-6 ${vista === "mes" ? "md:flex" : ""}`}>
          <div className="grid grid-cols-7 border-b border-[#F0EEF8]">
            {DIAS.map((d, i) => (
              <p key={d} className={`px-3 py-2.5 text-[12px] font-medium ${i > 4 ? "text-[#A9A6B8]" : "text-[#6E6A86]"}`}>
                {d}
              </p>
            ))}
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-7" style={{ gridTemplateRows: `repeat(${celdas.length / 7}, minmax(112px, 1fr))` }}>
            {celdas.map((d, i) => {
              const fuera = !delMes(d);
              const lista = delDia(d);
              const finde = i % 7 > 4;
              return (
                <div
                  key={d}
                  onDoubleClick={() => crearEn(d)}
                  onClick={() => setSel(d)}
                  className={`group relative flex min-w-0 flex-col gap-0.5 p-1.5 ${i % 7 ? "border-l" : ""} ${i >= 7 ? "border-t" : ""} border-[#F0EEF8] ${finde || fuera ? "bg-[#FBFAFD]" : ""}`}
                >
                  <div className="flex items-center justify-between pb-0.5 pl-1.5">
                    <span
                      onClick={(x) => {
                        x.stopPropagation();
                        irA(d, "dia");
                      }}
                      title="Ver día"
                      className={`grid h-6 min-w-6 cursor-pointer place-items-center rounded-full px-1 text-[12.5px] tabular-nums hover:ring-1 hover:ring-[#D9D1FF] ${d === hoy ? "bg-[#3A0CE3] font-semibold text-white" : fuera ? "text-[#CFCCDC]" : d === sel ? "font-semibold text-[#3A0CE3]" : "font-medium text-[#4B4766]"}`}
                    >
                      {d.slice(8) === "01" ? `1 ${MESES[Number(d.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}` : Number(d.slice(8))}
                    </span>
                    <button
                      type="button"
                      onClick={(x) => {
                        x.stopPropagation();
                        crearEn(d);
                      }}
                      aria-label="Agregar evento"
                      className="grid size-6 place-items-center rounded-md text-[#A9A6B8] opacity-0 transition group-hover:opacity-100 hover:bg-[#F1EEFF] hover:text-[#3A0CE3] focus-visible:opacity-100"
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>
                  {lista.slice(0, 3).map((e) => {
                    const c = TIPO_EVENTO[tipoDe(e)];
                    const sigue = e.hasta > e.desde && d !== e.desde && dow(d) !== 0;
                    const abrir = (x: React.MouseEvent) => {
                      x.stopPropagation();
                      setAbierto(e);
                    };
                    return e.hora ? (
                      <button key={e.id} type="button" onClick={abrir} className={`flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-[3px] text-left text-[12px] hover:bg-[#F4F3FA] ${fuera ? "opacity-50" : ""}`}>
                        <span className="h-3 w-[3px] shrink-0 rounded-full" style={{ background: c.c }} />
                        <span className="truncate font-medium text-[#2B2745]">{e.titulo}</span>
                        <span className="ml-auto shrink-0 text-[11px] text-[#A9A6B8] tabular-nums">{e.hora}</span>
                      </button>
                    ) : (
                      <button key={e.id} type="button" onClick={abrir} className={`truncate rounded-md px-2 py-[3px] text-left text-[12px] font-medium ${fuera ? "opacity-50" : ""}`} style={{ background: c.soft, color: c.ink, boxShadow: `inset 3px 0 0 ${c.c}` }}>
                        {sigue ? "↳ " : ""}
                        {e.titulo}
                      </button>
                    );
                  })}
                  {lista.length > 3 && <span className="px-1.5 text-[11.5px] font-medium text-[#8D89A6]">+{lista.length - 3} más</span>}
                </div>
              );
            })}
          </div>
        </div>

        {/* Celular: la semana del día elegido y la agenda del mes */}
        <div className={vista === "mes" ? "md:hidden" : "hidden"}>
          <div className="mx-4 grid grid-cols-7 rounded-2xl bg-white p-1.5 ring-1 ring-[#E9E7F2]">
            {celdas.slice(semanaSel, semanaSel + 7).map((d, i) => (
              <button key={d} type="button" onClick={() => setSel(d)} className={`flex flex-col items-center gap-0.5 rounded-xl py-2 ${d === sel ? "bg-[#110C2E] text-white" : ""}`}>
                <span className={`text-[10.5px] font-medium uppercase ${d === sel ? "text-white/60" : "text-[#A9A6B8]"}`}>{DIAS[i]}</span>
                <span className={`text-[16px] font-semibold tabular-nums ${d === hoy && d !== sel ? "text-[#3A0CE3]" : ""}`}>{Number(d.slice(8))}</span>
                <span className="flex h-1.5 gap-0.5">
                  {delDia(d)
                    .slice(0, 3)
                    .map((e) => (
                      <span key={e.id} className="size-1.5 rounded-full" style={{ background: TIPO_EVENTO[tipoDe(e)].c }} />
                    ))}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
            {TIPOS.map((t) => {
              const off = ocultos.includes(t);
              return (
                <button key={t} type="button" aria-pressed={!off} onClick={() => alternar(t)} className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium ring-1 ring-[#E4E0F2] ${off ? "text-[#A9A6B8]" : "bg-white"}`}>
                  <span className="size-2 rounded-full" style={{ background: off ? "#D4D0E2" : TIPO_EVENTO[t].c }} />
                  {TIPO_EVENTO[t].texto}
                </button>
              );
            })}
          </div>
          <div className="px-4 pt-3 pb-10">
            {diasConEventos.length === 0 && <p className="border-t border-[#E9E7F2] py-8 text-center text-[14px] text-[#8D89A6]">Sin eventos este mes.</p>}
            {diasConEventos.map((d) => (
              <div key={d} className="flex gap-4 border-t border-[#E9E7F2] py-4">
                <div className="w-11 shrink-0 text-center">
                  <p className={`text-[22px] leading-none font-semibold tabular-nums ${d === hoy ? "text-[#3A0CE3]" : ""}`}>{Number(d.slice(8))}</p>
                  <p className="mt-1 text-[11px] text-[#A9A6B8] uppercase">{DIAS[dow(d)]}</p>
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  {delDia(d).map((e) => {
                    const p = propioDe(e);
                    return (
                      <button key={e.id} type="button" onClick={() => setAbierto(e)} className="block w-full rounded-xl bg-white px-3.5 py-2.5 text-left ring-1 ring-[#EEEDF5]" style={{ boxShadow: `inset 3px 0 0 ${TIPO_EVENTO[tipoDe(e)].c}` }}>
                        <p className="truncate text-[14px] font-semibold">{e.titulo}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-[#8D89A6]">
                          <span className="truncate">
                            {horario(e)}
                            {p?.lugar && ` · ${p.lugar}`}
                          </span>
                          {p?.avisadoAt && <Megaphone className="ml-auto size-3.5 shrink-0 text-emerald-600" aria-label="Socios avisados" />}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>

      {abierto && (
        <Hoja
          titulo="Evento"
          onCerrar={() => setAbierto(null)}
          pie={
            abiertoPropio ? (
              <div className="flex gap-2">
                <button type="button" onClick={() => borrar(abiertoPropio)} disabled={borrando} aria-label="Eliminar" className="grid size-11 place-items-center rounded-xl text-rose-600 ring-1 ring-[#F3E1E6] hover:bg-rose-50">
                  {borrando ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAbierto(null);
                    setEditor({ evento: abiertoPropio, fecha: abiertoPropio.fecha });
                  }}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-[14px] font-semibold ring-1 ring-[#E7E5F0] hover:bg-[#F7F6FB]"
                >
                  <Pencil className="size-4" />
                  Editar
                </button>
                {!abiertoPropio.avisadoAt && (
                  <button type="button" onClick={() => avisarASocios(abiertoPropio)} disabled={borrando} className="inline-flex h-11 flex-[1.4] items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#3A0CE3] px-4 text-[14px] font-semibold text-white hover:bg-[#3209C9] disabled:opacity-60">
                    {borrando ? <Loader2 className="size-4 animate-spin" /> : <Megaphone className="size-4" />}
                    Enviar WhatsApp
                  </button>
                )}
              </div>
            ) : undefined
          }
        >
          <Detalle e={abierto} propio={abiertoPropio} c={TIPO_EVENTO[tipoDe(abierto)]} />
        </Hoja>
      )}

      {editor && <EventoDialog evento={editor.evento} fechaInicial={editor.fecha} tipos={tipos} onCerrar={cerrarEditor} onGuardado={guardado} onTipoCreado={(n) => guardado(`Tipo "${n}" creado`)} />}
      {gestionando && (
        <Hoja titulo="Tipos de evento del comité" onCerrar={() => setGestionando(false)}>
          <GestionTipos
            tipos={tipos}
            uso={(clave) => propios.filter((p) => p.categoria === clave).length}
            usoFeriados={eventos.filter((e) => e.tipo === "FERIADO").length}
            onCambio={(m) => {
              refrescar();
              if (m) avisar(m);
            }}
          />
        </Hoja>
      )}
      {aviso && (
        <div role="status" className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-xl bg-[#110C2E] px-4 py-2.5 text-[13.5px] font-medium text-white shadow-xl">
          {aviso}
        </div>
      )}
    </div>
  );
}
