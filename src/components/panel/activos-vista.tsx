"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adjuntarDocumentoActivo,
  cambiarEstadoActivo,
  consultarActivos,
  crearEgresoCompra,
  crearLaborBien,
  darDeBajaBien,
  desvincularEgreso,
  eliminarActivo,
  guardarBien,
  guardarCompra,
  moverBien,
  quitarDocumentoActivo,
  reactivarBien,
  ubicarBien,
  vincularEgreso,
} from "@/app/panel/activos/actions";
import type { ActivoFila, EgresoActivo, PersonaActivo } from "@/lib/activos-comun";
import { CATEGORIAS_INSTALACION } from "@/lib/activos-comun";
import {
  Building2,
  Check,
  Container,
  Droplets,
  FlaskConical,
  Gauge,
  Laptop,
  MapPin,
  MapPinOff,
  MoreHorizontal,
  FileText,
  FileWarning,
  Paperclip,
  Receipt,
  Archive,
  Pencil,
  RotateCcw,
  Trash2,
  Package,
  Plus,
  Search,
  Truck,
  Warehouse,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type Estado = "operativo" | "mantencion" | "fuera";
type Pt = { lat: number; lng: number };
type Instalacion = {
  id: string;
  nombre: string;
  cat: keyof typeof CAT_I;
  ref: string;
  estado: Estado;
  pos?: Pt;
  mant: string;
  baja?: Baja;
  nuevo?: boolean;
  compra?: Compra;
};
type Baja = {
  motivo: string;
  fecha: string;
  nota: string;
  venta?: number;
  libro?: number;
};
type Doc = { id: string; nombre: string };
type Compra = {
  origen: "compra" | "aporte";
  fecha: string;
  valor: number;
  proveedor: string;
  vida: number;
  docs: Doc[];
  egreso?: string;
};
type Egreso = {
  id: string;
  fecha: string;
  glosa: string;
  monto: number;
  activo?: string;
};
type Equipo = {
  id: string;
  nombre: string;
  codigo: string;
  cat: keyof typeof CAT_E;
  guardaEn: string;
  aCargo?: string;
  estado: Estado;
  baja?: Baja;
  nuevo?: boolean;
  compra?: Compra;
};
type Target = { kind: "i"; item: Instalacion } | { kind: "e"; item: Equipo };

const CAT_I = {
  estanque: { label: "Estanque", icon: Container },
  captacion: { label: "Pozo o captación", icon: Droplets },
  caseta: { label: "Caseta de bombas", icon: Zap },
  cloracion: { label: "Cloración", icon: FlaskConical },
  sede: { label: "Sede u oficina", icon: Building2 },
  red: { label: "Red de distribución", icon: Droplets },
  terreno: { label: "Terreno", icon: MapPin },
  bodega: { label: "Bodega", icon: Warehouse },
  valvula: { label: "Válvula o grifo", icon: Gauge },
} satisfies Record<string, { label: string; icon: LucideIcon }>;

const CAT_E = {
  vehiculo: { label: "Vehículo", icon: Truck },
  bomba: { label: "Bomba", icon: Zap },
  herramienta: { label: "Herramienta", icon: Wrench },
  computacion: { label: "Computación", icon: Laptop },
  medidores: { label: "Medidores", icon: Gauge },
  otro: { label: "Otro", icon: Package },
} satisfies Record<string, { label: string; icon: LucideIcon }>;

const ESTADO: Record<Estado, { label: string; cls: string }> = {
  operativo: { label: "Operativo", cls: "bg-[#e7f8ef] text-[#0b7a46]" },
  mantencion: { label: "En mantención", cls: "bg-[#fff1d6] text-[#8a5a00]" },
  fuera: { label: "Fuera de servicio", cls: "bg-[#fff0f2] text-[#b3122e]" },
};

const HOY = new Date();
const hoyISO = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
const clp = (n: number) => `$${Math.round(n).toLocaleString("es-CL")}`;
const fechaCorta = (f: string) =>
  new Date(`${f}T12:00`).toLocaleDateString("es-CL", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
/** Depreciación lineal mensual desde la fecha de compra. */
function depreciacion(c?: Compra) {
  if (!c) return null;
  const d = new Date(`${c.fecha}T12:00`);
  const meses = Math.max(
    0,
    (HOY.getFullYear() - d.getFullYear()) * 12 + HOY.getMonth() - d.getMonth(),
  );
  const anual = c.valor / c.vida;
  const acumulada = Math.min(c.valor, (anual / 12) * meses);
  return {
    anual,
    acumulada,
    libro: c.valor - acumulada,
    pct: acumulada / c.valor,
    meses,
  };
}
const VIDA_SUGERIDA: Record<string, number> = {
  estanque: 30,
  captacion: 30,
  caseta: 25,
  cloracion: 10,
  sede: 40,
  bodega: 20,
  valvula: 15,
  vehiculo: 7,
  bomba: 8,
  herramienta: 6,
  computacion: 6,
  otro: 5,
};

/** Entre la categoría de la maqueta y la que guarda la base. */
const DE_BASE_I: Record<string, keyof typeof CAT_I> = { ESTANQUE: "estanque", CAPTACION: "captacion", EDIFICIO: "caseta", CLORACION: "cloracion", SEDE: "sede", BODEGA: "bodega", VALVULA: "valvula", RED: "red", TERRENO: "terreno" };
const DE_BASE_E: Record<string, keyof typeof CAT_E> = { VEHICULO: "vehiculo", BOMBA: "bomba", EQUIPO: "herramienta", COMPUTACION: "computacion", MEDIDORES: "medidores", OTRO: "otro" };
const A_BASE: Record<string, string> = Object.fromEntries([...Object.entries(DE_BASE_I), ...Object.entries(DE_BASE_E)].map(([base, maqueta]) => [maqueta, base]));
const DE_ESTADO: Record<string, Estado> = { OPERATIVO: "operativo", EN_REPARACION: "mantencion", FUERA: "fuera", BAJA: "operativo" };
const A_ESTADO = { operativo: "OPERATIVO", mantencion: "EN_REPARACION", fuera: "FUERA" } as const;

/** A cargo de: se guarda el nombre tal cual. */
const persona = (nombre?: string) => (nombre ? { id: nombre, nombre } : undefined);
const PersonasCtx = createContext<PersonaActivo[]>([]);
const ini = (n: string) =>
  n
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("");

function EstadoBadge({ e }: { e: Estado }) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap",
        ESTADO[e].cls,
      )}
    >
      {ESTADO[e].label}
    </span>
  );
}

function CatIcon({
  icon: Icon,
  className,
}: {
  icon: LucideIcon;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "bg-[#ECE8FD] text-[#2A07A8] grid size-10 flex-none place-items-center rounded-xl",
        className,
      )}
    >
      <Icon className="size-[18px]" />
    </span>
  );
}

export type DatosActivos = { activos: ActivoFila[]; egresos: EgresoActivo[]; personas: PersonaActivo[] };

/** Lo que la maqueta necesita de un bien guardado. */
function aCompra(a: ActivoFila): Compra | undefined {
  if (a.costo <= 0) return undefined;
  return {
    origen: a.origen === "APORTE" ? "aporte" : "compra",
    fecha: a.fechaAdquisicion,
    valor: a.costo,
    proveedor: a.proveedor ?? "",
    vida: a.vidaUtilAnios,
    docs: a.documentos.map((d) => ({ id: d.id, nombre: d.nombre })),
    egreso: a.movimientoId ?? undefined,
  };
}

const aBaja = (a: ActivoFila): Baja | undefined =>
  a.estado === "BAJA"
    ? { motivo: a.bajaMotivo ?? "Sin motivo", fecha: a.bajaFecha ?? a.fechaAdquisicion, nota: a.bajaNota ?? "", venta: a.bajaVenta ?? undefined, libro: a.bajaLibro ?? undefined }
    : undefined;

/** Solo se puede borrar lo que no dejó rastro: sin compra anotada, sin egreso y sin documentos. */
const recienCreado = (a: ActivoFila) => a.costo <= 0 && !a.movimientoId && a.documentos.length === 0;

const fechaMantencion = (a: ActivoFila) => {
  if (a.estado === "EN_REPARACION" && a.reparacionDesde) return `En reparación desde el ${fechaCorta(a.reparacionDesde)}`;
  return a.proximaMantencion ? fechaCorta(a.proximaMantencion) : "—";
};

export function ActivosVista({ inicial }: { inicial: DatosActivos }) {
  const cliente = useQueryClient();
  const { data } = useQuery({ queryKey: ["activos"], queryFn: () => consultarActivos(), initialData: inicial, refetchInterval: 30_000 });

  const inst = useMemo<Instalacion[]>(
    () =>
      data.activos
        .filter((a) => CATEGORIAS_INSTALACION.includes(a.categoria))
        .map((a) => ({
          id: a.id,
          nombre: a.nombre,
          cat: DE_BASE_I[a.categoria] ?? "sede",
          ref: a.ubicacion ?? "",
          estado: DE_ESTADO[a.estado],
          pos: a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : undefined,
          mant: fechaMantencion(a),
          baja: aBaja(a),
          compra: aCompra(a),
          nuevo: recienCreado(a),
        })),
    [data.activos]
  );
  const equip = useMemo<Equipo[]>(
    () =>
      data.activos
        .filter((a) => !CATEGORIAS_INSTALACION.includes(a.categoria))
        .map((a) => ({
          id: a.id,
          nombre: a.nombre,
          codigo: a.codigo ?? "Sin código",
          cat: DE_BASE_E[a.categoria] ?? "otro",
          guardaEn: a.guardadoEnId ?? "",
          aCargo: a.responsable ?? undefined,
          estado: DE_ESTADO[a.estado],
          baja: aBaja(a),
          compra: aCompra(a),
          nuevo: recienCreado(a),
        })),
    [data.activos]
  );
  const egresos = useMemo<Egreso[]>(() => data.egresos.map((g) => ({ id: g.id, fecha: g.fecha, glosa: g.concepto, monto: g.monto, activo: g.activoId ?? undefined })), [data.egresos]);
  const personas = data.personas;

  const [tab, setTab] = useState<"instalaciones" | "equipos" | "bajas">("instalaciones");
  const [editing, setEditing] = useState<Target | null>(null);
  const [bajando, setBajando] = useState<Target | null>(null);
  const [deleting, setDeleting] = useState<Target | null>(null);
  const [fichaE, setFichaE] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [placing, setPlacing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<Equipo | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  /** Toda acción pasa por aquí: avisa cómo fue y vuelve a pedir los datos. */
  const accion = useMutation({
    mutationFn: async ({ hacer }: { hacer: () => Promise<{ ok: boolean; error?: string }>; aviso: string }) => {
      const r = await hacer();
      if (!r.ok) throw new Error(r.error ?? "No pudimos guardar.");
    },
    onSuccess: (_r, { aviso }) => setToast(aviso),
    onError: (e) => setToast(e.message),
    onSettled: () => cliente.invalidateQueries({ queryKey: ["activos"] }),
  });
  const correr = (hacer: () => Promise<{ ok: boolean; error?: string }>, aviso: string) => accion.mutate({ hacer, aviso });

  const term = q.trim().toLowerCase();
  const instList = inst.filter((i) => !i.baja && (!term || i.nombre.toLowerCase().includes(term)));
  const equipList = equip.filter((e) => !e.baja && (!term || e.nombre.toLowerCase().includes(term) || e.codigo.toLowerCase().includes(term)));
  const instAct = inst.filter((i) => !i.baja);
  const equipAct = equip.filter((e) => !e.baja);
  const nBajas = inst.length + equip.length - instAct.length - equipAct.length;
  const sinUbicacion = instAct.filter((i) => !i.pos).length;
  const ahora = hoyISO();

  const datosDe = (t: Target) => ({
    id: t.item.id,
    nombre: t.item.nombre,
    categoria: A_BASE[t.item.cat],
    estado: A_ESTADO[t.item.estado],
    ubicacion: t.kind === "i" ? t.item.ref || null : null,
    guardadoEnId: t.kind === "e" ? t.item.guardaEn || null : null,
    responsable: t.kind === "e" ? (t.item.aCargo ?? null) : null,
  });
  const saveEdit = (t: Target) => correr(() => guardarBien(datosDe(t)), `"${t.item.nombre}" actualizado`);
  const darDeBaja = (t: Target, b: Baja) => {
    const libro = depreciacion(t.item.compra)?.libro;
    setSel(null);
    setFichaE(null);
    correr(
      () => darDeBajaBien(t.item.id, { motivo: b.motivo, fecha: b.fecha, nota: b.nota, venta: b.venta ?? 0, libro: libro === undefined ? null : Math.round(libro) }),
      b.venta ? `"${t.item.nombre}" dado de baja. Se registró un ingreso en Caja por ${clp(b.venta)}.` : `"${t.item.nombre}" dado de baja. Queda en el historial.`
    );
  };
  const reactivar = (t: Target) => correr(() => reactivarBien(t.item.id), `"${t.item.nombre}" vuelve a estar activo`);
  const eliminar = (t: Target) => {
    setSel(null);
    setFichaE(null);
    setDeleting(null);
    correr(() => eliminarActivo(t.item.id), `"${t.item.nombre}" eliminado`);
  };
  const selected = inst.find((i) => i.id === sel) ?? null;
  const selectedE = equip.find((e) => e.id === fichaE) ?? null;

  const guardarDatosCompra = (id: string, c: Compra, crearEgreso: boolean) =>
    correr(
      () => guardarCompra(id, { origen: c.origen === "aporte" ? "APORTE" : "COMPRA", fecha: c.fecha, valor: c.valor, proveedor: c.proveedor, vida: c.vida, crearEgreso }),
      crearEgreso ? "Datos guardados y egreso registrado en Caja" : "Datos de compra guardados"
    );
  const accionesCompra = (id: string) => ({
    onSave: (c: Compra, crearEgreso: boolean) => guardarDatosCompra(id, c, crearEgreso),
    onVincular: (movimientoId: string) => correr(() => vincularEgreso(id, movimientoId), "Egreso vinculado"),
    onDesvincular: () => correr(() => desvincularEgreso(id), "Egreso desvinculado. Sigue en la Caja."),
    onCrearEgreso: () => correr(() => crearEgresoCompra(id), "Egreso nuevo registrado en Caja"),
    onAdjuntar: (archivo: File) => {
      const form = new FormData();
      form.set("archivo", archivo);
      correr(() => adjuntarDocumentoActivo(id, form), `${archivo.name} adjuntado`);
    },
    onQuitarDoc: (docId: string) => correr(() => quitarDocumentoActivo(docId), "Documento quitado"),
  });

  const activosVigentes = [...instAct, ...equipAct];
  const financiero = activosVigentes.reduce(
    (t, a) => {
      const d = depreciacion(a.compra);
      if (d && a.compra) {
        t.valor += a.compra.valor;
        t.acum += d.acumulada;
        t.libro += d.libro;
      }
      if (!a.compra || a.compra.docs.length === 0 || (a.compra.origen === "compra" && !a.compra.egreso)) t.pendientes++;
      return t;
    },
    { valor: 0, acum: 0, libro: 0, pendientes: 0 }
  );

  const place = (pt: Pt) => {
    if (!placing) return;
    const i = inst.find((x) => x.id === placing);
    if (!i) return;
    setPlacing(null);
    setSel(i.id);
    correr(() => ubicarBien(i.id, pt.lat, pt.lng), `Ubicación de "${i.nombre}" guardada`);
  };

  return (
    <PersonasCtx.Provider value={personas}>
    <div className="-mx-4 -mt-4 -mb-28 flex-1 px-4 pt-6 pb-28 sm:-m-6 sm:px-8 sm:pt-8 sm:pb-12 xl:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[32px]">
            Activos fijos
          </h1>
          <p className="text-muted-foreground mt-1 text-[15px]">
            Instalaciones del comité y los equipos que se guardan en ellas.
          </p>
        </div>
        <Button
          data-tour="act-nuevo"
          className="h-11 rounded-xl px-5 max-sm:hidden"
          onClick={() => setAdding(true)}
        >
          <Plus /> Agregar activo
        </Button>
      </div>

      <dl data-tour="act-kpis" className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            ["Valor de compra", clp(financiero.valor), "Activos vigentes"],
            [
              "Depreciación acumulada",
              clp(financiero.acum),
              `Lineal, al ${fechaCorta(hoyISO())}`,
            ],
            [
              "Valor libro",
              clp(financiero.libro),
              "Lo que valen hoy en el balance",
            ],
            [
              "Por completar",
              String(financiero.pendientes),
              "Sin documento, egreso o datos de compra",
            ],
          ] as const
        ).map(([k, v, d], idx) => (
          <div
            key={k}
            className={cn(
              "rounded-2xl border bg-white p-4",
              idx === 3 &&
                financiero.pendientes > 0 &&
                "border-[#f3d58a] bg-[#fffaeb]",
            )}
          >
            <dt className="text-muted-foreground text-xs font-semibold">{k}</dt>
            <dd className="mt-1 text-xl font-extrabold tracking-tight sm:text-2xl">
              {v}
            </dd>
            <dd className="text-muted-foreground mt-0.5 text-xs">{d}</dd>
          </div>
        ))}
      </dl>

      <section className="mt-6 overflow-hidden rounded-2xl border bg-white shadow-[0_24px_60px_-44px_rgb(29_15_134/.45)]">
        <div data-tour="act-buscar" className="flex flex-col gap-3 border-b p-3 sm:px-4 lg:flex-row lg:items-center">
          <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)} className="lg:flex-none">
            <TabsList className="h-10 w-full lg:w-auto">
              <TabsTrigger value="instalaciones" className="min-w-0 flex-1 px-1.5 max-sm:gap-1 max-sm:text-[13px] sm:px-4 lg:flex-none max-sm:[&>svg]:hidden">
                <MapPin /> Instalaciones{" "}
                <span className="text-muted-foreground ml-1">
                  {instAct.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="equipos" className="min-w-0 flex-1 px-1.5 max-sm:gap-1 max-sm:text-[13px] sm:px-4 lg:flex-none max-sm:[&>svg]:hidden">
                <Package /> Equipos{" "}
                <span className="text-muted-foreground ml-1">
                  {equipAct.length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="bajas" className="min-w-0 flex-1 px-1.5 max-sm:gap-1 max-sm:text-[13px] sm:px-4 lg:flex-none max-sm:[&>svg]:hidden">
                <Archive />
                <span className="max-sm:hidden">Dados de baja</span>
                <span className="sm:hidden">Bajas</span>
                <span className="text-muted-foreground ml-1">{nBajas}</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="relative lg:ml-auto lg:w-72">
            <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tab === "equipos" ? "Nombre o código" : "Nombre"}
              className="h-10 bg-white pl-9"
              aria-label="Buscar"
            />
          </div>
        </div>

        {tab === "instalaciones" ? (
          <div className="grid gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            {/* Mapa primero en el celular */}
            <div className="lg:order-2">
              <div className="sticky top-4 overflow-hidden rounded-xl border bg-white">
                <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
                  <p className="text-sm font-bold">Mapa del comité</p>
                  {placing ? (
                    <span className="text-primary flex items-center gap-1.5 text-xs font-semibold">
                      <MapPin className="size-3.5 animate-bounce" /> Toca el mapa
                      donde está
                      <button
                        type="button"
                        className="text-muted-foreground ml-2 underline"
                        onClick={() => setPlacing(null)}
                      >
                        Cancelar
                      </button>
                    </span>
                  ) : (
                    <span className="text-muted-foreground text-xs">
                      {instAct.length - sinUbicacion} de {instAct.length} ubicadas
                    </span>
                  )}
                </div>
                <SiteMap
                  items={instAct}
                  active={hover ?? sel}
                  placing={!!placing}
                  onPick={(id) => setSel(id)}
                  onPlace={place}
                  className="aspect-[4/3] max-lg:aspect-[16/10]"
                />
              </div>
            </div>

            <div className="lg:order-1">
              {sinUbicacion > 0 && (
                <div className="mb-3 flex items-center gap-3 rounded-2xl border border-[#f3d58a] bg-[#fffaeb] px-4 py-3 text-sm">
                  <MapPinOff className="size-4 flex-none text-[#8a5a00]" />
                  <p className="flex-1 text-[#6b4700]">
                    {sinUbicacion === 1
                      ? "1 instalación no tiene"
                      : `${sinUbicacion} instalaciones no tienen`}{" "}
                    ubicación. El operador puede marcarla cuando pase por ahí.
                  </p>
                </div>
              )}
              {instList.length === 0 && (
                <Vacio
                  icon={MapPin}
                  titulo={q ? "Ninguna instalación coincide" : "Aún no hay instalaciones"}
                  texto={q ? "Prueba con otro nombre." : "Agrega el estanque, la caseta de bombas, la oficina o la bodega."}
                  accion={q ? undefined : { label: "Agregar instalación", onClick: () => setAdding(true) }}
                />
              )}
              <ul className="grid gap-2">
                {instList.map((i) => {
                  const C = CAT_I[i.cat];
                  const nEq = equip.filter((e) => e.guardaEn === i.id).length;
                  return (
                    <li key={i.id}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setSel(i.id)}
                        onKeyDown={(e) => e.key === "Enter" && setSel(i.id)}
                        onMouseEnter={() => setHover(i.id)}
                        onMouseLeave={() => setHover(null)}
                        className={cn(
                          "flex cursor-pointer items-center gap-3 rounded-2xl border bg-white p-3.5 transition-colors outline-none hover:border-[#d9d4fb] focus-visible:ring-[3px] focus-visible:ring-[#3607f3]/30",
                          (sel === i.id || placing === i.id) && "border-primary",
                        )}
                      >
                        <CatIcon icon={C.icon} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold">
                            {i.nombre}
                          </p>
                          <p className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px]">
                            {C.label}
                            <span aria-hidden className="max-sm:hidden">
                              ·
                            </span>
                            <ValorLibro compra={i.compra} inline className="whitespace-nowrap max-sm:basis-full" />
                            {nEq > 0 && (
                              <>
                                {" "}
                                · {nEq} {nEq === 1 ? "equipo" : "equipos"}
                              </>
                            )}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          <EstadoBadge e={i.estado} />
                          {i.pos ? (
                            <span className="flex items-center gap-1 text-[11px] font-semibold text-[#0b7a46]">
                              <Check className="size-3" strokeWidth={3} /> Ubicada
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPlacing(i.id);
                              }}
                              className="text-primary flex items-center gap-1 text-[11px] font-semibold hover:underline"
                            >
                              <MapPin className="size-3" /> Marcar en el mapa
                            </button>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        ) : tab === "equipos" ? (
          <div>
            {equipList.length === 0 ? (
              <Vacio
                icon={Package}
                titulo={q ? "Ningún equipo coincide con la búsqueda" : "Aún no hay equipos"}
                texto={q ? "Prueba con otro nombre o código." : "Registra bombas, herramientas, vehículos o computadores y dónde se guardan."}
                accion={q ? undefined : { label: "Agregar equipo", onClick: () => setAdding(true) }}
              />
            ) : (
              <>
                <div className="text-muted-foreground bg-muted/40 hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_130px_130px_44px] gap-4 border-b px-5 py-2.5 text-xs font-semibold sm:grid">
                  <span>Equipo</span>
                  <span>Se guarda en</span>
                  <span>A cargo de</span>
                  <span>Estado</span>
                  <span className="text-right">Valor libro</span>
                  <span />
                </div>
                <ul className="divide-y">
                  {equipList.map((e) => {
                    const C = CAT_E[e.cat];
                    const lugar = inst.find((i) => i.id === e.guardaEn);
                    const p = persona(e.aCargo);
                    return (
                      <li
                        key={e.id}
                        className="flex items-start gap-3 px-5 py-3.5 sm:grid sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_130px_130px_44px] sm:items-center sm:gap-4 hover:bg-muted/30 cursor-pointer"
                        onClick={() => setFichaE(e.id)}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <CatIcon
                            icon={C.icon}
                            className="bg-muted text-foreground"
                          />
                          <div className="min-w-0">
                            <p className="truncate text-[15px] font-semibold">
                              {e.nombre}
                            </p>
                            <p className="text-muted-foreground text-[13px]">
                              {e.codigo} · {C.label}
                            </p>
                            <div className="text-muted-foreground mt-1.5 grid gap-1 text-[13px] sm:hidden">
                              <span className="flex items-center gap-1.5">
                                <Warehouse className="size-3.5" /> {lugar?.nombre}
                              </span>
                              {p && (
                                <span className="flex items-center gap-1.5">
                                  <Avatar className="size-4">
                                    <AvatarFallback className="bg-[#ECE8FD] text-[#2A07A8] text-[8px] font-bold">
                                      {ini(p.nombre)}
                                    </AvatarFallback>
                                  </Avatar>
                                  {p.nombre}
                                </span>
                              )}
                              <span className="flex items-center gap-2">
                                <EstadoBadge e={e.estado} />
                                <ValorLibro compra={e.compra} inline />
                              </span>
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setTab("instalaciones");
                            setSel(e.guardaEn);
                          }}
                          className="hover:text-primary flex min-w-0 items-center gap-1.5 text-left text-[13px] max-sm:hidden"
                        >
                          <Warehouse className="text-muted-foreground size-4 flex-none" />
                          <span className="truncate">{lugar?.nombre}</span>
                        </button>
                        <div className="flex min-w-0 items-center gap-2 text-[13px] max-sm:hidden">
                          {p ? (
                            <>
                              <Avatar className="size-6">
                                <AvatarFallback className="bg-[#ECE8FD] text-[#2A07A8] text-[10px] font-bold">
                                  {ini(p.nombre)}
                                </AvatarFallback>
                              </Avatar>
                              <span className="truncate">{p.nombre}</span>
                            </>
                          ) : (
                            <span className="text-muted-foreground">Sin asignar</span>
                          )}
                        </div>
                        <div className="max-sm:hidden">
                          <EstadoBadge e={e.estado} />
                        </div>
                        <ValorLibro compra={e.compra} className="max-sm:hidden" />
                        <div onClick={(ev) => ev.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-9 flex-none" aria-label={`Acciones para ${e.nombre}`} />}>
                                <MoreHorizontal />
                              </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              <DropdownMenuItem onClick={() => setMoving(e)}>
                                Mover o asignar
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() =>
                                  correr(
                                    () => cambiarEstadoActivo(e.id, e.estado === "mantencion" ? "OPERATIVO" : "EN_REPARACION"),
                                    e.estado === "mantencion" ? `${e.nombre} vuelve a operar` : `${e.nombre} pasó a mantención`
                                  )
                                }
                              >
                                {e.estado === "mantencion"
                                  ? "Marcar operativo"
                                  : "Enviar a mantención"}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => setEditing({ kind: "e", item: e })}
                              >
                                <Pencil /> Editar
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setBajando({ kind: "e", item: e })}
                              >
                                <Archive /> Dar de baja
                              </DropdownMenuItem>
                              {e.nuevo && (
                                <DropdownMenuItem
                                  onClick={() => setDeleting({ kind: "e", item: e })}
                                  className="text-[#c8102e] focus:text-[#c8102e]"
                                >
                                  <Trash2 /> Eliminar
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        ) : (
          <BajasList
            inst={inst.filter((i) => i.baja)}
            equip={equip.filter((e) => e.baja)}
            onReactivar={reactivar}
            onEliminar={setDeleting}
          />
        )}
      </section>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white/90 p-3 backdrop-blur sm:hidden">
        <Button
          className="h-12 w-full rounded-xl text-[15px]"
          onClick={() => setAdding(true)}
        >
          <Plus /> Agregar activo
        </Button>
      </div>

      {/* Ficha de la instalación */}
      <Sheet
        open={!!selected && !placing}
        onOpenChange={(o) => !o && setSel(null)}
      >
        <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
          {selected && (
            <>
              <SheetHeader className="border-b p-5">
                <div className="flex items-center gap-3">
                  <CatIcon icon={CAT_I[selected.cat].icon} />
                  <div className="min-w-0">
                    <SheetTitle className="truncate text-lg">
                      {selected.nombre}
                    </SheetTitle>
                    <SheetDescription>
                      {CAT_I[selected.cat].label}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>
              <div className="grid gap-6 p-5">
                <div className="overflow-hidden rounded-2xl border">
                  {selected.pos ? (
                    <SiteMap
                      items={instAct}
                      active={selected.id}
                      focus
                      className="aspect-[16/10]"
                    />
                  ) : (
                    <div className="grid aspect-[16/10] place-items-center bg-[#f4f3fa] p-6 text-center">
                      <div>
                        <MapPinOff className="text-muted-foreground mx-auto size-6" />
                        <p className="mt-2 text-sm font-semibold">
                          Sin ubicación
                        </p>
                        <p className="text-muted-foreground mt-1 text-xs">
                          Márcala en el mapa o desde el modo terreno al pasar
                          por ahí.
                        </p>
                        <Button
                          size="sm"
                          className="mt-3 rounded-full"
                          onClick={() => setPlacing(selected.id)}
                        >
                          <MapPin /> Marcar en el mapa
                        </Button>
                      </div>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5 text-[13px]">
                    <span className="text-muted-foreground truncate">
                      {selected.ref || "Sin referencia"}
                    </span>
                    {selected.pos && (
                      <button
                        type="button"
                        onClick={() => setPlacing(selected.id)}
                        className="text-primary flex-none text-xs font-semibold"
                      >
                        Mover punto
                      </button>
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-[13px]">
                  <div className="bg-muted/40 rounded-xl p-3">
                    <dt className="text-muted-foreground text-xs">Estado</dt>
                    <dd className="mt-1.5">
                      <EstadoBadge e={selected.estado} />
                    </dd>
                  </div>
                  <div className="bg-muted/40 rounded-xl p-3">
                    <dt className="text-muted-foreground text-xs">
                      Mantención
                    </dt>
                    <dd className="mt-1 font-semibold">{selected.mant}</dd>
                  </div>
                </dl>

                <CompraSection
                  key={selected.id}
                  cat={selected.cat}
                  compra={selected.compra}
                  egresos={egresos}
                  activoId={selected.id}
                  {...accionesCompra(selected.id)}
                />

                <section>
                  <p className="text-sm font-bold">
                    Equipos que se guardan aquí
                  </p>
                  <ul className="mt-2 grid gap-2">
                    {equip.filter((e) => e.guardaEn === selected.id).length ===
                      0 && (
                      <li className="text-muted-foreground text-[13px]">
                        Ninguno.
                      </li>
                    )}
                    {equip
                      .filter((e) => e.guardaEn === selected.id)
                      .map((e) => (
                        <li
                          key={e.id}
                          className="flex items-center gap-3 rounded-xl border px-3 py-2.5"
                        >
                          {(() => {
                            const I = CAT_E[e.cat].icon;
                            return (
                              <I className="text-muted-foreground size-4 flex-none" />
                            );
                          })()}
                          <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                            {e.nombre}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            {persona(e.aCargo)?.nombre.split(" ")[0] ??
                              "Sin asignar"}
                          </span>
                        </li>
                      ))}
                  </ul>
                </section>

                <div className="grid gap-2">
                  <Button
                    variant="outline"
                    className="rounded-xl"
                    disabled={accion.isPending}
                    onClick={() => correr(() => crearLaborBien(selected.id), "Labor creada para el operador")}
                  >
                    <Wrench /> Crear labor para el operador
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="ghost"
                      className="rounded-xl"
                      onClick={() => setEditing({ kind: "i", item: selected })}
                    >
                      <Pencil /> Editar
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-muted-foreground rounded-xl"
                      onClick={() => setBajando({ kind: "i", item: selected })}
                    >
                      <Archive /> Dar de baja
                    </Button>
                  </div>
                  {selected.nuevo && (
                    <button
                      type="button"
                      onClick={() => setDeleting({ kind: "i", item: selected })}
                      className="text-xs font-semibold text-[#c8102e] hover:underline"
                    >
                      Eliminar (se creó por error)
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Ficha del equipo */}
      <Sheet open={!!selectedE} onOpenChange={(o) => !o && setFichaE(null)}>
        <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
          {selectedE && (
            <>
              <SheetHeader className="border-b p-5">
                <div className="flex items-center gap-3">
                  <CatIcon
                    icon={CAT_E[selectedE.cat].icon}
                    className="bg-muted text-foreground"
                  />
                  <div className="min-w-0">
                    <SheetTitle className="truncate text-lg">
                      {selectedE.nombre}
                    </SheetTitle>
                    <SheetDescription>
                      {selectedE.codigo} · {CAT_E[selectedE.cat].label}
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>
              <div className="grid gap-6 p-5">
                <dl className="grid grid-cols-2 gap-3 text-[13px]">
                  <div className="bg-muted/40 rounded-xl p-3">
                    <dt className="text-muted-foreground text-xs">
                      Se guarda en
                    </dt>
                    <dd className="mt-1 font-semibold">
                      {inst.find((i) => i.id === selectedE.guardaEn)?.nombre}
                    </dd>
                  </div>
                  <div className="bg-muted/40 rounded-xl p-3">
                    <dt className="text-muted-foreground text-xs">
                      A cargo de
                    </dt>
                    <dd className="mt-1 font-semibold">
                      {persona(selectedE.aCargo)?.nombre ?? "Sin asignar"}
                    </dd>
                  </div>
                </dl>
                <CompraSection
                  key={selectedE.id}
                  cat={selectedE.cat}
                  compra={selectedE.compra}
                  egresos={egresos}
                  activoId={selectedE.id}
                  {...accionesCompra(selectedE.id)}
                />
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    variant="ghost"
                    className="rounded-xl"
                    onClick={() => setMoving(selectedE)}
                  >
                    Mover
                  </Button>
                  <Button
                    variant="ghost"
                    className="rounded-xl"
                    onClick={() => setEditing({ kind: "e", item: selectedE })}
                  >
                    <Pencil /> Editar
                  </Button>
                  <Button
                    variant="ghost"
                    className="text-muted-foreground rounded-xl"
                    onClick={() => setBajando({ kind: "e", item: selectedE })}
                  >
                    <Archive /> Baja
                  </Button>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AddDialog
        open={adding}
        onOpenChange={setAdding}
        inst={instAct}
        onAdd={(a) => {
          const esInstalacion = a.tipo === "instalacion";
          accion.mutate({
            aviso: esInstalacion ? (a.marcarAhora ? "Instalación agregada. Toca el mapa donde está." : `"${a.nombre}" agregada. Queda pendiente su ubicación.`) : `"${a.nombre}" agregado`,
            hacer: async () => {
              const r = await guardarBien({
                nombre: a.nombre,
                categoria: A_BASE[esInstalacion ? a.catI : a.catE],
                estado: "OPERATIVO",
                ubicacion: esInstalacion ? a.ref || null : null,
                guardadoEnId: esInstalacion ? null : a.guardaEn || null,
                responsable: esInstalacion || a.aCargo === "nadie" ? null : a.aCargo,
              });
              if (r.ok) {
                setTab(esInstalacion ? "instalaciones" : "equipos");
                if (esInstalacion && a.marcarAhora) setPlacing(r.id);
              }
              return r;
            },
          });
        }}
      />

      <MoveDialog
        equipo={moving}
        inst={instAct}
        onClose={() => setMoving(null)}
        onSave={(guardaEn, aCargo) => {
          if (!moving) return;
          correr(() => moverBien(moving.id, guardaEn || null, aCargo === "nadie" ? null : aCargo), `${moving.nombre} actualizado`);
        }}
      />

      <EditDialog
        target={editing}
        inst={instAct}
        onClose={() => setEditing(null)}
        onSave={saveEdit}
      />

      <BajaDialog
        target={bajando}
        hoy={ahora}
        equiposGuardados={
          bajando?.kind === "i"
            ? equipAct.filter((e) => e.guardaEn === bajando.item.id)
            : []
        }
        onClose={() => setBajando(null)}
        onConfirm={darDeBaja}
      />

      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Eliminar «{deleting?.item.nombre}»?</DialogTitle>
            <DialogDescription>Se borra por completo y no queda en el historial. Úsalo solo si lo creaste por error. Si el activo existió y salió del comité, mejor dalo de baja.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancelar
            </Button>
            <Button className="bg-[#c8102e] text-white hover:bg-[#a50d26]" onClick={() => deleting && eliminar(deleting)}>
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {toast && (
        <div
          role="status"
          className="bg-foreground animate-in fade-in slide-in-from-bottom-2 fixed bottom-20 left-1/2 z-[60] -translate-x-1/2 rounded-xl px-4 py-3 text-sm font-medium whitespace-nowrap text-white shadow-lg sm:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
    </PersonasCtx.Provider>
  );
}

const MapaActivos = dynamic(() => import("@/components/panel/mapa-activos"), { ssr: false, loading: () => <div className="size-full animate-pulse bg-[#e9efe4]" /> });

function SiteMap({ items, active, focus, placing, onPick, onPlace, className }: { items: Instalacion[]; active?: string | null; focus?: boolean; placing?: boolean; onPick?: (id: string) => void; onPlace?: (pt: Pt) => void; className?: string }) {
  const puntos = items.flatMap((i) => (i.pos ? [{ id: i.id, nombre: i.nombre, lat: i.pos.lat, lng: i.pos.lng, mantencion: i.estado === "mantencion" }] : []));
  return (
    <div className={cn("relative overflow-hidden bg-[#e9efe4]", className)}>
      <MapaActivos puntos={puntos} activa={active} enfocar={focus && active ? active : undefined} colocando={placing} onElegir={onPick} onColocar={onPlace} />
    </div>
  );
}

type NewAsset = {
  tipo: "instalacion" | "equipo";
  nombre: string;
  catI: keyof typeof CAT_I;
  catE: keyof typeof CAT_E;
  ref: string;
  marcarAhora: boolean;
  guardaEn: string;
  aCargo: string;
};

const SHEETY =
  "max-h-[92dvh] overflow-y-auto max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-2xl sm:max-w-lg";

function AddDialog({
  open,
  onOpenChange,
  inst,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  inst: Instalacion[];
  onAdd: (a: NewAsset) => void;
}) {
  const PERSONAS = useContext(PersonasCtx);
  const blank: NewAsset = {
    tipo: "instalacion",
    nombre: "",
    catI: "estanque",
    catE: "herramienta",
    ref: "",
    marcarAhora: false,
    guardaEn: inst[0]?.id ?? "",
    aCargo: "nadie",
  };
  const [a, setA] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- al abrir el diálogo se parte de los datos del bien
      setA(blank);
      setErr(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = (p: Partial<NewAsset>) => setA((x) => ({ ...x, ...p }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={SHEETY}>
        <form
          noValidate
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!a.nombre.trim())
              return setErr("Escribe un nombre para reconocerlo.");
            onAdd({ ...a, nombre: a.nombre.trim() });
            onOpenChange(false);
          }}
        >
          <DialogHeader>
            <DialogTitle>Agregar activo</DialogTitle>
            <DialogDescription>
              Las instalaciones van en el mapa. Los equipos se guardan en una
              instalación.
            </DialogDescription>
          </DialogHeader>

          <RadioGroup
            value={a.tipo}
            onValueChange={(v) => set({ tipo: v as NewAsset["tipo"] })}
            className="grid grid-cols-2 gap-2"
          >
            {(
              [
                [
                  "instalacion",
                  "Instalación",
                  "No se mueve: estanque, pozo, sede…",
                  MapPin,
                ],
                [
                  "equipo",
                  "Equipo",
                  "Se mueve: vehículo, bomba, herramienta…",
                  Package,
                ],
              ] as const
            ).map(([v, t, d, I]) => (
              <label
                key={v}
                htmlFor={`t-${v}`}
                className="has-[[data-checked]]:border-primary has-[[data-checked]]:bg-accent/60 hover:bg-muted/40 relative flex cursor-pointer flex-col gap-1.5 rounded-xl border p-3.5"
              >
                <RadioGroupItem
                  id={`t-${v}`}
                  value={v}
                  className="absolute top-3.5 right-3.5"
                />
                <I className="text-primary size-5" />
                <span className="text-sm font-bold">{t}</span>
                <span className="text-muted-foreground text-xs leading-snug">
                  {d}
                </span>
              </label>
            ))}
          </RadioGroup>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="a-nombre">Nombre</Label>
              <Input
                id="a-nombre"
                value={a.nombre}
                onChange={(e) => {
                  set({ nombre: e.target.value });
                  setErr(null);
                }}
                placeholder={
                  a.tipo === "instalacion"
                    ? "Estanque semienterrado 30 m³"
                    : "Esmeril angular"
                }
                aria-invalid={!!err}
              />
              {err && (
                <p className="text-xs font-medium text-[#c8102e]">{err}</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label>Categoría</Label>
              {a.tipo === "instalacion" ? (
                <Select
                    key="cat-instalacion"
                  value={a.catI}
                  onValueChange={(v) => set({ catI: v as NewAsset["catI"] })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v: string | null) => (v ? CAT_I[v as keyof typeof CAT_I]?.label : "")}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CAT_I).map(([k, c]) => (
                      <SelectItem key={k} value={k}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Select
                    key="cat-equipo"
                  value={a.catE}
                  onValueChange={(v) => set({ catE: v as NewAsset["catE"] })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v: string | null) => (v ? CAT_E[v as keyof typeof CAT_E]?.label : "")}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CAT_E).map(([k, c]) => (
                      <SelectItem key={k} value={k}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {a.tipo === "instalacion" ? (
              <div className="grid gap-1.5">
                <Label htmlFor="a-ref">Referencia</Label>
                <Input
                  id="a-ref"
                  value={a.ref}
                  onChange={(e) => set({ ref: e.target.value })}
                  placeholder="Junto al canal, parcela 12"
                />
              </div>
            ) : (
              <div className="grid gap-1.5">
                <Label>Se guarda en</Label>
                <Select
                  value={a.guardaEn}
                  onValueChange={(v) => set({ guardaEn: v as string })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v: string | null) => inst.find((i) => i.id === v)?.nombre ?? "Sin instalación"}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {inst.map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.nombre}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {a.tipo === "equipo" && (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label>A cargo de</Label>
                <Select
                  value={a.aCargo}
                  onValueChange={(v) => set({ aCargo: v as string })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v: string | null) => (v && v !== "nadie" ? v : "Nadie, queda guardado")}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nadie">Nadie, queda guardado</SelectItem>
                    {PERSONAS.map((p) => (
                      <SelectItem key={p.nombre} value={p.nombre}>
                        {p.nombre} · {p.rol}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {a.tipo === "instalacion" && (
            <div className="grid gap-2">
              <Label>Ubicación</Label>
              <RadioGroup
                value={a.marcarAhora ? "ahora" : "despues"}
                onValueChange={(v) => set({ marcarAhora: v === "ahora" })}
                className="gap-2"
              >
                {(
                  [
                    [
                      "despues",
                      "La marca el operador en terreno",
                      "Queda pendiente hasta que pase por ahí",
                    ],
                    [
                      "ahora",
                      "Marcarla ahora en el mapa",
                      "Si sabes dónde está",
                    ],
                  ] as const
                ).map(([v, t, d]) => (
                  <label
                    key={v}
                    htmlFor={`u-${v}`}
                    className="has-[[data-checked]]:border-primary has-[[data-checked]]:bg-accent/60 hover:bg-muted/40 flex cursor-pointer items-center gap-3 rounded-xl border p-3"
                  >
                    <RadioGroupItem id={`u-${v}`} value={v} />
                    <span>
                      <span className="block text-sm font-semibold">{t}</span>
                      <span className="text-muted-foreground text-xs">{d}</span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit">
              Agregar {a.tipo === "instalacion" ? "instalación" : "equipo"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MoveDialog({
  equipo,
  inst,
  onClose,
  onSave,
}: {
  equipo: Equipo | null;
  inst: Instalacion[];
  onClose: () => void;
  onSave: (guardaEn: string, aCargo: string) => void;
}) {
  const PERSONAS = useContext(PersonasCtx);
  const [g, setG] = useState("");
  const [c, setC] = useState("nadie");
  useEffect(() => {
    if (equipo) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- al abrir el diálogo se parte de los datos del bien
      setG(equipo.guardaEn);
      setC(equipo.aCargo ?? "nadie");
    }
  }, [equipo]);
  return (
    <Dialog open={!!equipo} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={SHEETY}>
        <DialogHeader>
          <DialogTitle>Mover o asignar</DialogTitle>
          <DialogDescription>{equipo?.nombre}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Se guarda en</Label>
            <Select value={g} onValueChange={(v) => setG(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue>{(v: string | null) => inst.find((i) => i.id === v)?.nombre ?? "Sin instalación"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {inst.map((i) => (
                  <SelectItem key={i.id} value={i.id}>
                    {i.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>A cargo de</Label>
            <Select value={c} onValueChange={(v) => setC(v as string)}>
              <SelectTrigger className="w-full">
                <SelectValue>{(v: string | null) => (v && v !== "nadie" ? v : "Nadie, queda guardado")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="nadie">Nadie, queda guardado</SelectItem>
                {PERSONAS.map((p) => (
                  <SelectItem key={p.nombre} value={p.nombre}>
                    {p.nombre} · {p.rol}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            onClick={() => {
              onSave(g, c);
              onClose();
            }}
          >
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const MOTIVOS = [
  "Vendido",
  "Dañado sin reparación",
  "Robado o perdido",
  "Donado o cedido",
  "Otro",
];

function EditDialog({
  target,
  inst,
  onClose,
  onSave,
}: {
  target: Target | null;
  inst: Instalacion[];
  onClose: () => void;
  onSave: (t: Target) => void;
}) {
  const PERSONAS = useContext(PersonasCtx);
  const [t, setT] = useState<Target | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- al abrir el diálogo se parte de los datos del bien
    setT(target);
    setErr(null);
  }, [target]);
  if (!t) return <Dialog open={false} />;
  const setI = (p: Partial<Instalacion>) =>
    t.kind === "i" && setT({ kind: "i", item: { ...t.item, ...p } });
  const setE = (p: Partial<Equipo>) =>
    t.kind === "e" && setT({ kind: "e", item: { ...t.item, ...p } });
  const set = (p: { nombre?: string; estado?: Estado }) =>
    t.kind === "i" ? setI(p) : setE(p);

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={SHEETY}>
        <form
          noValidate
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!t.item.nombre.trim())
              return setErr("Escribe un nombre para reconocerlo.");
            onSave({
              ...t,
              item: { ...t.item, nombre: t.item.nombre.trim() },
            } as Target);
            onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              Editar {t.kind === "i" ? "instalación" : "equipo"}
            </DialogTitle>
            <DialogDescription>
              {t.kind === "e"
                ? `Código ${t.item.codigo}`
                : CAT_I[t.item.cat].label}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="ed-nombre">Nombre</Label>
              <Input
                id="ed-nombre"
                value={t.item.nombre}
                onChange={(e) => {
                  set({ nombre: e.target.value });
                  setErr(null);
                }}
                aria-invalid={!!err}
              />
              {err && (
                <p className="text-xs font-medium text-[#c8102e]">{err}</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label>Categoría</Label>
              {t.kind === "i" ? (
                <Select
                    key="cat-instalacion"
                  value={t.item.cat}
                  onValueChange={(v) => setI({ cat: v as Instalacion["cat"] })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v: string | null) => (v ? CAT_I[v as keyof typeof CAT_I]?.label : "")}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CAT_I).map(([k, c]) => (
                      <SelectItem key={k} value={k}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Select
                    key="cat-equipo"
                  value={t.item.cat}
                  onValueChange={(v) => setE({ cat: v as Equipo["cat"] })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v: string | null) => (v ? CAT_E[v as keyof typeof CAT_E]?.label : "")}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(CAT_E).map(([k, c]) => (
                      <SelectItem key={k} value={k}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label>Estado</Label>
              <Select
                value={t.item.estado}
                onValueChange={(v) => set({ estado: v as Estado })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: string | null) => (v ? ESTADO[v as Estado]?.label : "")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(ESTADO) as Estado[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {ESTADO[k].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {t.kind === "i" ? (
              <div className="grid gap-1.5 sm:col-span-2">
                <Label htmlFor="ed-ref">Referencia</Label>
                <Input
                  id="ed-ref"
                  value={t.item.ref}
                  onChange={(e) => setI({ ref: e.target.value })}
                />
              </div>
            ) : (
              <>
                <div className="grid gap-1.5">
                  <Label>Se guarda en</Label>
                  <Select
                    value={t.item.guardaEn}
                    onValueChange={(v) => setE({ guardaEn: v as string })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>{(v: string | null) => inst.find((i) => i.id === v)?.nombre ?? "Sin instalación"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {inst.map((i) => (
                        <SelectItem key={i.id} value={i.id}>
                          {i.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>A cargo de</Label>
                  <Select
                    value={t.item.aCargo ?? "nadie"}
                    onValueChange={(v) =>
                      setE({ aCargo: v === "nadie" ? undefined : (v as string) })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue>{(v: string | null) => (v && v !== "nadie" ? v : "Nadie, queda guardado")}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="nadie">
                        Nadie, queda guardado
                      </SelectItem>
                      {PERSONAS.map((p) => (
                        <SelectItem key={p.nombre} value={p.nombre}>
                          {p.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit">Guardar cambios</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BajaDialog({
  target,
  hoy,
  equiposGuardados,
  onClose,
  onConfirm,
}: {
  target: Target | null;
  hoy: string;
  equiposGuardados: Equipo[];
  onClose: () => void;
  onConfirm: (t: Target, b: Baja) => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [fecha, setFecha] = useState(hoy);
  const [nota, setNota] = useState("");
  const [venta, setVenta] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const libro = depreciacion(target?.item.compra)?.libro;
  useEffect(() => {
    if (target) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- al abrir el diálogo se parte de los datos del bien
      setMotivo("");
      setFecha(hoy);
      setNota("");
      setVenta(0);
      setErr(null);
    }
  }, [target, hoy]);
  const bloqueado = equiposGuardados.length > 0;

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={SHEETY}>
        <form
          noValidate
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!target || bloqueado) return;
            if (!motivo) return setErr("Elige por qué sale del comité.");
            onConfirm(target, {
              motivo,
              fecha,
              nota: nota.trim(),
              venta: motivo === "Vendido" && venta ? venta : undefined,
            });
            onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>Dar de baja «{target?.item.nombre}»</DialogTitle>
            <DialogDescription>
              Deja de aparecer en la lista, pero queda en el historial con sus
              mantenciones y labores.
            </DialogDescription>
          </DialogHeader>

          {bloqueado ? (
            <div className="rounded-xl border border-[#f3d58a] bg-[#fffaeb] p-4 text-sm text-[#6b4700]">
              <p className="font-semibold">
                Primero mueve los equipos que se guardan aquí:
              </p>
              <ul className="mt-2 list-disc pl-5">
                {equiposGuardados.map((e) => (
                  <li key={e.id}>{e.nombre}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs">
                Usa «Mover o asignar» en la pestaña Equipos.
              </p>
            </div>
          ) : (
            <>
              <div className="grid gap-2">
                <Label>Motivo</Label>
                <RadioGroup
                  value={motivo}
                  onValueChange={(v) => {
                    setMotivo(v as string);
                    setErr(null);
                  }}
                  className="grid gap-2 sm:grid-cols-2"
                >
                  {MOTIVOS.map((m) => (
                    <label
                      key={m}
                      htmlFor={`m-${m}`}
                      className="has-[[data-checked]]:border-primary has-[[data-checked]]:bg-accent/60 hover:bg-muted/40 flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-sm"
                    >
                      <RadioGroupItem id={`m-${m}`} value={m} />
                      {m}
                    </label>
                  ))}
                </RadioGroup>
                {err && (
                  <p className="text-xs font-medium text-[#c8102e]">{err}</p>
                )}
              </div>
              {libro !== undefined && (
                <p className="bg-muted/50 rounded-xl px-3 py-2.5 text-[13px]">
                  Valor libro al dar de baja:{" "}
                  <b className="tabular-nums">{clp(libro)}</b>
                  {motivo !== "Vendido" && libro > 0 && (
                    <span className="text-muted-foreground">
                      {" "}
                      · se registra como pérdida
                    </span>
                  )}
                </p>
              )}
              {motivo === "Vendido" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="b-venta">Monto de venta</Label>
                  <div className="relative">
                    <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm">
                      $
                    </span>
                    <Input
                      id="b-venta"
                      inputMode="numeric"
                      value={venta ? venta.toLocaleString("es-CL") : ""}
                      onChange={(e) =>
                        setVenta(Number(e.target.value.replace(/\D/g, "")) || 0)
                      }
                      placeholder="350.000"
                      className="pl-6"
                    />
                  </div>
                  <p className="text-muted-foreground text-xs">
                    Se registra como ingreso en Caja.
                    {venta > 0 && libro !== undefined && (
                      <>
                        {" "}
                        Resultado:{" "}
                        <b
                          className={
                            venta >= libro ? "text-[#0b7a46]" : "text-[#b3122e]"
                          }
                        >
                          {venta >= libro ? "ganancia" : "pérdida"} de{" "}
                          {clp(Math.abs(venta - libro))}
                        </b>
                        .
                      </>
                    )}
                  </p>
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
                <div className="grid gap-1.5">
                  <Label htmlFor="b-fecha">Fecha</Label>
                  <Input
                    id="b-fecha"
                    type="date"
                    value={fecha}
                    max={hoy}
                    onChange={(e) => setFecha(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="b-nota">
                    Nota{" "}
                    <span className="text-muted-foreground font-normal">
                      (opcional)
                    </span>
                  </Label>
                  <Textarea
                    id="b-nota"
                    value={nota}
                    onChange={(e) => setNota(e.target.value)}
                    placeholder="Se vendió en $350.000, aprobado en asamblea del 30 nov"
                    className="min-h-[38px]"
                  />
                </div>
              </div>
            </>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {bloqueado ? "Entendido" : "Cancelar"}
            </Button>
            {!bloqueado && (
              <Button type="submit">
                <Archive /> Dar de baja
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function BajasList({
  inst,
  equip,
  onReactivar,
  onEliminar,
}: {
  inst: Instalacion[];
  equip: Equipo[];
  onReactivar: (t: Target) => void;
  onEliminar: (t: Target) => void;
}) {
  const items: Target[] = [
    ...inst.map((item) => ({ kind: "i" as const, item })),
    ...equip.map((item) => ({ kind: "e" as const, item })),
  ];
  const fecha = (f: string) =>
    new Date(`${f}T12:00`).toLocaleDateString("es-CL", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  if (items.length === 0)
    return (
      <div className="text-muted-foreground px-6 py-14 text-center text-sm">
        <Archive className="mx-auto mb-2 size-6" />
        No hay activos dados de baja. Cuando des de baja uno, queda aquí con su
        motivo.
      </div>
    );
  return (
    <ul className="divide-y">
      {items.map((t) => {
        const I =
          t.kind === "i" ? CAT_I[t.item.cat].icon : CAT_E[t.item.cat].icon;
        const b = t.item.baja!;
        return (
          <li key={t.item.id} className="flex items-center gap-3 px-5 py-3.5">
            <CatIcon icon={I} className="bg-muted text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-semibold">
                {t.item.nombre}
              </p>
              <p className="text-muted-foreground truncate text-[13px]">
                {t.kind === "i" ? "Instalación" : `Equipo ${t.item.codigo}`} ·{" "}
                {b.motivo} · {fecha(b.fecha)}
              </p>
              {(b.venta !== undefined || b.libro !== undefined) && (
                <p className="text-muted-foreground text-xs">
                  {b.libro !== undefined && <>Valor libro {clp(b.libro)}</>}
                  {b.venta !== undefined && <> · Vendido en {clp(b.venta)}</>}
                </p>
              )}
              {b.nota && (
                <p className="text-muted-foreground mt-0.5 truncate text-xs italic">
                  “{b.nota}”
                </p>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => onReactivar(t)}
            >
              <RotateCcw /> <span className="max-sm:hidden">Reactivar</span>
            </Button>
            {t.item.nuevo && (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 text-[#c8102e]"
                onClick={() => onEliminar(t)}
                aria-label="Eliminar"
              >
                <Trash2 />
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function ValorLibro({
  compra,
  className,
  inline,
}: {
  compra?: Compra;
  className?: string;
  inline?: boolean;
}) {
  const d = depreciacion(compra);
  if (!d || !compra)
    return (
      <span
        className={cn(
          "text-xs font-semibold text-[#8a5a00]",
          !inline && "text-right",
          className,
        )}
      >
        Sin datos
      </span>
    );
  if (inline)
    return (
      <span className={cn("text-muted-foreground text-xs", className)}>
        Valor libro {clp(d.libro)}
      </span>
    );
  return (
    <div className={cn("text-right", className)}>
      <p className="text-[13px] font-semibold">{clp(d.libro)}</p>
      <p className="text-muted-foreground text-[11px]">
        de {clp(compra.valor)}
      </p>
    </div>
  );
}

function Vacio({
  icon: I,
  titulo,
  texto,
  accion,
}: {
  icon: typeof Package;
  titulo: string;
  texto: string;
  accion?: { label: string; onClick: () => void };
}) {
  return (
    <div className="grid place-items-center px-6 py-14 text-center">
      <span className="grid size-11 place-items-center rounded-2xl bg-[#ECE8FD] text-primary">
        <I className="size-5" />
      </span>
      <p className="mt-3 font-semibold">{titulo}</p>
      <p className="text-muted-foreground mt-1 max-w-sm text-sm">{texto}</p>
      {accion && (
        <Button className="mt-4" onClick={accion.onClick}>
          <Plus /> {accion.label}
        </Button>
      )}
    </div>
  );
}

function CompraSection({
  cat,
  compra,
  egresos,
  activoId,
  onSave,
  onVincular,
  onDesvincular,
  onCrearEgreso,
  onAdjuntar,
  onQuitarDoc,
}: {
  cat: string;
  compra?: Compra;
  egresos: Egreso[];
  activoId: string;
  onSave: (c: Compra, crearEgreso: boolean) => void;
  onVincular: (movimientoId: string) => void;
  onDesvincular: () => void;
  onCrearEgreso: () => void;
  onAdjuntar: (archivo: File) => void;
  onQuitarDoc: (docId: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [vincular, setVincular] = useState("");
  const d = depreciacion(compra);
  const egreso = egresos.find((g) => g.id === compra?.egreso);
  const libres = egresos.filter((g) => !g.activo || g.activo === activoId);

  return (
    <section className="grid gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold">Compra y depreciación</p>
        {compra && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-primary text-xs font-semibold"
          >
            Editar
          </button>
        )}
      </div>

      {!compra || !d ? (
        <div className="rounded-xl border border-dashed p-4 text-center">
          <p className="text-sm font-semibold">Sin datos de compra</p>
          <p className="text-muted-foreground mt-1 text-xs">
            Sin valor ni fecha no se puede calcular la depreciación ni su valor
            en el balance.
          </p>
          <Button
            size="sm"
            className="mt-3 rounded-full"
            onClick={() => setEditing(true)}
          >
            <Plus /> Agregar datos de compra
          </Button>
        </div>
      ) : (
        <>
          <div className="rounded-xl border p-4">
            <div className="flex items-end justify-between gap-3">
              <div>
                <p className="text-muted-foreground text-xs">Valor libro hoy</p>
                <p className="text-2xl font-extrabold tracking-tight">
                  {clp(d.libro)}
                </p>
              </div>
              <p className="text-muted-foreground text-right text-xs">
                {Math.round(d.pct * 100)}% depreciado
                <br />
                {d.pct >= 1
                  ? "Totalmente depreciado"
                  : `quedan ${Math.max(0, Math.ceil(compra.vida - d.meses / 12))} años`}
              </p>
            </div>
            <div className="bg-muted mt-3 h-2 overflow-hidden rounded-full">
              <div
                className="bg-primary h-full rounded-full"
                style={{ width: `${Math.min(100, d.pct * 100)}%` }}
              />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
              <dt className="text-muted-foreground">
                {compra.origen === "aporte"
                  ? "Valor del aporte"
                  : "Valor de compra"}
              </dt>
              <dd className="text-right font-semibold">{clp(compra.valor)}</dd>
              <dt className="text-muted-foreground">Fecha</dt>
              <dd className="text-right">{fechaCorta(compra.fecha)}</dd>
              <dt className="text-muted-foreground">
                {compra.origen === "aporte" ? "Aportado por" : "Proveedor"}
              </dt>
              <dd className="truncate text-right">{compra.proveedor}</dd>
              <dt className="text-muted-foreground">Vida útil</dt>
              <dd className="text-right">{compra.vida} años</dd>
              <dt className="text-muted-foreground">Depreciación anual</dt>
              <dd className="text-right">{clp(d.anual)}</dd>
              <dt className="text-muted-foreground">Acumulada</dt>
              <dd className="text-right">{clp(d.acumulada)}</dd>
            </dl>
          </div>

          {/* Documentos */}
          <div className="grid gap-2">
            <p className="text-muted-foreground text-xs font-semibold">
              Documentos
            </p>
            {compra.docs.length === 0 && (
              <p className="flex items-center gap-2 rounded-xl bg-[#fffaeb] px-3 py-2.5 text-xs font-medium text-[#8a5a00]">
                <FileWarning className="size-4 flex-none" /> Falta la factura o
                boleta. Sin ella no queda respaldo para la rendición.
              </p>
            )}
            {compra.docs.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center gap-3 rounded-xl border px-3 py-2.5"
              >
                <FileText className="size-4 flex-none text-[#c8102e]" />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                  {doc.nombre}
                </span>
                <a href={`/panel/activos/documento/${doc.id}`} target="_blank" rel="noopener noreferrer" className="text-primary text-xs font-semibold">
                  Ver
                </a>
                <button type="button" className="text-muted-foreground hover:text-[#c8102e]" aria-label={`Quitar ${doc.nombre}`} onClick={() => onQuitarDoc(doc.id)}>
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
            <label className="text-primary hover:bg-accent flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed px-3 py-2.5 text-xs font-semibold">
              <Paperclip className="size-3.5" /> Adjuntar factura, boleta o acta
              <input
                type="file"
                accept=".pdf,image/*"
                className="sr-only"
                onChange={(ev) => {
                  const f = ev.target.files?.[0];
                  if (!f) return;
                  onAdjuntar(f);
                  ev.target.value = "";
                }}
              />
            </label>
          </div>

          {/* Egreso de caja */}
          <div className="grid gap-2">
            <p className="text-muted-foreground text-xs font-semibold">
              Egreso de caja
            </p>
            {compra.origen === "aporte" ? (
              <p className="bg-muted/50 text-muted-foreground rounded-xl px-3 py-2.5 text-xs">
                Fue un aporte, así que no salió dinero de la caja del comité.
              </p>
            ) : egreso ? (
              <div className="grid gap-2">
                <div className="flex items-center gap-3 rounded-xl border px-3 py-2.5">
                  <Receipt className="text-primary size-4 flex-none" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">
                      {egreso.glosa}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {fechaCorta(egreso.fecha)} · {clp(egreso.monto)}
                      {egreso.monto !== compra.valor && (
                        <span className="font-semibold text-[#8a5a00]">
                          {" "}
                          · no coincide con el valor
                        </span>
                      )}
                    </p>
                  </div>
                  <Link href="/panel/caja" className="text-primary text-xs font-semibold">
                    Ver en Caja
                  </Link>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => { setVincular(""); onDesvincular(); }}>
                    Quitar y elegir otro
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="h-9" onClick={onCrearEgreso}>
                    <Plus /> Crear uno nuevo
                  </Button>
                </div>
                <p className="text-muted-foreground text-[11px]">El egreso anterior no se borra: sigue en la Caja.</p>
              </div>
            ) : (
              <div className="grid gap-2 rounded-xl border border-[#f3d58a] bg-[#fffaeb] p-3">
                <p className="text-xs font-medium text-[#8a5a00]">
                  No está vinculado a un egreso. La compra no aparece en la
                  rendición de caja.
                </p>
                <div className="flex gap-2">
                  <Select value={vincular} onValueChange={(v) => setVincular(v as string)}>
                    <SelectTrigger className="h-9 min-w-0 flex-1 bg-white text-xs">
                      <SelectValue>{(v: string | null) => libres.find((g) => g.id === v)?.glosa ?? "Elegir egreso existente"}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {libres.map((g) => (
                        <SelectItem key={g.id} value={g.id}>
                          {fechaCorta(g.fecha)} · {g.glosa} · {clp(g.monto)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    size="sm"
                    className="h-9"
                    disabled={!vincular}
                    onClick={() => onVincular(vincular)}
                  >
                    Vincular
                  </Button>
                </div>
                <Button type="button" variant="outline" size="sm" className="h-9 bg-white" onClick={onCrearEgreso}>
                  <Plus /> Crear un egreso nuevo por {clp(compra.valor)}
                </Button>
              </div>
            )}
          </div>
        </>
      )}

      <CompraDialog
        open={editing}
        cat={cat}
        compra={compra}
        onClose={() => setEditing(false)}
        onSave={(c, crearEgreso) => onSave(c, crearEgreso && c.origen === "compra" && !c.egreso)}
      />
    </section>
  );
}

function CompraDialog({
  open,
  cat,
  compra,
  onClose,
  onSave,
}: {
  open: boolean;
  cat: string;
  compra?: Compra;
  onClose: () => void;
  onSave: (c: Compra, crearEgreso: boolean) => void;
}) {
  const [c, setC] = useState<Compra>({
    origen: "compra",
    fecha: "",
    valor: 0,
    proveedor: "",
    vida: VIDA_SUGERIDA[cat] ?? 5,
    docs: [],
  });
  const [valorTxt, setValorTxt] = useState("");
  const [crear, setCrear] = useState(true);
  const [errs, setErrs] = useState<{ valor?: string; fecha?: string }>({});
  useEffect(() => {
    if (!open) return;
    const base = compra ?? {
      origen: "compra" as const,
      fecha: "",
      valor: 0,
      proveedor: "",
      vida: VIDA_SUGERIDA[cat] ?? 5,
      docs: [],
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- al abrir el diálogo se parte de los datos del bien
    setC(base);
    setValorTxt(base.valor ? base.valor.toLocaleString("es-CL") : "");
    setCrear(!base.egreso && !compra);
    setErrs({});
  }, [open, compra, cat]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={SHEETY}>
        <form
          noValidate
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const er: typeof errs = {};
            if (!c.valor) er.valor = "Escribe el valor en pesos.";
            if (!c.fecha) er.fecha = "Indica la fecha.";
            setErrs(er);
            if (Object.keys(er).length) return;
            onSave(c, crear);
            onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>Datos de compra</DialogTitle>
            <DialogDescription>
              Con el valor, la fecha y la vida útil se calcula la depreciación y
              el valor libro.
            </DialogDescription>
          </DialogHeader>
          <RadioGroup
            value={c.origen}
            onValueChange={(v) => setC({ ...c, origen: v as Compra["origen"] })}
            className="grid grid-cols-2 gap-2"
          >
            {(
              [
                ["compra", "Compra", "Lo pagó el comité"],
                ["aporte", "Aporte o donación", "DOH, municipio, privado"],
              ] as const
            ).map(([v, t, d]) => (
              <label
                key={v}
                htmlFor={`o-${v}`}
                className="has-[[data-checked]]:border-primary has-[[data-checked]]:bg-accent/60 flex cursor-pointer items-start gap-2.5 rounded-xl border p-3"
              >
                <RadioGroupItem id={`o-${v}`} value={v} className="mt-0.5" />
                <span>
                  <span className="block text-sm font-semibold">{t}</span>
                  <span className="text-muted-foreground text-xs">{d}</span>
                </span>
              </label>
            ))}
          </RadioGroup>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="c-valor">
                {c.origen === "aporte" ? "Valor del aporte" : "Valor de compra"}
              </Label>
              <div className="relative">
                <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm">
                  $
                </span>
                <Input
                  id="c-valor"
                  inputMode="numeric"
                  value={valorTxt}
                  onChange={(e) => {
                    const n = Number(e.target.value.replace(/\D/g, "")) || 0;
                    setValorTxt(n ? n.toLocaleString("es-CL") : "");
                    setC({ ...c, valor: n });
                    setErrs((x) => ({ ...x, valor: undefined }));
                  }}
                  placeholder="1.280.000"
                  className="pl-6"
                  aria-invalid={!!errs.valor}
                />
              </div>
              {errs.valor && (
                <p className="text-xs font-medium text-[#c8102e]">
                  {errs.valor}
                </p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="c-fecha">Fecha</Label>
              <Input
                id="c-fecha"
                type="date"
                value={c.fecha}
                max={hoyISO()}
                onChange={(e) => {
                  setC({ ...c, fecha: e.target.value });
                  setErrs((x) => ({ ...x, fecha: undefined }));
                }}
                aria-invalid={!!errs.fecha}
              />
              {errs.fecha && (
                <p className="text-xs font-medium text-[#c8102e]">
                  {errs.fecha}
                </p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="c-prov">
                {c.origen === "aporte" ? "Aportado por" : "Proveedor"}
              </Label>
              <Input
                id="c-prov"
                value={c.proveedor}
                onChange={(e) => setC({ ...c, proveedor: e.target.value })}
                placeholder={c.origen === "aporte" ? "DOH" : "Ferretería Sur"}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="c-vida">Vida útil (años)</Label>
              <Input
                id="c-vida"
                type="number"
                min={1}
                max={80}
                value={c.vida}
                onChange={(e) =>
                  setC({ ...c, vida: Math.max(1, Number(e.target.value) || 1) })
                }
              />
              <p className="text-muted-foreground text-[11px]">
                Sugerido para esta categoría: {VIDA_SUGERIDA[cat] ?? 5}.
                Confírmalo con tu contador.
              </p>
            </div>
          </div>
          {c.origen === "compra" && !c.egreso && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border p-3">
              <Checkbox
                checked={crear}
                onCheckedChange={(v) => setCrear(!!v)}
                className="mt-0.5"
              />
              <span>
                <span className="block text-sm font-semibold">
                  Registrar el egreso en Caja
                </span>
                <span className="text-muted-foreground text-xs">
                  Así la compra aparece en la rendición. Desmárcalo si ya está
                  registrado y lo vinculas después.
                </span>
              </span>
            </label>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit">Guardar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
