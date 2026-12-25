"use client";

import dynamic from "next/dynamic";
import { useActionState, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ArrowLeft, ArrowLeftRight, Check, ChevronLeft, ChevronRight, Gauge, Info, Loader2, Map as MapIcon, MapPin, Pencil, Plus, Search, Trash2, UserRound, X } from "lucide-react";
import { cambiarTitular, crearArranque, editarArranque, quitarArranque, ubicarArranque, type ResultadoArranques } from "@/app/panel/arranques/actions";
import { UbicarDialog } from "@/components/panel/ubicar-dialog";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useConfirmar } from "@/components/ui/confirmar";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { consultarArranques } from "@/app/panel/arranques/consulta-actions";
import { avisarCambio, INTERVALO_RAPIDO } from "@/lib/avisos-datos";
import { MOTIVOS_TRASPASO, SEGMENTOS_SSR, type ArranqueDePersona, type PersonaConArranques, type Punto, type SiguienteNumero } from "@/lib/arranques-comun";

// Leaflet necesita `window`: los mapas se cargan solo en el navegador.
const cargando = (alto: number) => <div className="rounded-xl bg-[#EEF3EA]" style={{ height: alto }} aria-hidden />;
const MapaArranque = dynamic(() => import("@/components/panel/mapa-arranques").then((m) => m.MapaArranque), { ssr: false, loading: () => cargando(140) });
const RedAgua = dynamic(() => import("@/components/panel/red-agua").then((m) => m.RedAgua), { ssr: false, loading: () => cargando(420) });

const CARD = "rounded-[22px] border border-white bg-white shadow-[0_1px_2px_rgba(17,12,46,0.04),0_12px_32px_-14px_rgba(58,12,227,0.14)]";
const CAMPO = "h-11 w-full min-w-0 rounded-xl border border-[#E7E5F0] bg-white px-3.5 text-[14px] outline-none focus:border-[#B9ACFF] focus:ring-4 focus:ring-[#3A0CE3]/10";
const LBL = "mb-1.5 block text-[13px] font-medium text-[#3F3B58]";
const POR = 12;
const TONO = ["bg-[#EEEAFF] text-[#3A0CE3]", "bg-emerald-50 text-emerald-700", "bg-sky-50 text-sky-700", "bg-amber-50 text-amber-700", "bg-rose-50 text-rose-700"];
const tono = (s: string) => TONO[s.charCodeAt(0) % TONO.length];
const inic = (n: string) =>
  n
    .split(" ")
    .filter(Boolean)
    .map((x) => x[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const num = (a: ArranqueDePersona) => a.numero ?? "—";
const tarifa = (a: ArranqueDePersona) => (a.uso === "COMERCIAL" ? "Comercial" : "Residencial");
const ubicado = (a: ArranqueDePersona) => a.lat !== null && a.lng !== null;
const primero = (n: string) => n.split(" ")[0];

/* ───────── Ficha del titular ───────── */
function Ficha({ p, ivaComite, ocupado, onAgregar, onEditar, onTransferir, onUbicar, onBuscarLugar, onCerrar }: { p: PersonaConArranques; ivaComite: boolean; ocupado: boolean; onAgregar: () => void; onEditar: (a: ArranqueDePersona) => void; onTransferir: (a: ArranqueDePersona) => void; onUbicar: (a: ArranqueDePersona, punto: Punto) => void; onBuscarLugar: (a: ArranqueDePersona) => void; onCerrar?: () => void }) {
  const [abierto, setAbierto] = useState<string | null>(p.arranques[0]?.id ?? null);
  const n = p.arranques.length;
  const socio = p.tipo === "SOCIO";
  const fichas: [string, string, boolean][] = [
    ["Condición", socio ? "Socio" : "Usuario", !socio],
    ["Voto", socio ? "Sí" : "No", !socio],
    ["IVA", ivaComite ? "Afecto" : "Exento", ivaComite],
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-[#F0EEF8] px-5 py-5">
        <div className="flex items-start gap-3">
          {onCerrar && (
            <button type="button" onClick={onCerrar} aria-label="Volver" className="-ml-1.5 grid size-9 shrink-0 place-items-center rounded-xl hover:bg-[#F3F2F8]">
              <ArrowLeft className="size-4" />
            </button>
          )}
          <span className={`grid size-12 shrink-0 place-items-center rounded-2xl text-[14px] font-bold ${tono(p.nombre)}`}>{inic(p.nombre)}</span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-medium text-[#8D89A6]">Titular</p>
            <h2 className="truncate text-[18px] font-semibold tracking-tight">{p.nombre}</h2>
            {p.rut && <p className="text-[13px] text-[#6E6A86] tabular-nums">{p.rut}</p>}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {fichas.map(([k, v, ambar]) => (
            <div key={k} className="rounded-xl bg-[#F7F6FB] px-2 py-2.5">
              <p className="text-[11.5px] text-[#8D89A6]">{k}</p>
              <p className={`text-[14px] font-semibold ${ambar ? "text-amber-700" : ""}`}>{v}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <div className="flex items-baseline justify-between">
          <p className="text-[14px] font-semibold">Sus arranques</p>
          <p className="text-[12.5px] text-[#8D89A6]">
            {n} {n === 1 ? "medidor" : "medidores"} · {n} {n === 1 ? "boleta" : "boletas"} al mes
          </p>
        </div>
        <ul className="mt-3 space-y-2">
          {p.arranques.map((a) => {
            const on = abierto === a.id;
            const punto = ubicado(a) ? { lat: a.lat as number, lng: a.lng as number } : undefined;
            return (
              <li key={a.id} className={`overflow-hidden rounded-2xl ring-1 transition ${on ? "ring-[#E3DEFA]" : "ring-[#EEEDF5]"}`}>
                <button type="button" onClick={() => setAbierto(on ? null : a.id)} aria-expanded={on} className={`flex w-full items-center gap-3 px-3.5 py-3 text-left ${on ? "bg-[#F8F6FF]" : "hover:bg-[#FAFAFD]"}`}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-[14px] font-bold text-[#3A0CE3] tabular-nums ring-1 ring-[#E3DEFA]">{num(a)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium">{a.direccion ?? "Sin dirección"}</span>
                    <span className="flex items-center gap-1.5 text-[12px] text-[#8D89A6]">
                      {tarifa(a)}
                      {!punto && (
                        <span className="inline-flex items-center gap-1 text-amber-700">
                          <MapPin className="size-3" />
                          Sin ubicar
                        </span>
                      )}
                    </span>
                  </span>
                  <ChevronRight className={`size-4 shrink-0 text-[#A9A6B8] transition ${on ? "rotate-90" : ""}`} />
                </button>
                {on && (
                  <div className="space-y-3 border-t border-[#F0EEF8] bg-white px-3.5 py-3.5">
                    <dl className="grid grid-cols-2 gap-y-2 text-[13px]">
                      <dt className="text-[#8D89A6]">Medidor</dt>
                      <dd className="text-right font-medium tabular-nums">{a.medidor ?? "—"}</dd>
                      <dt className="text-[#8D89A6]">Tarifa</dt>
                      <dd className="text-right font-medium">{tarifa(a)}</dd>
                      <dt className="text-[#8D89A6]">Sector</dt>
                      <dd className="text-right font-medium">{a.sector ?? "—"}</dd>
                    </dl>
                    <div className="relative overflow-hidden rounded-xl">
                      <MapaArranque punto={punto} editable={!punto && !ocupado} onElegir={(x) => onUbicar(a, x)} alto={140} />
                      {!punto && <span className="pointer-events-none absolute bottom-2 left-2 z-[500] rounded-lg bg-white/90 px-2 py-1 text-[11.5px] font-medium text-[#3F3B58] shadow-sm">Toca el mapa para ubicarlo</span>}
                    </div>
                    <button type="button" disabled={ocupado} onClick={() => onBuscarLugar(a)} className={`inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold disabled:opacity-60 ${punto ? "ring-1 ring-[#E7E5F0] hover:bg-[#F7F6FB]" : "bg-[#EEEAFF] text-[#3A0CE3] hover:bg-[#E4DEFF]"}`}>
                      {punto ? <MapPin className="size-3.5" /> : <Search className="size-3.5" />}
                      {punto ? "Cambiar ubicación" : "Buscar lugar"}
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => onEditar(a)} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold ring-1 ring-[#E7E5F0] hover:bg-[#F7F6FB]">
                        <Pencil className="size-3.5" />
                        Editar
                      </button>
                      <button type="button" onClick={() => onTransferir(a)} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold ring-1 ring-[#E7E5F0] hover:bg-[#F7F6FB]">
                        <ArrowLeftRight className="size-3.5" />
                        Cambiar titular
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={onAgregar} className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#D6D1EC] text-[13.5px] font-semibold text-[#3A0CE3] hover:bg-[#F8F6FF]">
          <Plus className="size-4" />
          Agregar otro arranque a {primero(p.nombre)}
        </button>
        <p className="mt-4 flex gap-2 text-[12.5px] leading-relaxed text-[#8D89A6]">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Un titular puede tener varios arranques, con una boleta por cada uno. En la asamblea sigue siendo un solo voto.
        </p>
      </div>
    </div>
  );
}

/* ───────── Modales ───────── */
function Modal({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: React.ReactNode }) {
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent
        showCloseButton={false}
        className="top-auto bottom-0 left-0 flex max-h-[92svh] w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-t-[24px] rounded-b-none bg-white p-0 text-[#15132B] sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[520px] sm:max-w-[520px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[24px] sm:p-0"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#F0EEF8] px-6 py-4">
          <DialogTitle className="text-[16px] font-semibold">{titulo}</DialogTitle>
          <DialogDescription className="sr-only">{titulo}</DialogDescription>
          <DialogClose aria-label="Cerrar" className="grid size-9 place-items-center rounded-xl hover:bg-[#F3F2F8]">
            <X className="size-4" />
          </DialogClose>
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Pie({ onCerrar, pendiente, listo, texto }: { onCerrar: () => void; pendiente: boolean; listo: boolean; texto: string }) {
  return (
    <div className="flex shrink-0 justify-end gap-2 border-t border-[#F0EEF8] px-6 py-4">
      <button type="button" onClick={onCerrar} className="h-11 rounded-xl px-4 text-[14px] font-semibold text-[#5E5A78] hover:bg-[#F3F2F8]">
        Cancelar
      </button>
      <button type="submit" disabled={pendiente || !listo} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#3A0CE3] px-5 text-[14px] font-semibold text-white hover:bg-[#3209C9] disabled:opacity-40">
        {pendiente ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
        {texto}
      </button>
    </div>
  );
}

const Fallo = ({ r }: { r: ResultadoArranques | null }) =>
  r && !r.ok ? (
    <p className="text-[13px] text-[#A32020]" role="alert">
      {r.error}
    </p>
  ) : null;

/** Cierra el modal y avisa cuando la acción sale bien. */
function useAlTerminar(r: ResultadoArranques | null, onListo: (mensaje: string) => void) {
  const avisado = useRef<ResultadoArranques | null>(null);
  useEffect(() => {
    if (r?.ok && avisado.current !== r) {
      avisado.current = r;
      onListo(r.mensaje ?? "Listo");
    }
  }, [r, onListo]);
}

type Elegido = { modo: "persona"; p: PersonaConArranques } | { modo: "nueva"; nombre: string; rut: string; tipo: "SOCIO" | "USUARIO" } | null;

/** Elegir el titular: alguien que ya está, o registrar a una persona nueva. */
function BuscarTitular({ personas, valor, onElegir, excluir }: { personas: PersonaConArranques[]; valor: Elegido; onElegir: (v: Elegido) => void; excluir?: string }) {
  const [q, setQ] = useState("");

  if (valor?.modo === "persona") {
    const p = valor.p;
    return (
      <div className="flex items-center gap-3 rounded-xl bg-[#F6F4FF] px-3 py-2.5 ring-1 ring-[#E3DEFA]">
        <input type="hidden" name="titularId" value={p.arranques[0].id} />
        <span className={`grid size-9 place-items-center rounded-lg text-[12px] font-bold ${tono(p.nombre)}`}>{inic(p.nombre)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-medium">{p.nombre}</span>
          <span className="text-[12px] text-[#8D89A6]">{[p.rut, p.tipo === "SOCIO" ? "Socio" : "Usuario no socio"].filter(Boolean).join(" · ")}</span>
        </span>
        <button type="button" onClick={() => onElegir(null)} className="text-[13px] font-semibold text-[#3A0CE3]">
          Cambiar
        </button>
      </div>
    );
  }

  if (valor?.modo === "nueva") {
    return (
      <div className="space-y-2 rounded-xl bg-[#F6F4FF] p-3 ring-1 ring-[#E3DEFA]">
        <input type="hidden" name="nuevoTipo" value={valor.tipo} />
        <input name="nuevoNombre" value={valor.nombre} onChange={(e) => onElegir({ ...valor, nombre: e.target.value })} placeholder="Nombre completo" aria-label="Nombre completo" maxLength={120} autoFocus className={CAMPO} />
        <div className="grid grid-cols-2 gap-2">
          <input name="nuevoRut" value={valor.rut} onChange={(e) => onElegir({ ...valor, rut: e.target.value })} placeholder="RUT" aria-label="RUT" maxLength={20} className={CAMPO} />
          <div className="grid grid-cols-2 rounded-xl bg-white p-1 ring-1 ring-[#E7E5F0]">
            {(
              [
                ["SOCIO", "Socio"],
                ["USUARIO", "Usuario"],
              ] as const
            ).map(([v, t]) => (
              <button key={v} type="button" onClick={() => onElegir({ ...valor, tipo: v })} className={`rounded-lg text-[13px] font-medium ${valor.tipo === v ? "bg-[#F1EEFF] text-[#3A0CE3]" : "text-[#6E6A86]"}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <button type="button" onClick={() => onElegir(null)} className="text-[13px] font-semibold text-[#3A0CE3]">
          Buscar entre los registrados
        </button>
      </div>
    );
  }

  const t = sinTildes(q.trim());
  const res = personas.filter((p) => p.clave !== excluir && (!t || sinTildes(`${p.nombre} ${p.rut ?? ""}`).includes(t))).slice(0, 4);
  return (
    <div>
      <div className="relative">
        <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#A9A6B8]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar socio por nombre o RUT" aria-label="Buscar titular" className={`${CAMPO} pl-10`} />
      </div>
      <ul className="mt-1.5 rounded-xl ring-1 ring-[#EEEDF5]">
        {res.map((p) => (
          <li key={p.clave}>
            <button type="button" onClick={() => onElegir({ modo: "persona", p })} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-[#F7F6FB]">
              <span className={`grid size-7 place-items-center rounded-lg text-[10.5px] font-bold ${tono(p.nombre)}`}>{inic(p.nombre)}</span>
              <span className="min-w-0 flex-1 truncate text-[13.5px]">{p.nombre}</span>
              <span className="text-[12px] text-[#A9A6B8] tabular-nums">{p.rut}</span>
            </button>
          </li>
        ))}
        <li className="border-t border-[#F3F2F8]">
          <button type="button" onClick={() => onElegir({ modo: "nueva", nombre: q.trim(), rut: "", tipo: "SOCIO" })} className="flex w-full items-center gap-2 px-3 py-2.5 text-[13px] font-semibold text-[#3A0CE3] hover:bg-[#F7F6FB]">
            <Plus className="size-3.5" />
            Registrar persona nueva
          </button>
        </li>
      </ul>
    </div>
  );
}

const titularListo = (v: Elegido) => v !== null && (v.modo === "persona" || v.nombre.trim().length > 0);

function Tarifa({ valor, onCambiar }: { valor: "RESIDENCIAL" | "COMERCIAL"; onCambiar: (v: "RESIDENCIAL" | "COMERCIAL") => void }) {
  return (
    <div>
      <span className={LBL}>Tarifa</span>
      <input type="hidden" name="uso" value={valor} />
      <div className="grid grid-cols-2 rounded-xl bg-[#F3F2F8] p-1">
        {(
          [
            ["RESIDENCIAL", "Residencial"],
            ["COMERCIAL", "Comercial"],
          ] as const
        ).map(([v, t]) => (
          <button key={v} type="button" onClick={() => onCambiar(v)} className={`h-9 rounded-lg text-[13px] font-medium ${valor === v ? "bg-white shadow-sm" : "text-[#6E6A86]"}`}>
            {t}
          </button>
        ))}
      </div>
    </div>
  );
}

function NuevoArranque({ personas, pre, siguiente, onCerrar, onListo }: { personas: PersonaConArranques[]; pre: PersonaConArranques | null; siguiente: SiguienteNumero; onCerrar: () => void; onListo: (m: string) => void }) {
  const [r, enviar, pendiente] = useActionState<ResultadoArranques | null, FormData>(crearArranque, null);
  const [titular, setTitular] = useState<Elegido>(pre ? { modo: "persona", p: pre } : null);
  const [uso, setUso] = useState<"RESIDENCIAL" | "COMERCIAL">("RESIDENCIAL");
  useAlTerminar(r, onListo);
  const tipo = titular?.modo === "persona" ? titular.p.tipo : titular?.modo === "nueva" ? titular.tipo : "SOCIO";

  return (
    <form action={enviar} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <div className="flex items-center gap-3 rounded-2xl bg-[#F7F6FB] px-4 py-3">
          <span className="grid size-11 place-items-center rounded-xl bg-white text-[16px] font-bold text-[#3A0CE3] tabular-nums ring-1 ring-[#E3DEFA]">{siguiente[tipo]}</span>
          <p className="text-[13px] text-[#6E6A86]">Número asignado automáticamente. Puedes cambiarlo al editar.</p>
        </div>
        <div>
          <span className={LBL}>Titular</span>
          <BuscarTitular personas={personas} valor={titular} onElegir={setTitular} />
          <p className="mt-1.5 text-[12px] text-[#8D89A6]">Si ya tiene arranques, este se suma a los suyos con su propia boleta.</p>
        </div>
        <label className="block">
          <span className={LBL}>Dirección</span>
          <input name="direccion" maxLength={200} placeholder="Ej.: Parcela 14, Camino a Maquehue" className={CAMPO} />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>
            <span className={LBL}>N.º de medidor</span>
            <input name="medidor" maxLength={40} placeholder="Ej.: MD-21080" className={CAMPO} />
          </label>
          <Tarifa valor={uso} onCambiar={setUso} />
        </div>
        <p className="flex gap-2 text-[12.5px] leading-relaxed text-[#8D89A6]">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          La ubicación se puede marcar después, en el mapa o en terreno con el celular del operador.
        </p>
        <Fallo r={r} />
      </div>
      <Pie onCerrar={onCerrar} pendiente={pendiente} listo={titularListo(titular)} texto="Crear arranque" />
    </form>
  );
}

function EditarArranque({ a, onCerrar, onListo, onQuitar }: { a: ArranqueDePersona; onCerrar: () => void; onListo: (m: string) => void; onQuitar: () => void }) {
  const [r, enviar, pendiente] = useActionState<ResultadoArranques | null, FormData>(editarArranque, null);
  const [uso, setUso] = useState(a.uso);
  useAlTerminar(r, onListo);

  return (
    <form action={enviar} className="flex min-h-0 flex-1 flex-col">
      <input type="hidden" name="id" value={a.id} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <label className="block">
          <span className={LBL}>N.º</span>
          <input name="numero" defaultValue={a.numero ?? ""} inputMode="numeric" maxLength={20} className={CAMPO} />
        </label>
        <label className="block">
          <span className={LBL}>Dirección</span>
          <input name="direccion" defaultValue={a.direccion ?? ""} maxLength={200} className={CAMPO} />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>
            <span className={LBL}>N.º de medidor</span>
            <input name="medidor" defaultValue={a.medidor ?? ""} maxLength={40} className={CAMPO} />
          </label>
          <Tarifa valor={uso} onCambiar={setUso} />
        </div>
        <Fallo r={r} />
        <button type="button" onClick={onQuitar} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#A32020] hover:underline">
          <Trash2 className="size-3.5" />
          Quitar arranque
        </button>
      </div>
      <Pie onCerrar={onCerrar} pendiente={pendiente} listo texto="Guardar" />
    </form>
  );
}

function Transferir({ a, dueno, personas, onCerrar, onListo }: { a: ArranqueDePersona; dueno: PersonaConArranques; personas: PersonaConArranques[]; onCerrar: () => void; onListo: (m: string) => void }) {
  const [r, enviar, pendiente] = useActionState<ResultadoArranques | null, FormData>(cambiarTitular, null);
  const [nuevo, setNuevo] = useState<Elegido>(null);
  const [motivo, setMotivo] = useState<string>(MOTIVOS_TRASPASO[0].valor);
  useAlTerminar(r, onListo);
  const nombreNuevo = nuevo?.modo === "persona" ? nuevo.p.nombre : nuevo?.modo === "nueva" && nuevo.nombre.trim() ? nuevo.nombre : "—";

  return (
    <form action={enviar} className="flex min-h-0 flex-1 flex-col">
      <input type="hidden" name="id" value={a.id} />
      <input type="hidden" name="motivo" value={motivo} />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <div className="flex items-center gap-3 text-[13.5px]">
          <div className="min-w-0 flex-1 rounded-xl bg-[#F7F6FB] px-3 py-2.5">
            <p className="text-[11.5px] text-[#8D89A6]">Titular actual</p>
            <p className="truncate font-medium">{dueno.nombre}</p>
          </div>
          <ArrowLeftRight className="size-4 shrink-0 text-[#A9A6B8]" />
          <div className="min-w-0 flex-1 rounded-xl bg-[#F6F4FF] px-3 py-2.5 ring-1 ring-[#E3DEFA]">
            <p className="text-[11.5px] text-[#8D89A6]">Nuevo titular</p>
            <p className="truncate font-medium">{nombreNuevo}</p>
          </div>
        </div>
        <div>
          <span className={LBL}>Nuevo titular</span>
          <BuscarTitular personas={personas} valor={nuevo} onElegir={setNuevo} excluir={dueno.clave} />
        </div>
        <div>
          <span className={LBL}>Motivo</span>
          <div className="flex flex-wrap gap-1.5">
            {MOTIVOS_TRASPASO.map((m) => (
              <button key={m.valor} type="button" onClick={() => setMotivo(m.valor)} className={`h-9 rounded-xl px-3 text-[13px] font-medium ring-1 ${motivo === m.valor ? "bg-[#F1EEFF] text-[#3A0CE3] ring-[#D9D1FF]" : "text-[#5E5A78] ring-[#E7E5F0]"}`}>
                {m.texto}
              </button>
            ))}
          </div>
        </div>
        <p className="rounded-xl bg-amber-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-900">Las boletas emitidas hasta hoy siguen a nombre de {primero(dueno.nombre)}. Desde la próxima, el arranque se cobra al nuevo titular.</p>
        <Fallo r={r} />
      </div>
      <Pie onCerrar={onCerrar} pendiente={pendiente} listo={titularListo(nuevo)} texto="Cambiar titular" />
    </form>
  );
}

/* ───────── Página ───────── */
type ModalAbierto = { tipo: "nuevo"; pre: PersonaConArranques | null } | { tipo: "editar"; a: ArranqueDePersona } | { tipo: "transferir"; a: ArranqueDePersona; dueno: PersonaConArranques } | null;

/** Los arranques del comité (desde el plan Estándar): cada titular con sus arranques, por arranque o en el mapa. */
export function ArranquesVista({ personas: iniciales, siguiente: siguienteInicial, ivaComite }: { personas: PersonaConArranques[]; siguiente: SiguienteNumero; ivaComite: boolean }) {
  const cliente = useQueryClient();
  // Parte con lo que trajo el servidor y se mantiene al día sola: cada pocos segundos y al volver a la pestaña.
  const { data } = useQuery({ queryKey: ["arranques"], queryFn: () => consultarArranques(), initialData: { personas: iniciales, siguiente: siguienteInicial }, refetchInterval: INTERVALO_RAPIDO });
  const { personas, siguiente } = data;
  const refrescar = useCallback(() => {
    void cliente.invalidateQueries({ queryKey: ["arranques"] });
    avisarCambio("arranques", "socios");
  }, [cliente]);
  const { confirmar, dialogo } = useConfirmar();
  const [ocupado, iniciar] = useTransition();
  const [vista, setVista] = useState<"titulares" | "arranques" | "mapa">("titulares");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [pag, setPag] = useState(0);
  const [movil, setMovil] = useState(false);
  const [modal, setModal] = useState<ModalAbierto>(null);
  const [ubicando, setUbicando] = useState<{ a: ArranqueDePersona; p: PersonaConArranques } | null>(null);
  const [aviso, setAviso] = useState("");
  const temporizador = useRef<ReturnType<typeof setTimeout>>(undefined);

  const avisar = useCallback((t: string) => {
    setAviso(t);
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setAviso(""), 2200);
  }, []);
  const cerrarModal = useCallback(() => setModal(null), []);
  const listo = useCallback(
    (m: string) => {
      setModal(null);
      refrescar();
      avisar(m);
    },
    [avisar, refrescar],
  );

  const todos = personas.flatMap((p) => p.arranques.map((a) => ({ a, p })));
  const nArr = todos.length;
  const varios = personas.filter((p) => p.arranques.length > 1).length;
  const nUbic = todos.filter(({ a }) => ubicado(a)).length;
  const nSocios = personas.filter((p) => p.tipo === "SOCIO").length;
  const nUsuarios = personas.length - nSocios;
  const seg = SEGMENTOS_SSR.find((s) => nArr <= s.hasta) ?? SEGMENTOS_SSR[2];
  const tope = Number.isFinite(seg.hasta) ? seg.hasta : nArr;

  const t = sinTildes(q.trim());
  const listaT = personas.filter((p) => !t || sinTildes(`${p.nombre} ${p.rut ?? ""}`).includes(t) || p.arranques.some((a) => a.numero === q.trim() || sinTildes(a.medidor ?? "") === t));
  const listaA = todos
    .filter(({ a, p }) => !t || sinTildes(`${p.nombre} ${a.direccion ?? ""} ${a.numero ?? ""} ${a.medidor ?? ""}`).includes(t))
    .sort((x, y) => (Number(x.a.numero) || Infinity) - (Number(y.a.numero) || Infinity));
  const total = vista === "titulares" ? listaT.length : listaA.length;
  const paginas = Math.max(1, Math.ceil(total / POR));
  const pagina = Math.min(pag, paginas - 1);
  const actual = personas.find((p) => p.clave === sel) ?? listaT[0] ?? personas[0] ?? null;

  const elegir = (clave: string) => {
    setSel(clave);
    if (window.innerWidth < 1024) setMovil(true);
  };

  function ubicar(a: ArranqueDePersona, punto: Punto) {
    iniciar(async () => {
      const r = await ubicarArranque(a.id, punto).catch(() => ({ ok: false as const, error: "No pudimos guardar. Revisa la conexión." }));
      if (r.ok) {
        setUbicando(null);
        refrescar();
      }
      avisar(r.ok ? (r.mensaje ?? "Arranque ubicado") : r.error);
    });
  }

  /** Dónde abrir el mapa de uno sin punto: junto a otro de su sector o, si no hay, a cualquiera del comité. */
  function cercaDe(a: ArranqueDePersona): Punto | undefined {
    const otros = todos.map((x) => x.a).filter((x) => x.id !== a.id && ubicado(x));
    const otro = (a.sector ? otros.find((x) => x.sector === a.sector) : undefined) ?? otros[0];
    return otro ? { lat: otro.lat as number, lng: otro.lng as number } : undefined;
  }

  async function quitar(a: ArranqueDePersona) {
    if (!(await confirmar({ titulo: `¿Quitar el arranque N.º ${num(a)}?`, descripcion: "Si ya tiene lecturas o boletas, queda de baja y se guarda su historial.", boton: "Quitar" }))) return;
    iniciar(async () => {
      const r = await quitarArranque(a.id);
      if (r.ok) {
        setModal(null);
        refrescar();
      }
      avisar(r.ok ? (r.mensaje ?? "Arranque quitado") : r.error);
    });
  }

  const ficha = (cerrar?: () => void) =>
    actual && (
      <Ficha
        key={actual.clave}
        p={actual}
        ivaComite={ivaComite}
        ocupado={ocupado}
        onCerrar={cerrar}
        onAgregar={() => setModal({ tipo: "nuevo", pre: actual })}
        onEditar={(a) => setModal({ tipo: "editar", a })}
        onTransferir={(a) => setModal({ tipo: "transferir", a, dueno: actual })}
        onUbicar={ubicar}
        onBuscarLugar={(a) => setUbicando({ a, p: actual })}
      />
    );

  return (
    <div className="text-[#15132B]">
      <div className="mx-auto max-w-[1320px]">
        {/* Título */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.02em] sm:text-[32px]">Arranques</h1>
            <p className="mt-0.5 text-[14.5px] text-[#6E6A86]">Cada titular puede tener varios arranques. Cada arranque tiene un solo titular.</p>
          </div>
          <button type="button" onClick={() => setModal({ tipo: "nuevo", pre: null })} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#3A0CE3] px-4 text-[14px] font-semibold text-white shadow-[0_10px_24px_-10px_rgba(58,12,227,0.7)] hover:bg-[#3209C9]">
            <Plus className="size-4" />
            Nuevo arranque
          </button>
        </div>

        {/* Cifras */}
        <section className={`${CARD} mt-6 grid grid-cols-2 overflow-hidden lg:grid-cols-4`}>
          <div className="min-w-0 px-5 py-4 sm:px-6">
            <p className="text-[13px] text-[#6E6A86]">Titulares</p>
            <p className="mt-1 text-[26px] font-semibold tabular-nums">{personas.length}</p>
            <p className="truncate text-[12.5px] text-[#8D89A6]">
              {nSocios} {nSocios === 1 ? "socio" : "socios"} · {nUsuarios} {nUsuarios === 1 ? "usuario no socio" : "usuarios no socios"}
            </p>
          </div>
          <div className="min-w-0 border-l border-[#F0EEF8] px-5 py-4 sm:px-6">
            <p className="text-[13px] text-[#6E6A86]">Arranques activos</p>
            <p className="mt-1 text-[26px] font-semibold tabular-nums">{nArr}</p>
            <p className="truncate text-[12.5px] text-[#8D89A6]">
              {varios} {varios === 1 ? "titular" : "titulares"} con más de uno · próximo N.º {siguiente.SOCIO}
            </p>
          </div>
          <div className="min-w-0 border-t border-[#F0EEF8] px-5 py-4 sm:px-6 lg:border-t-0 lg:border-l">
            <p className="text-[13px] text-[#6E6A86]">Segmento SSR</p>
            <p className="mt-1 text-[26px] font-semibold">{seg.nombre}</p>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#EEEDF5]">
              <span className="block h-full rounded-full bg-[#3A0CE3]" style={{ width: `${tope ? Math.min(100, (nArr / tope) * 100) : 0}%` }} />
            </div>
            <p className="mt-1 truncate text-[12.5px] text-[#8D89A6]">
              {nArr} de {tope} arranques
            </p>
          </div>
          <div className="min-w-0 border-t border-l border-[#F0EEF8] px-5 py-4 sm:px-6 lg:border-t-0">
            <p className="text-[13px] text-[#6E6A86]">Ubicados en el mapa</p>
            <p className="mt-1 text-[26px] font-semibold tabular-nums">
              {nUbic}
              <span className="text-[16px] font-normal text-[#A9A6B8]"> / {nArr}</span>
            </p>
            {nArr > nUbic && (
              <button
                type="button"
                onClick={() => {
                  setVista("arranques");
                  setPag(0);
                }}
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-amber-700"
              >
                <MapPin className="size-3.5" />
                {nArr - nUbic} por ubicar
              </button>
            )}
          </div>
        </section>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[1fr_380px]">
          {/* Listado */}
          <section className={`${CARD} min-w-0 overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0EEF8] px-4 py-3.5 sm:px-5">
              <div role="tablist" aria-label="Vista" data-tour="arr-vista" className="flex rounded-xl bg-[#F3F2F8] p-1">
                {(
                  [
                    ["titulares", "Por titular", UserRound],
                    ["arranques", "Por arranque", Gauge],
                    ["mapa", "Mapa", MapIcon],
                  ] as const
                ).map(([k, texto, I]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={vista === k}
                    onClick={() => {
                      setVista(k);
                      setPag(0);
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition ${vista === k ? "bg-white shadow-sm" : "text-[#6E6A86] hover:text-[#16132B]"}`}
                  >
                    <I className="size-3.5" />
                    {texto}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-[280px]">
                <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#A9A6B8]" />
                <input
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPag(0);
                  }}
                  placeholder="Nombre, RUT, N.º o medidor"
                  aria-label="Buscar"
                  className="h-10 w-full rounded-xl bg-[#F6F5FA] pr-3 pl-10 text-[14px] outline-none focus:ring-2 focus:ring-[#3A0CE3]/15"
                />
              </div>
            </div>

            {vista === "titulares" &&
              (listaT.length === 0 ? (
                <p className="px-6 py-14 text-center font-semibold">{personas.length ? "Sin resultados" : "Aún no hay arranques"}</p>
              ) : (
                <ul>
                  {listaT.slice(pagina * POR, (pagina + 1) * POR).map((p) => {
                    const on = actual?.clave === p.clave;
                    return (
                      <li key={p.clave}>
                        <button type="button" onClick={() => elegir(p.clave)} aria-current={on ? "true" : undefined} className={`relative flex w-full items-center gap-3.5 border-b border-[#F4F3F9] px-4 py-3 text-left sm:px-5 ${on ? "bg-[#F6F4FF]" : "hover:bg-[#FAFAFD]"}`}>
                          {on && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-[#3A0CE3]" />}
                          <span className={`grid size-10 shrink-0 place-items-center rounded-xl text-[12.5px] font-bold ${tono(p.nombre)}`}>{inic(p.nombre)}</span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-[14.5px] font-medium">{p.nombre}</span>
                              {p.tipo === "USUARIO" && <span className="shrink-0 rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700">Usuario no socio</span>}
                            </span>
                            {p.rut && <span className="block text-[12.5px] text-[#8D89A6] tabular-nums">{p.rut}</span>}
                          </span>
                          <span className="hidden max-w-[45%] flex-wrap justify-end gap-1.5 sm:flex">
                            {p.arranques.map((a) => (
                              <span key={a.id} className="inline-flex items-center gap-1 rounded-lg bg-[#F6F5FA] px-2 py-1 text-[12px] ring-1 ring-[#EEEDF5]">
                                <span className="font-semibold text-[#3A0CE3] tabular-nums">N.º {num(a)}</span>
                                {a.sector && <span className="max-w-[120px] truncate text-[#6E6A86]">{a.sector}</span>}
                              </span>
                            ))}
                          </span>
                          <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-bold sm:hidden ${p.arranques.length > 1 ? "bg-[#3A0CE3] text-white" : "bg-[#F3F2F8] text-[#5E5A78]"}`}>{p.arranques.length}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ))}

            {vista === "arranques" && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#F0EEF8] text-[12px] text-[#8D89A6]">
                      <th className="px-5 py-2.5 font-medium">N.º</th>
                      <th className="py-2.5 font-medium">Dirección</th>
                      <th className="py-2.5 font-medium">Titular</th>
                      <th className="py-2.5 font-medium">Tarifa</th>
                      <th className="py-2.5 pr-5 font-medium">Mapa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listaA.slice(pagina * POR, (pagina + 1) * POR).map(({ a, p }) => (
                      <tr key={a.id} onClick={() => elegir(p.clave)} className={`cursor-pointer border-b border-[#F4F3F9] ${actual?.clave === p.clave ? "bg-[#F6F4FF]" : "hover:bg-[#FAFAFD]"}`}>
                        <td className="px-5 py-3 font-semibold text-[#3A0CE3] tabular-nums">{num(a)}</td>
                        <td className="py-3">
                          <span className="block max-w-[220px] truncate font-medium">{a.direccion ?? "Sin dirección"}</span>
                          {a.medidor && <span className="text-[12px] text-[#A9A6B8] tabular-nums">{a.medidor}</span>}
                        </td>
                        <td className="py-3">
                          <span className="flex items-center gap-2">
                            <span className={`grid size-7 place-items-center rounded-lg text-[10.5px] font-bold ${tono(p.nombre)}`}>{inic(p.nombre)}</span>
                            <span className="max-w-[180px] truncate">{p.nombre}</span>
                          </span>
                        </td>
                        <td className="py-3">
                          <span className={`rounded-md px-2 py-0.5 text-[12px] font-medium ${a.uso === "COMERCIAL" ? "bg-sky-50 text-sky-700" : "bg-[#F3F2F8] text-[#5E5A78]"}`}>{tarifa(a)}</span>
                        </td>
                        <td className="py-3 pr-5">
                          {ubicado(a) ? (
                            <span className="inline-flex items-center gap-1 text-[12.5px] text-emerald-700">
                              <Check className="size-3.5" />
                              Ubicado
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setUbicando({ a, p });
                              }}
                              className="-mx-2 inline-flex h-8 items-center gap-1 rounded-lg px-2 text-[12.5px] font-medium text-amber-700 hover:bg-amber-50"
                            >
                              <MapPin className="size-3.5" />
                              Ubicar
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {vista === "mapa" && (
              <div className="p-4 sm:p-5">
                <RedAgua arranques={todos.map(({ a, p }) => ({ id: a.id, nombre: `N.º ${num(a)}`, lat: a.lat, lng: a.lng, titular: p.nombre }))} onElegir={(id) => elegir(todos.find(({ a }) => a.id === id)?.p.clave ?? "")} />
                <p className="mt-3 text-[13px] text-[#8D89A6]">
                  {nUbic} de {nArr} arranques ubicados. Ubica los demás desde la ficha de cada titular o en terreno con el celular del operador.
                </p>
              </div>
            )}

            {vista !== "mapa" && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 text-[13px] text-[#6E6A86] sm:px-5">
                <span className="tabular-nums">
                  {total ? pagina * POR + 1 : 0}–{Math.min(total, (pagina + 1) * POR)} de {total}
                </span>
                <div className="flex items-center gap-1">
                  <button type="button" disabled={pagina === 0} onClick={() => setPag(pagina - 1)} aria-label="Anterior" className="grid size-9 place-items-center rounded-lg ring-1 ring-[#E7E5F0] disabled:opacity-40">
                    <ChevronLeft className="size-4" />
                  </button>
                  <span className="px-2 tabular-nums">
                    {pagina + 1} / {paginas}
                  </span>
                  <button type="button" disabled={pagina >= paginas - 1} onClick={() => setPag(pagina + 1)} aria-label="Siguiente" className="grid size-9 place-items-center rounded-lg ring-1 ring-[#E7E5F0] disabled:opacity-40">
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Ficha en PC */}
          {actual && <aside className={`${CARD} hidden min-w-0 overflow-hidden lg:sticky lg:top-4 lg:block lg:max-h-[calc(100svh-5.5rem)] lg:self-start`}>{ficha()}</aside>}
        </div>
      </div>

      {/* Ficha en celular */}
      {actual && movil && <div className="fixed inset-0 z-40 bg-white lg:hidden">{ficha(() => setMovil(false))}</div>}

      {modal?.tipo === "nuevo" && (
        <Modal titulo="Nuevo arranque" onCerrar={cerrarModal}>
          <NuevoArranque personas={personas} pre={modal.pre} siguiente={siguiente} onCerrar={cerrarModal} onListo={listo} />
        </Modal>
      )}
      {modal?.tipo === "editar" && (
        <Modal titulo={`Editar arranque N.º ${num(modal.a)}`} onCerrar={cerrarModal}>
          <EditarArranque a={modal.a} onCerrar={cerrarModal} onListo={listo} onQuitar={() => void quitar(modal.a)} />
        </Modal>
      )}
      {modal?.tipo === "transferir" && (
        <Modal titulo={`Cambiar titular del arranque N.º ${num(modal.a)}`} onCerrar={cerrarModal}>
          <Transferir a={modal.a} dueno={modal.dueno} personas={personas} onCerrar={cerrarModal} onListo={listo} />
        </Modal>
      )}
      {ubicando && (
        <UbicarDialog
          titulo={`Ubicar arranque N.º ${num(ubicando.a)} · ${ubicando.p.nombre}`}
          socio={{ id: ubicando.a.id, nombre: ubicando.p.nombre, punto: ubicado(ubicando.a) ? { lat: ubicando.a.lat as number, lng: ubicando.a.lng as number } : undefined }}
          cerca={cercaDe(ubicando.a)}
          onCerrar={() => setUbicando(null)}
          onGuardar={(x) => ubicar(ubicando.a, { lat: x.lat, lng: x.lng })}
        />
      )}
      {dialogo}

      {aviso && (
        <div role="status" className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-xl bg-[#110C2E] px-4 py-2.5 text-[13.5px] font-medium text-white shadow-xl">
          {aviso}
        </div>
      )}
    </div>
  );
}
