"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Bell, Loader2, MapPin, Repeat, Trash2, X } from "lucide-react";
import { eliminarEvento, guardarEvento, type ResultadoEvento } from "@/app/panel/calendario/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AVISOS, CATEGORIAS_EVENTO, REPETICIONES, type EventoPropio, type Repeticion } from "@/lib/calendario-comun";
import { cn } from "@/lib/utils";

const GRIS = "text-[#5B5970]";
const CAMPO = "h-11 rounded-xl border-[#E4E1F0] bg-white shadow-none";
const SELECT = "h-11 w-full rounded-xl border border-[#E4E1F0] bg-white px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** El color de cada categoría, el mismo que en la grilla del calendario. */
export const COLOR_CATEGORIA: Record<string, { chip: string; punto: string }> = {
  ASAMBLEA: { chip: "bg-[#E3F1E7] text-[#1E6B37]", punto: "bg-[#2E9A52]" },
  REUNION: { chip: "bg-[#E4ECFB] text-[#1D4CA8]", punto: "bg-[#3B6FE0]" },
  VISITA: { chip: "bg-[#E1F4F2] text-[#0D6A60]", punto: "bg-[#13968A]" },
  MANTENCION: { chip: "bg-[#EEF0F6] text-[#3F4A66]", punto: "bg-[#5C6886]" },
  PLAZO: { chip: "bg-[#FFF4D6] text-[#7A5600]", punto: "bg-[#D9A400]" },
  OTRO: { chip: "bg-[#F1F0F5] text-[#46435C]", punto: "bg-[#8F8CA3]" },
};

function Fila({ id, label, children }: { id?: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-4">
      <label htmlFor={id} className="text-[13px] font-semibold sm:pt-3">
        {label}
      </label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Crear o editar un evento del calendario. Con `evento` null, parte en `fechaInicial`. */
export function EventoDialog({ evento, fechaInicial, onCerrar }: { evento: EventoPropio | null; fechaInicial: string; onCerrar: () => void }) {
  const [resultado, enviar, pendiente] = useActionState<ResultadoEvento | null, FormData>(guardarEvento, null);
  const [borrando, iniciarBorrado] = useTransition();
  const [confirmaBorrar, setConfirmaBorrar] = useState(false);
  const editando = evento !== null;

  const [titulo, setTitulo] = useState(evento?.titulo ?? "");
  const [categoria, setCategoria] = useState(evento?.categoria ?? "REUNION");
  const [todoElDia, setTodoElDia] = useState(evento ? !evento.hora : false);
  const [fecha, setFecha] = useState(evento?.fecha ?? fechaInicial);
  const [hora, setHora] = useState(evento?.hora ?? "10:00");
  const [fechaFin, setFechaFin] = useState(evento?.fechaFin ?? fechaInicial);
  const [horaFin, setHoraFin] = useState(evento?.horaFin ?? "11:00");
  const [repetir, setRepetir] = useState<Repeticion>(evento?.repetir ?? "NO");

  useEffect(() => {
    if (resultado?.ok) {
      toast.success(editando ? "Evento actualizado" : "Evento creado");
      onCerrar();
    }
  }, [resultado, editando, onCerrar]);

  function borrar() {
    if (!evento) return;
    iniciarBorrado(async () => {
      const r = await eliminarEvento(evento.id);
      if (r.ok) {
        toast.success("Evento borrado");
        onCerrar();
      } else {
        toast.error(r.error);
        setConfirmaBorrar(false);
      }
    });
  }

  const finAntes = fechaFin < fecha || (!todoElDia && fechaFin === fecha && Boolean(hora && horaFin) && horaFin <= hora);

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent
        showCloseButton={false}
        className="top-auto bottom-0 left-0 flex max-h-[94dvh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none bg-white p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:max-h-[min(820px,92vh)] sm:w-[600px] sm:max-w-[calc(100vw-48px)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-0"
      >
        <form action={enviar} className="flex min-h-0 flex-1 flex-col">
          {editando && <input type="hidden" name="id" value={evento.id} />}
          <input type="hidden" name="categoria" value={categoria} />

          <div className="flex shrink-0 items-center gap-4 border-b border-[#F0EEF6] px-6 py-4">
            <DialogTitle className="min-w-0 flex-1 truncate text-lg font-semibold">{editando ? "Editar evento" : "Nuevo evento"}</DialogTitle>
            <DialogDescription className="sr-only">Evento del calendario del comité.</DialogDescription>
            <DialogClose aria-label="Cerrar" className="flex size-9 shrink-0 items-center justify-center rounded-lg text-[#5B5970] hover:bg-[#F4F3F9]">
              <X className="size-[18px]" />
            </DialogClose>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-6">
            <Input name="titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} aria-label="Nombre del evento" placeholder="Ej.: Asamblea ordinaria" maxLength={140} className={cn(CAMPO, "text-base font-semibold")} autoFocus required />

            <div role="radiogroup" aria-label="Categoría" className="flex flex-wrap gap-2">
              {CATEGORIAS_EVENTO.map((c) => {
                const on = c.valor === categoria;
                return (
                  <button key={c.valor} type="button" role="radio" aria-checked={on} onClick={() => setCategoria(c.valor)} className={cn("flex h-8 items-center gap-2 rounded-full px-4 text-[13px] font-semibold ring-1 transition-colors", on ? cn(COLOR_CATEGORIA[c.valor].chip, "ring-transparent") : "bg-white text-[#46435C] ring-[#E4E1F0] hover:bg-[#F7F5FF]")}>
                    <span aria-hidden className={cn("size-2 rounded-full", COLOR_CATEGORIA[c.valor].punto)} />
                    {c.texto}
                  </button>
                );
              })}
            </div>

            <label className="flex w-fit items-center gap-2 text-[13px] font-semibold">
              <input type="checkbox" name="todoElDia" checked={todoElDia} onChange={(e) => setTodoElDia(e.target.checked)} className="size-4 accent-[#3A0CE3]" />
              Todo el día
            </label>

            <Fila id="ev-fecha" label="Inicio">
              <div className={cn("grid gap-2", !todoElDia && "grid-cols-[minmax(0,1fr)_120px]")}>
                <Input
                  id="ev-fecha"
                  name="fecha"
                  type="date"
                  value={fecha}
                  onChange={(e) => {
                    const v = e.target.value;
                    // Al mover el inicio, el término se mueve con él.
                    if (fechaFin <= fecha || fechaFin < v) setFechaFin(v);
                    setFecha(v);
                  }}
                  className={CAMPO}
                  required
                />
                {!todoElDia && <Input name="hora" type="time" aria-label="Hora de inicio" value={hora} onChange={(e) => setHora(e.target.value)} className={CAMPO} required />}
              </div>
            </Fila>
            <Fila id="ev-fin" label="Término">
              <div className={cn("grid gap-2", !todoElDia && "grid-cols-[minmax(0,1fr)_120px]")}>
                <Input id="ev-fin" name="fechaFin" type="date" min={fecha} value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} className={cn(CAMPO, finAntes && "border-[#E5484D]")} />
                {!todoElDia && <Input name="horaFin" type="time" aria-label="Hora de término" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className={cn(CAMPO, finAntes && "border-[#E5484D]")} />}
              </div>
            </Fila>

            <Fila id="ev-repetir" label="Repetir">
              <div className={cn("grid gap-2", repetir !== "NO" && "sm:grid-cols-2")}>
                <div className="relative">
                  <Repeat className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8F8CA3]" aria-hidden />
                  <select id="ev-repetir" name="repetir" value={repetir} onChange={(e) => setRepetir(e.target.value as Repeticion)} className={cn(SELECT, "pl-9")}>
                    {REPETICIONES.map((r) => (
                      <option key={r.valor} value={r.valor}>
                        {r.texto}
                      </option>
                    ))}
                  </select>
                </div>
                {repetir !== "NO" && <Input name="repetirHasta" type="date" min={fecha} defaultValue={evento?.repetirHasta ?? ""} aria-label="Repetir hasta" title="Hasta (vacío: siempre)" className={CAMPO} />}
              </div>
            </Fila>

            <Fila id="ev-aviso" label="Aviso">
              <div className="relative">
                <Bell className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8F8CA3]" aria-hidden />
                <select id="ev-aviso" name="aviso" defaultValue={evento?.aviso ? String(evento.aviso) : ""} className={cn(SELECT, "pl-9")}>
                  {AVISOS.map((a) => (
                    <option key={a.valor} value={a.valor}>
                      {a.texto}
                    </option>
                  ))}
                </select>
              </div>
            </Fila>

            <Fila id="ev-lugar" label="Lugar">
              <div className="relative">
                <MapPin className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8F8CA3]" aria-hidden />
                <Input id="ev-lugar" name="lugar" defaultValue={evento?.lugar ?? ""} maxLength={160} className={cn(CAMPO, "pl-9")} />
              </div>
            </Fila>

            <Fila id="ev-desc" label="Detalle">
              <textarea id="ev-desc" name="descripcion" defaultValue={evento?.descripcion ?? ""} rows={3} maxLength={2000} className="w-full resize-none rounded-xl border border-[#E4E1F0] bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            </Fila>

            {resultado && !resultado.ok && (
              <p className="text-[13px] text-[#A32020]" role="alert">
                {resultado.error}
              </p>
            )}
          </div>

          <div className="shrink-0 border-t border-[#F0EEF6] bg-[#FAFAFD] px-6 py-4">
            {confirmaBorrar && evento ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 text-[13px] text-[#7A1A1A]">
                  <b>¿Borrar el evento?</b> {evento.repetir !== "NO" ? "Se borran todas sus repeticiones." : "No se puede deshacer."}
                </p>
                <Button type="button" variant="ghost" onClick={() => setConfirmaBorrar(false)} disabled={borrando} className="h-10 rounded-lg font-semibold text-[#46435C]">
                  No
                </Button>
                <Button type="button" onClick={borrar} disabled={borrando} className="h-10 rounded-lg bg-[#D92D20] px-4 font-semibold hover:bg-[#D92D20]/90">
                  {borrando ? <Loader2 className="animate-spin" /> : null}
                  Sí, borrar
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {editando ? (
                  <Button type="button" variant="ghost" onClick={() => setConfirmaBorrar(true)} disabled={borrando || pendiente} aria-label="Borrar evento" className="h-11 rounded-xl px-3 font-semibold text-[#A32020] hover:bg-[#FDF3F3] hover:text-[#A32020]">
                    <Trash2 className="size-4" />
                    <span className="hidden sm:inline">Borrar</span>
                  </Button>
                ) : null}
                {editando && evento.repetir !== "NO" ? <p className={cn("hidden min-w-0 flex-1 truncate text-xs sm:block", GRIS)}>Cambia todas las repeticiones</p> : <span className="flex-1" />}
                <Button type="button" variant="ghost" onClick={onCerrar} className="h-11 rounded-xl font-semibold text-[#46435C]">
                  Cancelar
                </Button>
                <Button type="submit" disabled={pendiente || borrando || !titulo.trim() || finAntes} className="h-11 rounded-xl px-5 font-semibold">
                  {pendiente ? <Loader2 className="animate-spin" /> : null}
                  {editando ? "Guardar" : "Crear evento"}
                </Button>
              </div>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
