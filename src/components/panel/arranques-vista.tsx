"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertTriangle, ChevronRight, Droplet, Droplets, List, Loader2, Map as MapIcon, MapPin, Navigation, Pencil, Plus, Search, Trash2, TriangleAlert, UserPlus, Users, X } from "lucide-react";
import { asignarTitular, eliminarArranque, ubicarArranque } from "@/app/panel/arranques/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArranqueDialog } from "@/components/panel/arranque-dialog";
import { ElegirTitularDialog } from "@/components/panel/elegir-titular-dialog";
import { AvatarSocio } from "@/components/panel/avatar-socio";
import { NuevoArranqueDialog } from "@/components/panel/nuevo-arranque-dialog";
import { useConfirmar } from "@/components/ui/confirmar";
import { linkRuta, type ArranqueFila, type Punto, type SocioAsignable } from "@/lib/arranques-comun";
import { cn } from "@/lib/utils";

// Leaflet necesita `window`: los mapas se cargan solo en el navegador.
const cargando = (alto: number) => <div className="rounded-xl bg-[#EEF0F4]" style={{ height: alto }} aria-hidden />;
const MapaArranque = dynamic(() => import("@/components/panel/mapa-arranques").then((m) => m.MapaArranque), { ssr: false, loading: () => cargando(180) });
const MapaRed = dynamic(() => import("@/components/panel/mapa-arranques").then((m) => m.MapaRed), { ssr: false, loading: () => cargando(460) });

const SOMBRA = "shadow-[0_8px_24px_rgba(58,12,227,0.08)]";
const GRIS = "text-[#5B5970]";
const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Lo que muestra el panel de un arranque: su ubicación en el mapa y su titular. */
function Detalle({
  a,
  delTitular,
  ocupado,
  onEditar,
  onElegirTitular,
  onQuitarTitular,
  onEliminar,
  onCerrar,
  onUbicar,
}: {
  a: ArranqueFila;
  /** De cuántos arranques es titular su titular (contando este). */
  delTitular: number;
  ocupado: boolean;
  onEditar: () => void;
  onElegirTitular: () => void;
  onQuitarTitular: () => void;
  onEliminar: () => void;
  onCerrar: () => void;
  onUbicar: (p: Punto) => void;
}) {
  const [temp, setTemp] = useState<Punto | null>(null);
  const [editando, setEditando] = useState(false);
  const punto = a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : undefined;
  const marcando = !punto || editando;

  return (
    <div className="flex flex-col">
      <div className="flex items-start gap-3 border-b border-[#F0EEF6] p-5">
        <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#E2F2FC] text-[#0A5F91]">
          <Droplets className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg leading-tight font-semibold">{a.nombre}</h2>
          <p className={cn("mt-0.5 text-[13px]", a.titular ? GRIS : "text-[#B86400]")}>{a.titular ? a.titular.nombre : "Sin titular"}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label="Editar arranque" onClick={onEditar} className="size-9 rounded-lg">
          <Pencil className="size-4" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Cerrar" onClick={onCerrar} className="size-9 rounded-lg lg:hidden">
          <X />
        </Button>
      </div>

      <section aria-label="Ubicación" className="border-b border-[#F0EEF6] p-5">
        <p className={cn("mb-2 text-xs font-semibold tracking-wide uppercase", GRIS)}>Ubicación</p>
        {!marcando && punto ? (
          <>
            <MapaArranque punto={punto} />
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="flex min-w-0 items-start gap-2 text-[13px]">
                <MapPin className="mt-0.5 size-4 shrink-0 text-[#6B46F5]" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{a.ubicacion ?? "Marcado en el mapa"}</span>
                  <span className={cn("block text-xs tabular-nums", GRIS)}>
                    {punto.lat.toFixed(5)}, {punto.lng.toFixed(5)}
                  </span>
                </span>
              </p>
              <div className="flex shrink-0 gap-1.5">
                <Button variant="ghost" size="sm" onClick={() => setEditando(true)} className="h-8 rounded-lg px-2 text-xs font-semibold">
                  Mover
                </Button>
                <Button size="sm" className="h-8 rounded-lg px-2.5 text-xs font-semibold" render={<a href={linkRuta(punto)} target="_blank" rel="noreferrer" />}>
                  <Navigation className="size-3.5" />
                  Cómo llegar
                </Button>
              </div>
            </div>
          </>
        ) : (
          <>
            <MapaArranque punto={temp ?? punto} editable onElegir={setTemp} />
            {temp ? (
              <div className="mt-3 flex items-center justify-between gap-2">
                <span className={cn("text-xs tabular-nums", GRIS)}>
                  {temp.lat.toFixed(5)}, {temp.lng.toFixed(5)}
                </span>
                <div className="flex gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setTemp(null);
                      setEditando(false);
                    }}
                    className="h-8 rounded-lg px-2.5 text-xs font-semibold"
                  >
                    Cancelar
                  </Button>
                  <Button
                    size="sm"
                    disabled={ocupado}
                    onClick={() => {
                      onUbicar(temp);
                      setTemp(null);
                      setEditando(false);
                    }}
                    className="h-8 rounded-lg px-3 text-xs font-semibold"
                  >
                    Guardar ubicación
                  </Button>
                </div>
              </div>
            ) : (
              <p className="mt-2.5 flex items-start gap-2 text-[13px] leading-snug text-[#7A3B00]">
                <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  {punto ? (
                    "Toca el mapa en el nuevo lugar."
                  ) : (
                    <>
                      <strong className="font-semibold">Sin ubicación.</strong> Toca el mapa donde está el arranque o usa tu GPS en terreno.
                    </>
                  )}
                </span>
              </p>
            )}
          </>
        )}
      </section>

      <section aria-label="Titular" className="p-5">
        <p className={cn("mb-2 text-xs font-semibold tracking-wide uppercase", GRIS)}>Titular</p>
        {a.titular ? (
          <div className="flex items-center gap-3">
            <AvatarSocio id={a.titular.id} nombre={a.titular.nombre} className="size-10" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{a.titular.nombre}</span>
              <span className={cn("block text-xs", GRIS)}>
                {[a.titular.numero ? `N.° ${a.titular.numero}` : null, `titular de ${delTitular} arranque${delTitular === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
              </span>
            </span>
            <Button variant="ghost" size="sm" disabled={ocupado} onClick={onElegirTitular} className="h-8 rounded-lg px-2 text-[13px] font-semibold text-[#2A07A8]">
              Cambiar
            </Button>
            <Button variant="ghost" size="icon" disabled={ocupado} aria-label={`Quitar a ${a.titular.nombre} como titular`} onClick={onQuitarTitular} className="size-8 rounded-lg text-[#8A8799] hover:bg-[#FDECEC] hover:text-[#A32020]">
              <X className="size-4" />
            </Button>
          </div>
        ) : (
          <div className="rounded-xl bg-[#F8F7FC] px-4 py-6 text-center">
            <p className="text-sm font-medium">Este arranque no tiene titular</p>
            <Button onClick={onElegirTitular} className="mt-4 h-9 rounded-lg font-semibold">
              <UserPlus />
              Asignar titular
            </Button>
          </div>
        )}
      </section>
      <div className="border-t border-[#F0EEF6] px-5 py-3">
        <Button variant="ghost" size="sm" disabled={ocupado} onClick={onEliminar} className="-ml-2 h-8 rounded-lg px-2 text-xs font-semibold text-[#A32020] hover:bg-[#FDECEC] hover:text-[#A32020]">
          <Trash2 className="size-3.5" />
          Eliminar arranque
        </Button>
      </div>
    </div>
  );
}

/** Los arranques del comité (desde el plan Estándar): cada conexión, dónde está y su titular. Un socio puede ser titular de varios. */
export function ArranquesVista({ arranques, socios, sinTablas }: { arranques: ArranqueFila[]; socios: SocioAsignable[]; sinTablas: boolean }) {
  const { confirmar, dialogo } = useConfirmar();
  const [ocupado, iniciar] = useTransition();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [movil, setMovil] = useState(false);
  const [vista, setVista] = useState<"lista" | "mapa">("lista");
  const [eligiendo, setEligiendo] = useState<ArranqueFila | null>(null);
  const [creando, setCreando] = useState(false);
  const [editando, setEditando] = useState<ArranqueFila | null>(null);
  const cerrarEdicion = useCallback(() => setEditando(null), []);
  const cerrarCreacion = useCallback(() => setCreando(false), []);
  const cerrarEleccion = useCallback(() => setEligiendo(null), []);

  const libres = socios.filter((s) => s.arranqueIds.length === 0);
  const nAsignados = socios.length - libres.length;
  const nLibres = libres.length;
  const nVarios = socios.filter((s) => s.arranqueIds.length > 1).length;
  const cobertura = socios.length ? Math.round((nAsignados / socios.length) * 100) : 0;
  const sinTitular = arranques.filter((a) => !a.titular);
  const arranquesDe = new Map(socios.map((s) => [s.id, s.arranqueIds.length]));
  const sinUbicacion = arranques.filter((a) => a.lat === null || a.lng === null).length;

  const t = sinTildes(q.trim());
  const visibles = arranques.filter((a) => !t || sinTildes(`${a.nombre} ${a.ubicacion ?? ""} ${a.titular?.nombre ?? ""}`).includes(t));
  const actual = arranques.find((a) => a.id === sel) ?? arranques[0] ?? null;
  const sinPunto = visibles.filter((a) => a.lat === null || a.lng === null);

  function ejecutar(accion: () => Promise<{ ok: true } | { ok: false; error: string }>, mensaje: string) {
    iniciar(async () => {
      const r = await accion();
      if (r.ok) toast.success(mensaje);
      else toast.error(r.error);
    });
  }

  async function eliminar(a: ArranqueFila) {
    if (!(await confirmar({ titulo: `¿Borrar «${a.nombre}»?`, descripcion: a.titular ? `${a.titular.nombre} deja de ser su titular. Esto no se puede deshacer.` : "Esto no se puede deshacer.", boton: "Borrar" }))) return;
    ejecutar(() => eliminarArranque(a.id), "Arranque borrado");
  }

  const encabezado = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Arranques</h1>
        <p className={cn("mt-0.5 text-[15px]", GRIS)}>Cada arranque con su titular. Un socio puede tener varios.</p>
      </div>
      {!sinTablas && (
        <div className="flex gap-2" data-tour="arr-acciones">
          <Button onClick={() => setCreando(true)} className="h-10 flex-1 rounded-lg px-4 font-semibold sm:flex-none">
            <Plus />
            Nuevo arranque
          </Button>
        </div>
      )}
    </div>
  );

  if (sinTablas) {
    return (
      <div className="flex flex-col gap-4">
        {encabezado}
        <div className={cn("flex items-start gap-3 rounded-2xl bg-[#FFF3E5] p-5 text-[#8F4400]", SOMBRA)}>
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p className="text-[15px]">Falta actualizar la base de datos para usar esta sección. Avisa a soporte.</p>
        </div>
      </div>
    );
  }

  const panel = (alMostrar: "pc" | "movil") =>
    actual && (
      <Detalle
        key={`${alMostrar}-${actual.id}`}
        a={actual}
        delTitular={actual.titular ? (arranquesDe.get(actual.titular.id) ?? 1) : 0}
        ocupado={ocupado}
        onEditar={() => setEditando(actual)}
        onElegirTitular={() => setEligiendo(actual)}
        onQuitarTitular={() => ejecutar(() => asignarTitular(actual.id, null), "Arranque sin titular")}
        onEliminar={() => void eliminar(actual)}
        onCerrar={() => setMovil(false)}
        onUbicar={(p) => ejecutar(() => ubicarArranque(actual.id, p), "Ubicación guardada")}
      />
    );

  return (
    <div className="flex flex-col gap-4">
      {encabezado}

      {/* Indicadores */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className={cn("rounded-2xl bg-card p-4 sm:p-5", SOMBRA)}>
          <div className="flex items-center justify-between">
            <p className={cn("text-[13px]", GRIS)}>Arranques</p>
            <span aria-hidden className="flex size-8 items-center justify-center rounded-lg bg-[#E2F2FC] text-[#0A5F91]">
              <Droplet className="size-4" />
            </span>
          </div>
          <p className="mt-1 text-[28px] leading-none font-semibold tabular-nums">{arranques.length}</p>
          <p className={cn("mt-2 text-xs", GRIS)}>{arranques.length === 0 ? "—" : sinUbicacion ? `${sinUbicacion} sin ubicación` : "Todos con ubicación"}</p>
        </div>
        <div className={cn("rounded-2xl bg-card p-4 sm:p-5", SOMBRA)}>
          <div className="flex items-center justify-between">
            <p className={cn("text-[13px]", GRIS)}>Con titular</p>
            <span aria-hidden className="flex size-8 items-center justify-center rounded-lg bg-[#ECE8FD] text-[#3A0CE3]">
              <Users className="size-4" />
            </span>
          </div>
          <p className="mt-1 text-[28px] leading-none font-semibold tabular-nums">{arranques.length - sinTitular.length}</p>
          <p className={cn("mt-2 text-xs", sinTitular.length ? "text-[#B86400]" : GRIS)}>{arranques.length === 0 ? "—" : sinTitular.length ? `${sinTitular.length} sin titular` : "Todos con titular"}</p>
        </div>
        <div className={cn("col-span-2 rounded-2xl bg-card p-4 sm:p-5", SOMBRA)}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className={cn("text-[13px]", GRIS)}>Socios con arranque</p>
              <p className="mt-1 text-[28px] leading-none font-semibold tabular-nums">{cobertura}%</p>
            </div>
            {nLibres > 0 && sinTitular.length > 0 && (
              <button type="button" onClick={() => setEligiendo(sinTitular[0])} className="flex items-center gap-1 rounded-lg bg-[#FFF3E5] px-2.5 py-1.5 text-xs font-semibold text-[#8F4400] hover:bg-[#FFE9D1] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                <AlertTriangle className="size-3.5" aria-hidden />
                {nLibres} sin arranque
                <ChevronRight className="size-3.5" aria-hidden />
              </button>
            )}
          </div>
          <div role="progressbar" aria-label="Socios con arranque" aria-valuenow={nAsignados} aria-valuemin={0} aria-valuemax={socios.length} className="mt-3 h-2 overflow-hidden rounded-full bg-[#EEEBF7]">
            <span className="block h-full rounded-full bg-[#6B46F5]" style={{ width: `${Math.max(cobertura, nAsignados > 0 ? 1.5 : 0)}%` }} />
          </div>
          <p className={cn("mt-2 text-xs", GRIS)}>
            {nAsignados} de {socios.length} socios son titulares{nVarios ? ` · ${nVarios} con más de uno` : ""}
          </p>
        </div>
      </div>

      {/* Lista + detalle */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div className={cn("min-w-0 overflow-hidden rounded-2xl bg-card", SOMBRA)}>
            <div className="flex flex-col gap-3 border-b border-[#F0EEF6] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold">
                  Arranques <span className={cn("font-normal", GRIS)}>· {visibles.length}</span>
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
                <Input aria-label="Buscar arranque" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Arranque, lugar o socio" className="h-9 rounded-lg border-[#E4E1F0] bg-white pl-9 shadow-none" />
              </div>
            </div>

            {vista === "mapa" ? (
              <>
                <MapaRed arranques={visibles.map((a) => ({ id: a.id, nombre: a.nombre, lat: a.lat, lng: a.lng, titular: a.titular?.nombre ?? null }))} sel={actual?.id ?? null} onElegir={(id) => { setSel(id); setMovil(true); }} />
                {sinPunto.length > 0 && (
                  <div className="flex items-center gap-2 border-t border-[#F0EEF6] bg-[#FFF9F1] px-4 py-2.5 text-[13px] text-[#7A3B00] sm:px-5">
                    <MapPin className="size-4 shrink-0" aria-hidden />
                    <span className="flex-1">
                      {sinPunto.length} arranque{sinPunto.length === 1 ? "" : "s"} sin ubicación no aparece{sinPunto.length === 1 ? "" : "n"} en el mapa.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSel(sinPunto[0].id);
                        setMovil(true);
                      }}
                      className="font-semibold underline underline-offset-2"
                    >
                      Ubicar
                    </button>
                  </div>
                )}
              </>
            ) : visibles.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="font-semibold">{arranques.length ? "Sin resultados" : "Aún no hay arranques"}</p>
                <p className={cn("mt-1 text-sm", GRIS)}>{arranques.length ? "Prueba con otro nombre, lugar o socio." : "Crea el primero y asígnale su titular."}</p>
                {arranques.length === 0 && (
                  <Button onClick={() => setCreando(true)} className="mt-4 h-10 rounded-lg px-4 font-semibold">
                    <Plus />
                    Registrar el primer arranque
                  </Button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-[#F3F1F8]">
                {visibles.map((a) => {
                  const activo = actual?.id === a.id;
                  return (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSel(a.id);
                          setMovil(true);
                        }}
                        aria-current={activo ? "true" : undefined}
                        className={cn("flex w-full items-center gap-4 px-4 py-4 text-left transition-colors focus-visible:ring-2 focus-visible:ring-[#C4B7FA] focus-visible:outline-none focus-visible:ring-inset sm:px-5", activo ? "bg-[#F5F3FE] shadow-[inset_3px_0_0_#3A0CE3]" : "hover:bg-[#FBFAFF]")}
                      >
                        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#E2F2FC] text-[#0A5F91]">
                          <Droplets className="size-[18px]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-semibold">{a.nombre}</span>
                          {a.lat !== null ? (
                            <span className={cn("flex items-center gap-1 truncate text-[13px]", GRIS)}>
                              <MapPin className="size-3.5 shrink-0 text-[#6B46F5]" aria-hidden />
                              {a.ubicacion ?? "Ubicado en el mapa"}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[#B86400]">
                              <MapPin className="size-3.5" aria-hidden />
                              Sin ubicación{a.ubicacion ? ` · ${a.ubicacion}` : ""}
                            </span>
                          )}
                        </span>
                        {a.titular ? (
                          <span className="hidden min-w-0 max-w-[45%] items-center gap-2 sm:flex">
                            <AvatarSocio id={a.titular.id} nombre={a.titular.nombre} className="size-8" />
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium">{a.titular.nombre}</span>
                              {(arranquesDe.get(a.titular.id) ?? 1) > 1 && <span className={cn("block text-xs", GRIS)}>{arranquesDe.get(a.titular.id)} arranques</span>}
                            </span>
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full bg-[#FFF3E5] px-2 py-0.5 text-xs font-semibold text-[#8F4400]">Sin titular</span>
                        )}
                        <ChevronRight className="size-4 shrink-0 text-[#B4B2C4] lg:hidden" aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {nLibres > 0 && sinTitular.length > 0 && (
            <div className={cn("min-w-0 overflow-hidden rounded-2xl bg-card", SOMBRA)}>
              <div className="flex flex-col gap-1 border-b border-[#F0EEF6] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div>
                  <h2 className="text-[15px] font-semibold">
                    Socios sin arranque <span className="ml-1 rounded-full bg-[#FFF3E5] px-2 py-0.5 text-xs font-semibold text-[#8F4400]">{nLibres}</span>
                  </h2>
                  <p className={cn("mt-0.5 text-[13px]", GRIS)}>Hazlos titulares de un arranque sin titular.</p>
                </div>
              </div>
              <ul className="divide-y divide-[#F3F1F8]">
                {libres.slice(0, 5).map((s, i) => (
                  <li key={s.id} className={cn("flex items-center gap-3 px-4 py-2.5 sm:px-5", i > 2 && "max-sm:hidden")}>
                    <AvatarSocio id={s.id} nombre={s.nombre} className="size-8" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{s.nombre}</span>
                      {s.numero && <span className={cn("block text-xs", GRIS)}>Socio N° {s.numero}</span>}
                    </span>
                    <Select value={null} onValueChange={(v) => v && ejecutar(() => asignarTitular(v as string, s.id), `${s.nombre} es titular`)}>
                      <SelectTrigger aria-label={`Asignar a ${s.nombre}`} disabled={ocupado} className="h-8 w-[150px] rounded-lg border-[#E4E1F0] bg-white px-2.5 text-[13px] sm:w-[170px]">
                        <SelectValue placeholder="Asignar a…" />
                      </SelectTrigger>
                      <SelectContent>
                        {sinTitular.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.nombre}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </li>
                ))}
              </ul>
              {nLibres > 5 && <p className={cn("border-t border-[#F0EEF6] bg-[#FAFAFD] px-5 py-3 text-center text-[13px]", GRIS)}>Y {nLibres - 5} más: asígnalos desde cada arranque.</p>}
            </div>
          )}
        </div>

        {actual ? (
          <div className={cn("hidden overflow-hidden rounded-2xl bg-card lg:sticky lg:top-4 lg:block", SOMBRA)}>{panel("pc")}</div>
        ) : (
          <div className={cn("hidden rounded-2xl bg-card p-8 text-center lg:block", SOMBRA)}>
            <p className={cn("text-sm", GRIS)}>Crea un arranque para ver su titular.</p>
          </div>
        )}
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

      {creando && <NuevoArranqueDialog onCerrar={cerrarCreacion} />}
      {eligiendo && <ElegirTitularDialog key={eligiendo.id} arranque={eligiendo} socios={socios} onCerrar={cerrarEleccion} />}
      {editando && <ArranqueDialog key={editando.id} arranque={editando} onCerrar={cerrarEdicion} />}
      {dialogo}
    </div>
  );
}
