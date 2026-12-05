"use client";

import { useActionState, useEffect, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { guardarEvento, type ResultadoEvento } from "@/app/panel/calendario/actions";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AVISOS_SOCIOS, CATEGORIAS_EVENTO, REPETICIONES, type AvisoSocios, type EventoPropio, type Repeticion } from "@/lib/calendario-comun";

/** Los tipos de evento con su color: las categorías de los eventos propios, más los feriados. */
export const TIPO_EVENTO: Record<string, { texto: string; c: string; soft: string; ink: string }> = {
  ASAMBLEA: { texto: "Asamblea", c: "#10B981", soft: "#ECFDF5", ink: "#065F46" },
  REUNION: { texto: "Reunión", c: "#3A0CE3", soft: "#F1EEFF", ink: "#2A07A8" },
  VISITA: { texto: "Visita", c: "#0EA5E9", soft: "#F0F9FF", ink: "#075985" },
  MANTENCION: { texto: "Mantención", c: "#64748B", soft: "#F1F5F9", ink: "#334155" },
  PLAZO: { texto: "Plazo o trámite", c: "#F59E0B", soft: "#FFFBEB", ink: "#92400E" },
  OTRO: { texto: "Otro", c: "#A9A6B8", soft: "#F6F5FA", ink: "#4B4766" },
  FERIADO: { texto: "Feriado", c: "#F43F5E", soft: "#FFF1F2", ink: "#9F1239" },
};

const DIA = 86_400_000;
const aUtc = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return Date.UTC(a, m - 1, d);
};
const sumarDias = (iso: string, n: number) => new Date(aUtc(iso) + n * DIA).toISOString().slice(0, 10);

/** Panel lateral (abajo en el celular) para el detalle y el formulario de un evento. */
export function Hoja({ titulo, onCerrar, children, pie }: { titulo: string; onCerrar: () => void; children: React.ReactNode; pie?: React.ReactNode }) {
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent
        showCloseButton={false}
        className="top-auto right-0 bottom-0 left-0 flex max-h-[92svh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-t-[24px] rounded-b-none bg-white p-0 shadow-[0_-20px_60px_-20px_rgba(17,12,46,0.35)] sm:top-3 sm:right-3 sm:bottom-3 sm:left-auto sm:max-h-none sm:w-[440px] sm:max-w-[440px] sm:rounded-[24px]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#F0EEF8] px-6 py-4">
          <DialogTitle className="text-[15px] font-semibold">{titulo}</DialogTitle>
          <DialogDescription className="sr-only">{titulo}</DialogDescription>
          <DialogClose aria-label="Cerrar" className="grid size-9 place-items-center rounded-xl text-[#5E5A78] hover:bg-[#F3F2F8]">
            <X className="size-4" />
          </DialogClose>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {pie && <div className="shrink-0 border-t border-[#F0EEF8] px-6 py-4">{pie}</div>}
      </DialogContent>
    </Dialog>
  );
}

const CAMPO = "h-11 w-full min-w-0 rounded-xl bg-[#F6F5FA] px-3.5 text-[14px] outline-none ring-1 ring-transparent transition focus:bg-white focus:ring-[#B9ACFF]";
const ETIQUETA = "mb-1.5 block text-[12.5px] font-medium text-[#6E6A86]";

/** Crear o editar un evento del calendario. Con `evento` null, parte en `fechaInicial`. */
export function EventoDialog({ evento, fechaInicial, onCerrar, onGuardado }: { evento: EventoPropio | null; fechaInicial: string; onCerrar: () => void; onGuardado: (mensaje: string) => void }) {
  const [resultado, enviar, pendiente] = useActionState<ResultadoEvento | null, FormData>(guardarEvento, null);
  const editando = evento !== null;

  const [titulo, setTitulo] = useState(evento?.titulo ?? "");
  const [categoria, setCategoria] = useState(evento?.categoria ?? "REUNION");
  const [todoElDia, setTodoElDia] = useState(evento ? !evento.hora : false);
  const [fecha, setFecha] = useState(evento?.fecha ?? fechaInicial);
  const [hora, setHora] = useState(evento?.hora ?? "10:00");
  const [horaFin, setHoraFin] = useState(evento?.horaFin ?? "11:00");
  const [repetir, setRepetir] = useState<Repeticion>(evento?.repetir ?? "NO");
  const [avisar, setAvisar] = useState(Boolean(evento?.avisoSocios));
  const [cuando, setCuando] = useState<AvisoSocios>(evento?.avisoSocios ?? "AL_CREAR");

  // Un evento de varios días conserva su duración al cambiarle la fecha.
  const dias = evento ? Math.round((aUtc(evento.fechaFin) - aUtc(evento.fecha)) / DIA) : 0;
  const fechaFin = sumarDias(fecha, dias);
  const repeticiones = REPETICIONES.filter((r) => r.valor !== "DIARIA" || evento?.repetir === "DIARIA");

  useEffect(() => {
    if (resultado?.ok) {
      onGuardado(resultado.mensaje ?? (editando ? "Evento actualizado" : "Evento guardado"));
      onCerrar();
    }
  }, [resultado, editando, onCerrar, onGuardado]);

  const finAntes = !todoElDia && dias === 0 && Boolean(hora && horaFin) && horaFin <= hora;

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent
        showCloseButton={false}
        className="top-auto right-0 bottom-0 left-0 flex max-h-[92svh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-t-[24px] rounded-b-none bg-white p-0 shadow-[0_-20px_60px_-20px_rgba(17,12,46,0.35)] sm:top-3 sm:right-3 sm:bottom-3 sm:left-auto sm:max-h-none sm:w-[440px] sm:max-w-[440px] sm:rounded-[24px]"
      >
        <form action={enviar} className="flex min-h-0 flex-1 flex-col">
          {editando && <input type="hidden" name="id" value={evento.id} />}
          <input type="hidden" name="categoria" value={categoria} />
          <input type="hidden" name="fechaFin" value={fechaFin} />
          {avisar && <input type="hidden" name="avisoSocios" value={cuando} />}
          {evento?.repetirHasta && repetir !== "NO" && <input type="hidden" name="repetirHasta" value={evento.repetirHasta} />}

          <div className="flex shrink-0 items-center justify-between border-b border-[#F0EEF8] px-6 py-4">
            <DialogTitle className="text-[15px] font-semibold">{editando ? "Editar evento" : "Nuevo evento"}</DialogTitle>
            <DialogDescription className="sr-only">Evento del calendario del comité.</DialogDescription>
            <DialogClose aria-label="Cerrar" className="grid size-9 place-items-center rounded-xl text-[#5E5A78] hover:bg-[#F3F2F8]">
              <X className="size-4" />
            </DialogClose>
          </div>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            <input
              name="titulo"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Nombre del evento"
              aria-label="Nombre del evento"
              maxLength={140}
              required
              autoFocus
              className="w-full text-[22px] font-semibold tracking-tight outline-none placeholder:text-[#C9C6D8]"
            />

            <div>
              <span className={ETIQUETA}>Tipo</span>
              <div role="radiogroup" aria-label="Tipo" className="grid grid-cols-3 gap-1.5">
                {CATEGORIAS_EVENTO.map(({ valor }) => {
                  const c = TIPO_EVENTO[valor];
                  const on = categoria === valor;
                  return (
                    <button
                      key={valor}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setCategoria(valor)}
                      className="flex h-10 items-center gap-2 rounded-xl px-2.5 text-left text-[13px] font-medium transition"
                      style={on ? { background: c.soft, color: c.ink, boxShadow: `inset 0 0 0 1.5px ${c.c}` } : { boxShadow: "inset 0 0 0 1px #ECEAF4", color: "#5E5A78" }}
                    >
                      <span className="size-2 shrink-0 rounded-full" style={{ background: c.c }} />
                      <span className="truncate">{valor === "PLAZO" ? "Plazo" : c.texto}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className={ETIQUETA}>Cuándo</span>
              <input type="date" name="fecha" value={fecha} onChange={(e) => setFecha(e.target.value)} aria-label="Fecha" required className={CAMPO} />
              <div className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 ${todoElDia ? "pointer-events-none opacity-35" : ""}`}>
                <input type="time" name={todoElDia ? undefined : "hora"} value={hora} onChange={(e) => setHora(e.target.value)} aria-label="Inicio" className={CAMPO} />
                <span className="text-[13px] text-[#A9A6B8]">a</span>
                <input type="time" name={todoElDia ? undefined : "horaFin"} value={horaFin} onChange={(e) => setHoraFin(e.target.value)} aria-label="Término" className={`${CAMPO} ${finAntes ? "ring-[#E5484D]" : ""}`} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[13.5px]">
                  <input type="checkbox" name="todoElDia" checked={todoElDia} onChange={(e) => setTodoElDia(e.target.checked)} className="size-4 accent-[#3A0CE3]" />
                  Todo el día
                </label>
                <select name="repetir" value={repetir} onChange={(e) => setRepetir(e.target.value as Repeticion)} aria-label="Repetir" className="h-9 rounded-lg bg-transparent px-2 text-[13.5px] text-[#3F3B58] outline-none hover:bg-[#F6F5FA]">
                  {repeticiones.map((r) => (
                    <option key={r.valor} value={r.valor}>
                      {r.texto}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="block">
              <span className={ETIQUETA}>Lugar</span>
              <input name="lugar" defaultValue={evento?.lugar ?? ""} maxLength={160} placeholder="Ej.: Sede social" className={CAMPO} />
            </label>
            <label className="block">
              <span className={ETIQUETA}>Detalle</span>
              <textarea name="descripcion" defaultValue={evento?.descripcion ?? ""} rows={3} maxLength={2000} placeholder="Tabla, materiales, responsables…" className={`${CAMPO} h-auto resize-none py-3 leading-relaxed`} />
            </label>

            <div className={`rounded-2xl p-4 transition ${avisar ? "bg-[#F4F1FF]" : "bg-[#F7F6FB]"}`}>
              <label className="flex cursor-pointer items-start gap-3">
                <input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} className="mt-0.5 size-4 accent-[#3A0CE3]" />
                <span>
                  <span className="block text-[14px] font-medium">Avisar a los socios por WhatsApp</span>
                  <span className="block text-[12.5px] text-[#8D89A6]">Descuenta de la cuota mensual de plantillas.</span>
                </span>
              </label>
              {avisar && (
                <div role="radiogroup" aria-label="Cuándo avisar" className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-white p-1 ring-1 ring-[#E3DEFA]">
                  {AVISOS_SOCIOS.map((a) => (
                    <button key={a.valor} type="button" role="radio" aria-checked={cuando === a.valor} onClick={() => setCuando(a.valor)} className={`h-8 rounded-lg text-[12.5px] font-medium ${cuando === a.valor ? "bg-[#3A0CE3] text-white" : "text-[#5E5A78]"}`}>
                      {a.texto}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {resultado && !resultado.ok && (
              <p className="text-[13px] text-[#A32020]" role="alert">
                {resultado.error}
              </p>
            )}
          </div>

          <div className="flex shrink-0 gap-2 border-t border-[#F0EEF8] bg-white px-6 py-4">
            <button type="button" onClick={onCerrar} className="h-11 flex-1 rounded-xl text-[14px] font-semibold text-[#5E5A78] ring-1 ring-[#E7E5F0] hover:bg-[#F7F6FB]">
              Cancelar
            </button>
            <button type="submit" disabled={pendiente || !titulo.trim() || finAntes} className="inline-flex h-11 flex-[2] items-center justify-center gap-2 rounded-xl bg-[#3A0CE3] text-[14px] font-semibold text-white hover:bg-[#3209C9] disabled:opacity-50">
              {pendiente ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              Guardar evento
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
