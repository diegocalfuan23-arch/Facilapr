"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";
import { ChevronRight, Droplets, Pencil, List, Loader2, Map as MapIcon, MapPin, Navigation, Plus, RotateCcw, Search, Users, X } from "lucide-react";
import { quitarArranque, reactivarArranque, ubicarArranque } from "@/app/panel/arranques/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AgregarArranqueDialog, EditarArranqueDialog } from "@/components/panel/agregar-arranque-dialog";
import { AvatarSocio } from "@/components/panel/avatar-socio";
import { Paginador } from "@/components/panel/paginador";
import { useConfirmar } from "@/components/ui/confirmar";
import { linkRuta, type ArranqueDePersona, type PersonaConArranques, type Punto, type SiguienteNumero } from "@/lib/arranques-comun";
import { cn } from "@/lib/utils";

// Leaflet necesita `window`: los mapas se cargan solo en el navegador.
const cargando = (alto: number) => <div className="rounded-xl bg-[#EEF0F4]" style={{ height: alto }} aria-hidden />;
const MapaArranque = dynamic(() => import("@/components/panel/mapa-arranques").then((m) => m.MapaArranque), { ssr: false, loading: () => cargando(180) });
const MapaRed = dynamic(() => import("@/components/panel/mapa-arranques").then((m) => m.MapaRed), { ssr: false, loading: () => cargando(460) });

const SOMBRA = "shadow-[0_8px_24px_rgba(58,12,227,0.08)]";
const GRIS = "text-[#5B5970]";
const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const nombreArranque = (a: ArranqueDePersona) => (a.numero ? `N.º ${a.numero}` : "Sin número");
const activos = (p: PersonaConArranques) => p.arranques.filter((a) => a.activo);

/** Un arranque dentro del detalle de su socio: número, dirección, ubicación y quitarlo. */
function FilaArranque({ a, ocupado, onUbicar, onEditar, onQuitar, onReactivar }: { a: ArranqueDePersona; ocupado: boolean; onUbicar: (p: Punto) => void; onEditar: () => void; onQuitar: () => void; onReactivar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [temp, setTemp] = useState<Punto | null>(null);
  const punto = a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : undefined;

  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <span aria-hidden className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", a.activo ? "bg-[#E2F2FC] text-[#0A5F91]" : "bg-[#F1F0F5] text-[#8A8799]")}>
          <Droplets className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-sm font-semibold", !a.activo && "text-[#8A8799]")}>
            {nombreArranque(a)}
            {a.tipo === "USUARIO" && <span className={cn("font-normal", GRIS)}> · usuario</span>}
            {!a.activo && <span className="font-normal"> · de baja</span>}
          </span>
          <button type="button" onClick={() => setAbierto((v) => !v)} className={cn("flex items-center gap-1 truncate text-xs hover:underline", punto ? GRIS : "font-medium text-[#B86400]")}>
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            {a.direccion ?? (punto ? "Ubicado en el mapa" : "Sin ubicación")}
          </button>
        </span>
        <Button variant="ghost" size="icon" disabled={ocupado} aria-label={`Editar ${nombreArranque(a)}`} onClick={onEditar} className="size-8 rounded-lg text-[#8A8799]">
          <Pencil className="size-3.5" />
        </Button>
        {a.activo ? (
          <Button variant="ghost" size="icon" disabled={ocupado} aria-label={`Quitar ${nombreArranque(a)}`} onClick={onQuitar} className="size-8 rounded-lg text-[#8A8799] hover:bg-[#FDECEC] hover:text-[#A32020]">
            <X className="size-4" />
          </Button>
        ) : (
          <Button variant="ghost" size="sm" disabled={ocupado} onClick={onReactivar} className="h-8 rounded-lg px-2 text-xs font-semibold text-[#2A07A8]">
            <RotateCcw className="size-3.5" />
            Reactivar
          </Button>
        )}
      </div>
      {abierto && (
        <div className="mt-3">
          <MapaArranque punto={temp ?? punto} editable onElegir={setTemp} />
          <div className="mt-2 flex items-center justify-end gap-1.5">
            {temp ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => setTemp(null)} className="h-8 rounded-lg px-2.5 text-xs font-semibold">
                  Cancelar
                </Button>
                <Button
                  size="sm"
                  disabled={ocupado}
                  onClick={() => {
                    onUbicar(temp);
                    setTemp(null);
                  }}
                  className="h-8 rounded-lg px-3 text-xs font-semibold"
                >
                  Guardar ubicación
                </Button>
              </>
            ) : punto ? (
              <Button size="sm" className="h-8 rounded-lg px-2.5 text-xs font-semibold" render={<a href={linkRuta(punto)} target="_blank" rel="noreferrer" />}>
                <Navigation className="size-3.5" />
                Cómo llegar
              </Button>
            ) : (
              <span className={cn("text-xs", GRIS)}>Toca el mapa o usa tu ubicación.</span>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

/** El detalle de una persona: sus arranques, para agregar, quitar o ubicar. */
function Detalle({ p, ocupado, onAgregar, onEditar, onCerrar, ejecutar, quitar }: { p: PersonaConArranques; ocupado: boolean; onAgregar: () => void; onEditar: (a: ArranqueDePersona) => void; onCerrar: () => void; ejecutar: (accion: () => Promise<{ ok: true } | { ok: false; error: string }>, mensaje: string) => void; quitar: (a: ArranqueDePersona) => void }) {
  const n = activos(p).length;
  return (
    <div className="flex flex-col">
      <div className="flex items-start gap-3 border-b border-[#F0EEF6] p-5">
        <AvatarSocio id={p.arranques[0].id} nombre={p.nombre} className="size-11" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg leading-tight font-semibold">{p.nombre}</h2>
          <p className={cn("mt-0.5 text-[13px]", GRIS)}>{[p.rut, `${n} arranque${n === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Cerrar" onClick={onCerrar} className="size-9 rounded-lg lg:hidden">
          <X />
        </Button>
      </div>
      <section aria-label="Arranques" className="px-5 pt-2 pb-4">
        <ul className="divide-y divide-[#F3F1F8]">
          {p.arranques.map((a) => (
            <FilaArranque
              key={a.id}
              a={a}
              ocupado={ocupado}
              onUbicar={(punto) => ejecutar(() => ubicarArranque(a.id, punto), "Ubicación guardada")}
              onEditar={() => onEditar(a)}
              onQuitar={() => quitar(a)}
              onReactivar={() => ejecutar(() => reactivarArranque(a.id), "Arranque reactivado")}
            />
          ))}
        </ul>
        <Button variant="outline" onClick={onAgregar} disabled={ocupado} className="mt-2 h-10 w-full rounded-lg border-dashed border-[#D6D1EC] font-semibold text-[#2A07A8]">
          <Plus />
          Agregar arranque
        </Button>
      </section>
    </div>
  );
}

/** Los arranques del comité (desde el plan Estándar), agrupados por socio: cuántos tiene cada uno, agregarlos, quitarlos y ubicarlos. */
export function ArranquesVista({ personas, siguiente }: { personas: PersonaConArranques[]; siguiente: SiguienteNumero }) {
  const { confirmar, dialogo } = useConfirmar();
  const [ocupado, iniciar] = useTransition();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [movil, setMovil] = useState(false);
  const [vista, setVista] = useState<"lista" | "mapa">("lista");
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(15);
  const [agregando, setAgregando] = useState<PersonaConArranques | null>(null);
  const cerrarAgregar = useCallback(() => setAgregando(null), []);
  const [editando, setEditando] = useState<ArranqueDePersona | null>(null);
  const cerrarEditar = useCallback(() => setEditando(null), []);

  const nArranques = personas.reduce((s, p) => s + activos(p).length, 0);
  const nVarios = personas.filter((p) => activos(p).length > 1).length;
  const nUbicados = personas.reduce((s, p) => s + activos(p).filter((a) => a.lat !== null && a.lng !== null).length, 0);
  const nSinUbicar = nArranques - nUbicados;
  const cobertura = nArranques ? Math.round((nUbicados / nArranques) * 100) : 0;

  const t = sinTildes(q.trim());
  const visibles = personas.filter((p) => !t || sinTildes(`${p.nombre} ${p.rut ?? ""} ${p.arranques.map((a) => `${a.numero ?? ""} ${a.direccion ?? ""}`).join(" ")}`).includes(t));
  const totalPaginas = Math.max(1, Math.ceil(visibles.length / porPagina));
  const paginaActual = Math.min(pagina, totalPaginas);
  const enPagina = visibles.slice((paginaActual - 1) * porPagina, paginaActual * porPagina);
  const actual = personas.find((p) => p.clave === sel) ?? enPagina[0] ?? null;

  const enMapa = visibles.flatMap((p) => p.arranques.filter((a) => a.activo).map((a) => ({ id: a.id, clave: p.clave, nombre: nombreArranque(a), lat: a.lat, lng: a.lng, titular: p.nombre })));
  const sinPunto = enMapa.filter((a) => a.lat === null || a.lng === null).length;

  function ejecutar(accion: () => Promise<{ ok: true } | { ok: false; error: string }>, mensaje: string) {
    iniciar(async () => {
      const r = await accion();
      if (r.ok) toast.success(mensaje);
      else toast.error(r.error);
    });
  }

  async function quitar(a: ArranqueDePersona) {
    if (!(await confirmar({ titulo: `¿Quitar el arranque ${nombreArranque(a)}?`, descripcion: "Si ya tiene lecturas o boletas, queda de baja y se guarda su historial.", boton: "Quitar" }))) return;
    iniciar(async () => {
      const r = await quitarArranque(a.id);
      if (r.ok) toast.success(r.dadoDeBaja ? "Arranque dado de baja" : "Arranque quitado");
      else toast.error(r.error);
    });
  }

  const panel = (donde: "pc" | "movil") =>
    actual && <Detalle key={`${donde}-${actual.clave}`} p={actual} ocupado={ocupado} onAgregar={() => setAgregando(actual)} onEditar={setEditando} onCerrar={() => setMovil(false)} ejecutar={ejecutar} quitar={(a) => void quitar(a)} />;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Arranques</h1>
        <p className={cn("mt-0.5 text-[15px]", GRIS)}>
          Siguiente N.º libre: <span className="font-semibold text-foreground tabular-nums">{siguiente.SOCIO}</span>
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {(
          [
            ["Socios y usuarios", personas.length, Users],
            ["Arranques activos", nArranques, Droplets],
          ] as const
        ).map(([texto, valor, Icono]) => (
          <div key={texto} className={cn("rounded-2xl bg-card p-4 sm:p-5", SOMBRA)}>
            <div className="flex items-center justify-between">
              <p className={cn("text-[13px]", GRIS)}>{texto}</p>
              <Icono className="size-4 text-[#8A8799]" aria-hidden />
            </div>
            <p className="mt-1 text-[28px] leading-none font-semibold tabular-nums">{valor}</p>
            {texto === "Arranques activos" && <p className={cn("mt-2 text-xs", GRIS)}>{nVarios ? `${nVarios} socios con más de uno` : "Uno por socio"}</p>}
          </div>
        ))}
        <div className={cn("col-span-2 rounded-2xl bg-card p-4 sm:p-5", SOMBRA)}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className={cn("text-[13px]", GRIS)}>Ubicados en el mapa</p>
              <p className="mt-1 text-[28px] leading-none font-semibold tabular-nums">{cobertura}%</p>
            </div>
            {nSinUbicar > 0 && (
              <button type="button" onClick={() => setVista("mapa")} className="flex items-center gap-1 rounded-lg bg-[#FFF3E5] px-2.5 py-1.5 text-xs font-semibold text-[#8F4400] hover:bg-[#FFE9D1] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                <MapPin className="size-3.5" aria-hidden />
                {nSinUbicar} sin ubicar
              </button>
            )}
          </div>
          <div role="progressbar" aria-label="Arranques ubicados" aria-valuenow={nUbicados} aria-valuemin={0} aria-valuemax={nArranques} className="mt-3 h-2 overflow-hidden rounded-full bg-[#EEEBF7]">
            <span className="block h-full rounded-full bg-[#6B46F5]" style={{ width: `${Math.max(cobertura, nUbicados > 0 ? 1.5 : 0)}%` }} />
          </div>
          <p className={cn("mt-2 text-xs", GRIS)}>
            {nUbicados} de {nArranques} arranques activos
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className={cn("min-w-0 overflow-hidden rounded-2xl bg-card", SOMBRA)}>
          <div className="flex flex-col gap-3 border-b border-[#F0EEF6] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold">
                Socios <span className={cn("font-normal", GRIS)}>· {visibles.length}</span>
              </h2>
              <div role="radiogroup" aria-label="Vista" data-tour="arr-vista" className="flex rounded-lg bg-[#F4F3F9] p-0.5">
                {(
                  [
                    ["lista", "Lista", List],
                    ["mapa", "Mapa", MapIcon],
                  ] as const
                ).map(([v, texto, Icono]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={vista === v}
                    onClick={() => setVista(v)}
                    className={cn("flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none", vista === v ? "bg-white text-[#2A07A8] shadow-sm" : GRIS)}
                  >
                    <Icono className="size-3.5" aria-hidden />
                    {texto}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative min-w-0 sm:w-[300px]">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input aria-label="Buscar" value={q} onChange={(e) => {
                  setQ(e.target.value);
                  setPagina(1);
                }} placeholder="Nombre, RUT o N.º" className="h-9 rounded-lg border-[#E4E1F0] bg-white pl-9 shadow-none" />
            </div>
          </div>

          {vista === "mapa" ? (
            <>
              <MapaRed
                arranques={enMapa}
                sel={null}
                onElegir={(id) => {
                  const a = enMapa.find((x) => x.id === id);
                  if (a) setSel(a.clave);
                  setMovil(true);
                }}
              />
              {sinPunto > 0 && (
                <p className="flex items-center gap-2 border-t border-[#F0EEF6] bg-[#FFF9F1] px-4 py-2.5 text-[13px] text-[#7A3B00] sm:px-5">
                  <MapPin className="size-4 shrink-0" aria-hidden />
                  {sinPunto} sin ubicación
                </p>
              )}
            </>
          ) : visibles.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="font-semibold">{personas.length ? "Sin resultados" : "Aún no hay socios"}</p>
            </div>
          ) : (
            <ul className="divide-y divide-[#F3F1F8]">
              {enPagina.map((p) => {
                const elegido = actual?.clave === p.clave;
                const n = activos(p).length;
                return (
                  <li key={p.clave}>
                    <button
                      type="button"
                      onClick={() => {
                        setSel(p.clave);
                        setMovil(true);
                      }}
                      aria-current={elegido ? "true" : undefined}
                      className={cn("flex w-full items-center gap-4 px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-[#C4B7FA] focus-visible:outline-none focus-visible:ring-inset sm:px-5", elegido ? "bg-[#F5F3FE] shadow-[inset_3px_0_0_#3A0CE3]" : "hover:bg-[#FBFAFF]")}
                    >
                      <AvatarSocio id={p.arranques[0].id} nombre={p.nombre} className="size-9" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">{p.nombre}</span>
                        <span className={cn("block truncate text-[13px]", GRIS)}>{activos(p).map(nombreArranque).join(", ") || "Sin arranques activos"}</span>
                      </span>
                      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", n > 1 ? "bg-[#ECE8FD] text-[#2A07A8]" : "bg-[#F4F3F9] text-[#5B5970]")}>{n}</span>
                      <ChevronRight className="size-4 shrink-0 text-[#B4B2C4] lg:hidden" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {vista === "lista" && visibles.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[#F0EEF6] px-4 py-3 sm:px-5">
              <label className={cn("flex items-center gap-2 text-[13px]", GRIS)}>
                Por página
                <select
                  value={porPagina}
                  onChange={(e) => {
                    setPorPagina(Number(e.target.value));
                    setPagina(1);
                  }}
                  className="h-8 rounded-lg border border-[#E4E1F0] bg-white px-2 text-[13px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {[5, 15, 20].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <Paginador pagina={paginaActual} total={totalPaginas} onCambiar={setPagina} />
            </div>
          )}
        </div>

        {actual && <div className={cn("hidden overflow-hidden rounded-2xl bg-card lg:sticky lg:top-4 lg:block", SOMBRA)}>{panel("pc")}</div>}
      </div>

      {actual && movil && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Cerrar detalle" onClick={() => setMovil(false)} className="absolute inset-0 bg-[#15132B]/40" />
          <div className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-2xl bg-white">
            <span aria-hidden className="mx-auto mt-2 block h-1 w-10 rounded-full bg-[#DCD9E8]" />
            {panel("movil")}
          </div>
        </div>
      )}

      {ocupado && (
        <span className="sr-only" role="status">
          <Loader2 className="animate-spin" /> Guardando…
        </span>
      )}

      {agregando && <AgregarArranqueDialog key={agregando.clave} persona={agregando} siguiente={siguiente[agregando.arranques[0].tipo]} onCerrar={cerrarAgregar} />}
      {editando && <EditarArranqueDialog key={editando.id} arranque={editando} siguiente={siguiente[editando.tipo]} onCerrar={cerrarEditar} />}
      {dialogo}
    </div>
  );
}
