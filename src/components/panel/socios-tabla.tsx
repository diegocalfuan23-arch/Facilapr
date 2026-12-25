"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowDownToLine,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Ellipsis,
  FileText,
  Home,
  ListFilter,
  MapPinOff,
  Megaphone,
  MessageCircle,
  MessageCircleOff,
  Pencil,
  Plus,
  Search,
  Send,
  Store,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { consultarSocios } from "@/app/panel/socios/consulta-actions";
import {
  activarSocios,
  alternarActivo,
  cambiarUsoSocios,
  desactivarSocios,
  eliminarSocio,
  marcarConsentimientoWhatsapp,
} from "@/app/panel/socios/actions";
import { SocioDialog, type SocioEditable } from "./socio-dialog";
import { FichaSocioSheet } from "./ficha-socio";
import { ComunicadoSociosDialog } from "@/components/panel/comunicado-socios-dialog";
import { ImportarSociosDialog } from "@/components/panel/importar-socios-dialog";
import { InvitarPortalDialog } from "@/components/panel/invitar-portal-dialog";
import { RestablecerClaveDialog } from "@/components/panel/restablecer-clave-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirmar } from "@/components/ui/confirmar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { INTERVALO_RAPIDO } from "@/lib/avisos-datos";
import { formatearRut, formatearTelefono, iniciales } from "@/lib/formato";
import { arranquesPorPersona, clavePersona } from "@/lib/personas";
import { cn } from "@/lib/utils";
import { enlaceWhatsApp, mensajeInvitacionPortal, telefonoValidoParaWhatsApp } from "@/lib/whatsapp";

export type SocioFila = SocioEditable & {
  activo: boolean;
  conCuenta: boolean;
  medidor: string | null;
  /** El servicio de este arranque está cortado por morosidad. */
  cortado: boolean;
  /** Lo que debe en boletas ya vencidas (0 si está al día), cuántas son y los días desde la más antigua. */
  deudaVencida: number;
  boletasVencidas: number;
  diasAtraso: number;
  /** Fecha (ISO) del último pago registrado. */
  ultimoPago: string | null;
  /** Enlace personal para invitarlo al portal; null si no se puede. */
  invitacionUrl: string | null;
};

type Pestana = "todos" | "aldia" | "morosos" | "inactivos";
type Filtros = { uso: "todos" | "RESIDENCIAL" | "COMERCIAL"; tipo: "todos" | "SOCIO" | "USUARIO"; sinDireccion: boolean; sinTelefono: boolean; sinPortal: boolean; sinNumero: boolean };
const SIN_FILTROS: Filtros = { uso: "todos", tipo: "todos", sinDireccion: false, sinTelefono: false, sinPortal: false, sinNumero: false };
type Orden = "nombre" | "deuda";

const card = "rounded-2xl border border-border/70 bg-white shadow-[0_1px_2px_rgb(29_15_134/0.04),0_8px_24px_-12px_rgb(29_15_134/0.12)]";
const clp = (n: number) => `$${n.toLocaleString("es-CL")}`;
const diaCorto = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" });
const sinTildes = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Lo filtrado (o lo marcado) en un CSV que Excel abre con los acentos bien. */
function exportar(lista: SocioFila[]) {
  const escapar = (v: string) => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const filas = [
    ["nombre", "rut", "tipo", "uso", "telefono", "direccion", "numeroCliente", "activo"],
    ...lista.map((s) => [
      s.nombre,
      s.rut ?? "",
      s.tipo === "USUARIO" ? "usuario" : "socio",
      s.uso === "COMERCIAL" ? "comercial" : "residencial",
      s.telefono ?? "",
      s.direccion ?? "",
      s.numeroCliente ?? "",
      s.activo ? "si" : "no",
    ]),
  ];
  const csv = "﻿" + filas.map((f) => f.map(escapar).join(";")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `socios-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function SociosTabla({
  socios: delServidor,
  comite,
  urlSolicitud,
  conSii,
  rutInicial,
}: {
  socios: SocioFila[];
  conSii: boolean;
  /** Abre el formulario de socio nuevo con este RUT. */
  rutInicial?: string;
  comite: { nombre: string; slug: string | null };
  urlSolicitud: string | null;
}) {
  const cliente = useQueryClient();
  // Parte con lo que trajo el servidor y se actualiza sola: cada 10 segundos y al volver a la pestaña.
  const { data: socios } = useQuery({ queryKey: ["socios"], queryFn: () => consultarSocios(), initialData: delServidor, refetchInterval: INTERVALO_RAPIDO });
  // Tras crear, editar o importar, la página trae la lista nueva: se pasa a la caché para que se vea al instante.
  useEffect(() => {
    cliente.setQueryData(["socios"], delServidor);
  }, [cliente, delServidor]);
  const volverAPedir = () => void cliente.invalidateQueries({ queryKey: ["socios"] });

  const [pestana, setPestana] = useState<Pestana>("todos");
  const [busqueda, setBusqueda] = useState("");
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS);
  const [orden, setOrden] = useState<{ k: Orden; asc: boolean }>({ k: "nombre", asc: true });
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(12);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [form, setForm] = useState<{ abierto: boolean; socio?: SocioFila }>({ abierto: Boolean(rutInicial) });
  // Sin el RUT en la dirección, recargar no vuelve a abrir el formulario.
  useEffect(() => {
    if (rutInicial) window.history.replaceState(null, "", window.location.pathname);
  }, [rutInicial]);
  const [importando, setImportando] = useState(false);
  const [invitando, setInvitando] = useState<SocioFila[] | null>(null);
  const [restableciendo, setRestableciendo] = useState<SocioFila | null>(null);
  const [comunicando, setComunicando] = useState<SocioFila[] | null>(null);
  const [pendiente, iniciar] = useTransition();
  const { confirmar, dialogo } = useConfirmar();
  const buscador = useRef<HTMLInputElement>(null);

  // Atajos: «/» busca y «N» abre un socio nuevo, salvo mientras se escribe o hay un modal abierto.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable], [role=dialog], [role=menu]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        buscador.current?.focus();
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        setForm({ abierto: true });
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  // Un socio (persona, por RUT) puede tener varios arranques; cada fila es un arranque.
  const personas = useMemo(() => arranquesPorPersona(socios).size, [socios]);
  const morosos = socios.filter((s) => s.deudaVencida > 0);
  const alDia = socios.filter((s) => s.activo && s.deudaVencida === 0);
  const inactivos = socios.filter((s) => !s.activo);
  const porCobrar = morosos.reduce((a, s) => a + s.deudaVencida, 0);
  const sinDireccion = socios.filter((s) => !s.direccion).length;
  const sinTelefono = socios.filter((s) => !s.telefono).length;
  const comerciales = socios.filter((s) => s.uso === "COMERCIAL").length;

  const filtrados = useMemo(() => {
    const t = sinTildes(busqueda.trim()).replace(/\./g, "");
    const compacto = t.replace(/\s/g, "");
    const lista = socios.filter((s) => {
      if (pestana === "aldia" && (!s.activo || s.deudaVencida > 0)) return false;
      if (pestana === "morosos" && s.deudaVencida === 0) return false;
      if (pestana === "inactivos" && s.activo) return false;
      if (filtros.uso !== "todos" && s.uso !== filtros.uso) return false;
      if (filtros.sinDireccion && s.direccion) return false;
      if (filtros.sinTelefono && s.telefono) return false;
      if (filtros.sinPortal && s.conCuenta) return false;
      if (filtros.tipo !== "todos" && s.tipo !== filtros.tipo) return false;
      if (filtros.sinNumero && s.numeroCliente) return false;
      if (!t) return true;
      return (
        sinTildes(s.nombre).includes(t) ||
        sinTildes(s.rut ?? "").includes(t) ||
        (compacto.length > 3 && (s.telefono ?? "").includes(compacto)) ||
        s.numeroCliente === t
      );
    });
    const sentido = orden.asc ? 1 : -1;
    return lista.sort((a, b) =>
      orden.k === "deuda"
        ? (a.deudaVencida - b.deudaVencida || a.diasAtraso - b.diasAtraso) * sentido
        : (a.nombre.localeCompare(b.nombre, "es") || (a.numeroCliente ?? "").localeCompare(b.numeroCliente ?? "", "es", { numeric: true })) * sentido
    );
  }, [socios, pestana, busqueda, filtros, orden]);

  const paginas = Math.max(1, Math.ceil(filtrados.length / porPagina));
  const actual = Math.min(pagina, paginas);
  const visibles = filtrados.slice((actual - 1) * porPagina, actual * porPagina);
  const seleccion = socios.filter((s) => marcados.has(s.id));
  const ids = seleccion.map((s) => s.id);
  const todaLaPagina = visibles.length > 0 && visibles.every((s) => marcados.has(s.id));
  const parteDeLaPagina = !todaLaPagina && visibles.some((s) => marcados.has(s.id));

  /** Cualquier cambio de búsqueda, pestaña o filtro vuelve a la primera página. */
  function filtrar(fn: () => void) {
    fn();
    setPagina(1);
  }

  const chips: { texto: string; quitar: () => void }[] = [];
  if (filtros.uso !== "todos") chips.push({ texto: filtros.uso === "COMERCIAL" ? "Comercial" : "Residencial", quitar: () => setFiltros({ ...filtros, uso: "todos" }) });
  if (filtros.tipo !== "todos") chips.push({ texto: filtros.tipo === "SOCIO" ? "Socios" : "Usuarios", quitar: () => setFiltros({ ...filtros, tipo: "todos" }) });
  if (filtros.sinNumero) chips.push({ texto: "Sin número", quitar: () => setFiltros({ ...filtros, sinNumero: false }) });
  if (filtros.sinDireccion) chips.push({ texto: "Sin dirección", quitar: () => setFiltros({ ...filtros, sinDireccion: false }) });
  if (filtros.sinTelefono) chips.push({ texto: "Sin teléfono", quitar: () => setFiltros({ ...filtros, sinTelefono: false }) });
  if (filtros.sinPortal) chips.push({ texto: "Sin cuenta en el portal", quitar: () => setFiltros({ ...filtros, sinPortal: false }) });

  function marcarPagina() {
    setMarcados((previos) => {
      const n = new Set(previos);
      visibles.forEach((s) => (todaLaPagina ? n.delete(s.id) : n.add(s.id)));
      return n;
    });
  }
  function marcar(id: string) {
    setMarcados((previos) => {
      const n = new Set(previos);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }
  const ordenar = (k: Orden) => setOrden((o) => ({ k, asc: o.k === k ? !o.asc : k === "nombre" }));

  /** Ejecuta una acción del servidor, avisa y vuelve a pedir la lista. */
  function hacer(accion: () => Promise<{ ok: true } | { ok: false; error: string }>, listo: string) {
    iniciar(async () => {
      const r = await accion();
      if (r.ok) toast.success(listo);
      else toast.error(r.error);
      volverAPedir();
    });
  }

  async function desactivarSeleccion() {
    const ok = await confirmar({
      titulo: `¿Marcar ${ids.length} ${ids.length === 1 ? "arranque" : "arranques"} como inactivos?`,
      descripcion: "Dejan de aparecer para cargar lecturas y boletas, pero conservan su historial.",
      boton: "Marcar inactivos",
      destructivo: false,
    });
    if (ok) hacer(() => desactivarSocios(ids), "Quedaron inactivos");
  }

  async function eliminar(s: SocioFila) {
    const ok = await confirmar({
      titulo: `¿Eliminar a ${s.nombre}?`,
      descripcion: "Se borrarán también sus boletas y el historial de conversaciones. No se puede deshacer.",
      boton: "Eliminar",
    });
    if (ok) hacer(() => eliminarSocio(s.id), `${s.nombre} fue eliminado`);
  }

  function invitar(s: SocioFila) {
    if (!s.invitacionUrl || !s.telefono) return;
    window.open(enlaceWhatsApp(s.telefono, mensajeInvitacionPortal(comite.nombre, s.nombre, s.invitacionUrl)), "_blank", "noopener");
  }

  const menu = (s: SocioFila) => (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={`Acciones para ${s.nombre}`}
            className="grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted"
          >
            <Ellipsis className="size-4" />
          </button>
        }
      />
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onClick={() => setFichaId(s.id)}>
          <FileText /> Ver ficha
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setForm({ abierto: true, socio: s })}>
          <Pencil /> Editar datos
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {s.conCuenta ? (
          <DropdownMenuItem onClick={() => setRestableciendo(s)}>
            <Send /> Reenviar acceso al portal
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem disabled={!s.invitacionUrl || !telefonoValidoParaWhatsApp(s.telefono)} onClick={() => invitar(s)}>
            <Send />
            {!comite.slug ? "Define tu enlace para invitar" : !telefonoValidoParaWhatsApp(s.telefono) ? "Sin teléfono para invitar" : !s.rut ? "Sin RUT para invitar" : "Invitar al portal"}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => hacer(() => alternarActivo(s.id, !s.activo), `${s.nombre} quedó ${s.activo ? "inactivo" : "activo"}`)}>
          {s.activo ? <UserX /> : <UserCheck />}
          {s.activo ? "Marcar inactivo" : "Marcar activo"}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={() => void eliminar(s)}>
          <Trash2 /> Eliminar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  // La ficha suma los arranques de la misma persona.
  const elegido = socios.find((s) => s.id === fichaId) ?? null;
  const suyos = elegido ? socios.filter((s) => clavePersona(s) === clavePersona(elegido)) : [];
  const ficha = elegido && {
    ...elegido,
    deudaVencida: suyos.reduce((a, s) => a + s.deudaVencida, 0),
    boletasVencidas: suyos.reduce((a, s) => a + s.boletasVencidas, 0),
    diasAtraso: Math.max(0, ...suyos.map((s) => s.diasAtraso)),
  };

  return (
    <div className={cn("flex flex-col gap-4", marcados.size > 0 && "pb-20")}>
      <header className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 max-sm:basis-full">
          <h1 className="text-[26px] leading-tight font-bold tracking-[-0.02em] text-[#1d0f86]">Socios</h1>
        </div>
        <Button variant="outline" className="h-10 rounded-xl bg-white" data-tour="socios-invitar" onClick={() => setInvitando(socios)}>
          <Send className="size-4" />
          Invitar al portal
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" className="h-10 rounded-xl bg-white" data-tour="socios-exportar">
                <ArrowUpDown className="size-4" />
                Importar / exportar
                <ChevronDown className="size-4 opacity-60" />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={() => setImportando(true)}>
              <Upload /> Importar desde Excel
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => exportar(filtrados)}>
              <ArrowDownToLine /> Exportar a Excel
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button data-tour="socios-nuevo" className="h-10 rounded-xl px-4 max-sm:flex-1 shadow-[0_6px_16px_-6px_rgb(54_7_243/0.6)]" onClick={() => setForm({ abierto: true })}>
          <Plus className="size-4" />
          Nuevo socio
          <kbd className="ml-1 rounded-md bg-white/20 px-1.5 text-[11px] font-semibold max-sm:hidden">N</kbd>
        </Button>
      </header>

      <section aria-label="Resumen" data-tour="socios-kpis" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi
          activo={pestana === "todos" && chips.length === 0}
          onClick={() => filtrar(() => { setPestana("todos"); setFiltros(SIN_FILTROS); })}
          icono={Users}
          tono="primary"
          etiqueta="Socios"
          valor={personas}
          detalle={`${socios.length - comerciales} residenciales · ${comerciales} comerciales`}
        />
        <Kpi
          activo={pestana === "aldia"}
          onClick={() => filtrar(() => setPestana("aldia"))}
          icono={CircleCheck}
          tono="ok"
          etiqueta="Al día"
          valor={alDia.length}
          detalle={`${socios.length ? Math.round((alDia.length / socios.length) * 100) : 0}% de los socios`}
          barra={socios.length ? alDia.length / socios.length : 0}
        />
        <Kpi
          activo={pestana === "morosos"}
          onClick={() => filtrar(() => setPestana("morosos"))}
          icono={Wallet}
          tono="danger"
          etiqueta="Con deuda"
          valor={morosos.length}
          detalle={`${clp(porCobrar)} por cobrar`}
        />
        <Kpi
          activo={filtros.sinDireccion || filtros.sinTelefono}
          onClick={() => filtrar(() => { setPestana("todos"); setFiltros({ ...SIN_FILTROS, sinDireccion: sinDireccion > 0, sinTelefono: sinDireccion === 0 }); })}
          icono={MapPinOff}
          tono="warn"
          etiqueta="Datos por completar"
          valor={sinDireccion + sinTelefono}
          detalle={`${sinDireccion} sin dirección · ${sinTelefono} sin teléfono`}
        />
      </section>

      <section data-tour="socios-tabla" className={cn(card, "overflow-hidden")}>
        <div role="tablist" aria-label="Estado de la cuenta" className="flex gap-1 border-b px-2 sm:px-3">
          {(
            [
              ["todos", "Todos", socios.length, "neutral"],
              ["aldia", "Al día", alDia.length, "ok"],
              ["morosos", "Con deuda", morosos.length, "danger"],
              ["inactivos", "Inactivos", inactivos.length, "neutral"],
            ] as const
          ).map(([v, texto, cuantos, tono]) => {
            const on = pestana === v;
            return (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => filtrar(() => setPestana(v))}
                className={cn(
                  "relative flex h-12 min-w-0 items-center justify-center gap-1.5 rounded-t-lg px-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors outline-none hover:bg-[#faf9ff] focus-visible:bg-[#f3f0ff] max-sm:flex-1 sm:gap-2 sm:px-3.5 sm:text-[13.5px]",
                  on ? "text-[#1d0f86]" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {v === "morosos" ? (
                  <>
                    <span className="sm:hidden">Deuda</span>
                    <span className="max-sm:hidden">{texto}</span>
                  </>
                ) : (
                  texto
                )}
                <span
                  className={cn(
                    "min-w-6 rounded-full px-1.5 py-px text-center text-[11.5px] font-bold",
                    on && tono === "danger" ? "bg-[#fdecef] text-[#b3122e]" : on && tono === "ok" ? "bg-[#e3f9ee] text-[#0b7a46]" : on ? "bg-[#efeafe] text-primary" : "bg-muted text-muted-foreground"
                  )}
                >
                  {cuantos}
                </span>
                {on && <span className="absolute inset-x-2 -bottom-px h-[2.5px] rounded-full bg-primary" />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
          <div data-tour="socios-buscar" className="relative min-w-0 flex-1 sm:w-[340px] sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={buscador}
              value={busqueda}
              onChange={(e) => filtrar(() => setBusqueda(e.target.value))}
              placeholder="Nombre, RUT, teléfono o N.º"
              aria-label="Buscar socio"
              className="h-9 rounded-lg pr-9 pl-9"
            />
            {busqueda ? (
              <button type="button" aria-label="Limpiar búsqueda" onClick={() => filtrar(() => setBusqueda(""))} className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted">
                <X className="size-3.5" />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-md border bg-white px-1.5 text-[11px] font-semibold text-muted-foreground max-sm:hidden">/</kbd>
            )}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline" className="h-9 rounded-lg sm:ml-auto" data-tour="socios-filtros">
                  <ListFilter className="size-4" />
                  Filtros
                  {chips.length > 0 && <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-white">{chips.length}</span>}
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Tipo de arranque</DropdownMenuLabel>
                {(
                  [
                    ["todos", "Todos"],
                    ["RESIDENCIAL", "Residencial"],
                    ["COMERCIAL", "Comercial"],
                  ] as const
                ).map(([v, texto]) => (
                  <DropdownMenuItem key={v} closeOnClick={false} onClick={() => filtrar(() => setFiltros({ ...filtros, uso: v }))}>
                    {texto}
                    {filtros.uso === v && <Check className="ml-auto text-primary" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Calidad</DropdownMenuLabel>
                {(
                  [
                    ["todos", "Todos"],
                    ["SOCIO", "Socios"],
                    ["USUARIO", "Usuarios"],
                  ] as const
                ).map(([v, texto]) => (
                  <DropdownMenuItem key={v} closeOnClick={false} onClick={() => filtrar(() => setFiltros({ ...filtros, tipo: v }))}>
                    {texto}
                    {filtros.tipo === v && <Check className="ml-auto text-primary" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuLabel>Mostrar solo</DropdownMenuLabel>
                {(
                  [
                    ["sinDireccion", "Sin dirección"],
                    ["sinTelefono", "Sin teléfono"],
                    ["sinPortal", "Sin cuenta en el portal"],
                    ["sinNumero", "Sin número de arranque"],
                  ] as const
                ).map(([k, texto]) => (
                  <DropdownMenuItem key={k} closeOnClick={false} onClick={() => filtrar(() => setFiltros({ ...filtros, [k]: !filtros[k] }))}>
                    {texto}
                    {filtros[k] && <Check className="ml-auto text-primary" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-[#fbfaff] px-4 py-2">
            {chips.map((c) => (
              <span key={c.texto} className="flex h-7 items-center gap-1 rounded-full bg-[#efeafe] pr-1 pl-3 text-[12.5px] font-semibold text-primary">
                {c.texto}
                <button type="button" aria-label={`Quitar filtro ${c.texto}`} onClick={() => filtrar(c.quitar)} className="grid size-5 place-items-center rounded-full hover:bg-primary/10">
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
            <button type="button" onClick={() => filtrar(() => setFiltros(SIN_FILTROS))} className="text-[12.5px] font-medium text-muted-foreground hover:text-foreground">
              Limpiar filtros
            </button>
          </div>
        )}

        {/* PC y tablet: tabla que suelta columnas según el ancho, sin scroll lateral. */}
        {visibles.length > 0 && (
          <table className="w-full table-fixed text-[13.5px] max-md:hidden">
            <thead className="bg-[#fbfaff] text-left text-[12.5px] font-semibold text-muted-foreground">
              <tr className="border-b">
                <th className="w-12 py-2.5 pl-4">
                  <Checkbox aria-label="Seleccionar página" checked={todaLaPagina} indeterminate={parteDeLaPagina} onCheckedChange={marcarPagina} />
                </th>
                <Th className="w-[36%] lg:w-[32%] 2xl:w-[26%]" onClick={() => ordenar("nombre")} activo={orden.k === "nombre"} asc={orden.asc}>
                  Socio
                </Th>
                <th className="w-[13%] px-3 font-semibold max-2xl:hidden">RUT</th>
                <th className="px-3 font-semibold">Contacto</th>
                <th className="px-3 font-semibold max-lg:hidden">Dirección</th>
                <Th className="w-[180px]" onClick={() => ordenar("deuda")} activo={orden.k === "deuda"} asc={orden.asc}>
                  Cuenta
                </Th>
                <th className="w-[88px] pr-4" />
              </tr>
            </thead>
            <tbody>
              {visibles.map((s) => {
                const on = marcados.has(s.id);
                return (
                  <tr key={s.id} onClick={() => setFichaId(s.id)} className={cn("cursor-pointer border-b transition-colors last:border-0", on ? "bg-[#f6f3ff]" : "hover:bg-[#fbfaff]")}>
                    <td className="py-3 pl-4" onClick={(e) => e.stopPropagation()}>
                      <Checkbox aria-label={`Seleccionar a ${s.nombre}`} checked={on} onCheckedChange={() => marcar(s.id)} />
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar nombre={s.nombre} />
                        <div className="min-w-0">
                          <button type="button" className="block max-w-full truncate text-left font-semibold">
                            {s.nombre}
                          </button>
                          <p className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
                            {s.numeroCliente && <span className="flex-none">N.º {s.numeroCliente}</span>}
                            {s.rut && <span className="truncate 2xl:hidden">· {formatearRut(s.rut)}</span>}
                            <Etiquetas s={s} />
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="truncate px-3 py-3 text-muted-foreground tabular-nums max-2xl:hidden">{formatearRut(s.rut)}</td>
                    <td className="px-3 py-3">
                      <Telefono s={s} />
                      <div className="mt-0.5 truncate text-[12px] lg:hidden">
                        <Direccion s={s} />
                      </div>
                    </td>
                    <td className="truncate px-3 py-3 max-lg:hidden">
                      <Direccion s={s} />
                    </td>
                    <td className="px-3 py-3">
                      <Cuenta s={s} />
                    </td>
                    <td className="pr-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end">{menu(s)}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {/* Celular: lista de tarjetas. */}
        <div className="md:hidden">
          {visibles.length > 0 && (
            <label className="flex items-center gap-3 border-b bg-[#fbfaff] px-4 py-2.5 text-[12.5px] font-semibold text-muted-foreground">
              <Checkbox checked={todaLaPagina} indeterminate={parteDeLaPagina} onCheckedChange={marcarPagina} />
              Seleccionar esta página
            </label>
          )}
          <ul>
            {visibles.map((s) => {
              const on = marcados.has(s.id);
              return (
                <li key={s.id} className={cn("flex gap-3 border-b px-4 py-4 last:border-0", on && "bg-[#f6f3ff]")}>
                  <Checkbox aria-label={`Seleccionar a ${s.nombre}`} checked={on} onCheckedChange={() => marcar(s.id)} className="mt-2.5" />
                  <button type="button" onClick={() => setFichaId(s.id)} className="min-w-0 flex-1 text-left">
                    <div className="flex items-start gap-2">
                      <Avatar nombre={s.nombre} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-semibold">{s.nombre}</p>
                        <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                          {s.numeroCliente && <span>N.º {s.numeroCliente}</span>}
                          <Etiquetas s={s} />
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex items-end justify-between gap-3">
                      <div className="min-w-0 space-y-0.5 text-[12.5px]">
                        <Telefono s={s} />
                        <p className="truncate">
                          <Direccion s={s} />
                        </p>
                      </div>
                      <div className="flex-none text-right">
                        <Cuenta s={s} />
                      </div>
                    </div>
                  </button>
                  <div className="-mr-2">{menu(s)}</div>
                </li>
              );
            })}
          </ul>
        </div>

        {visibles.length === 0 && (
          <div className="px-6 py-16 text-center">
            <p className="font-semibold">
              {socios.length === 0 ? "Carga a tus socios" : pestana === "inactivos" && inactivos.length === 0 ? "No hay socios inactivos" : "Ningún socio coincide"}
            </p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {socios.length === 0
                ? "Importa tu padrón o agrégalos uno por uno."
                : pestana === "inactivos" && inactivos.length === 0
                  ? "Cuando marques a un socio como inactivo aparecerá aquí."
                  : "Prueba con otro nombre, RUT o quita algún filtro."}
            </p>
            {socios.length === 0 && (
              <Button variant="outline" className="mt-4 rounded-lg" onClick={() => setImportando(true)}>
                <Upload className="size-4" />
                Importar desde Excel
              </Button>
            )}
          </div>
        )}

        {/* El paginador va a la izquierda: a la derecha quedan los botones flotantes de ayuda. */}
        <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-4 py-3 text-[13px] text-muted-foreground">
          <span>
            Mostrando{" "}
            <b className="text-foreground">
              {filtrados.length ? (actual - 1) * porPagina + 1 : 0}–{Math.min(actual * porPagina, filtrados.length)}
            </b>{" "}
            de <b className="text-foreground">{filtrados.length}</b>
          </span>
          <div className="flex items-center gap-2">
            Por página
            <Select value={String(porPagina)} onValueChange={(v) => filtrar(() => setPorPagina(Number(v)))}>
              <SelectTrigger className="h-8 w-[70px] rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[12, 25, 50].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {paginas > 1 && (
            <nav aria-label="Páginas" className="flex flex-wrap items-center gap-1">
              <Button variant="ghost" size="icon" className="size-8 rounded-lg" disabled={actual === 1} aria-label="Página anterior" onClick={() => setPagina(actual - 1)}>
                <ChevronLeft className="size-4" />
              </Button>
              {numeros(actual, paginas).map((p, i) =>
                p === null ? (
                  <span key={`hueco-${i}`} className="px-1">
                    …
                  </span>
                ) : (
                  <button
                    key={p}
                    type="button"
                    aria-current={p === actual ? "page" : undefined}
                    onClick={() => setPagina(p)}
                    className={cn("grid size-8 place-items-center rounded-lg text-[13px] font-semibold", p === actual ? "bg-primary text-white" : "text-foreground hover:bg-muted")}
                  >
                    {p}
                  </button>
                )
              )}
              <Button variant="ghost" size="icon" className="size-8 rounded-lg" disabled={actual === paginas} aria-label="Página siguiente" onClick={() => setPagina(actual + 1)}>
                <ChevronRight className="size-4" />
              </Button>
            </nav>
          )}
        </footer>
      </section>

      {ids.length > 0 && (
        <div
          role="toolbar"
          aria-label="Acciones para los seleccionados"
          className="fixed bottom-5 left-1/2 z-40 flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 animate-in flex-wrap items-center justify-center gap-1 rounded-2xl bg-[#1d0f86] p-1.5 pl-4 text-[13px] text-white shadow-[0_16px_40px_-12px_rgb(29_15_134/0.6)] fade-in slide-in-from-bottom-3 max-sm:bottom-3 max-sm:pl-1.5"
        >
          <span className="pr-2 font-semibold whitespace-nowrap">
            {ids.length} {ids.length === 1 ? "seleccionado" : "seleccionados"}
          </span>
          {ids.length < filtrados.length && (
            <button type="button" onClick={() => setMarcados(new Set(filtrados.map((s) => s.id)))} className="mr-1 font-semibold whitespace-nowrap text-[#7ef0c0] hover:underline max-sm:hidden">
              Seleccionar los {filtrados.length}
            </button>
          )}
          <span className="mx-1 h-5 w-px bg-white/20" />
          <BotonLote onClick={() => setComunicando(seleccion)}>
            <Megaphone className="size-4" />
            Comunicado
          </BotonLote>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <BotonLote disabled={pendiente}>
                  Cambiar tipo
                  <ChevronDown className="size-3.5 opacity-70" />
                </BotonLote>
              }
            />
            <DropdownMenuContent side="top" className="w-48">
              <DropdownMenuItem onClick={() => hacer(() => cambiarUsoSocios(ids, "RESIDENCIAL"), "Marcados como residenciales")}>
                <Home /> Residencial
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => hacer(() => cambiarUsoSocios(ids, "COMERCIAL"), "Marcados como comerciales")}>
                <Store /> Comercial
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <BotonLote disabled={pendiente}>
                  Más
                  <ChevronDown className="size-3.5 opacity-70" />
                </BotonLote>
              }
            />
            <DropdownMenuContent side="top" align="end" className="w-56">
              <DropdownMenuItem onClick={() => setInvitando(seleccion)}>
                <Send /> Invitar al portal
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportar(seleccion)}>
                <ArrowDownToLine /> Exportar selección
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => hacer(() => marcarConsentimientoWhatsapp(ids, true), "Marcados: aceptan WhatsApp")}>
                <MessageCircle /> Aceptan WhatsApp
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => hacer(() => marcarConsentimientoWhatsapp(ids, false), "Marcados: sin WhatsApp automáticos")}>
                <MessageCircleOff /> Sin WhatsApp
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {seleccion.some((s) => !s.activo) && (
                <DropdownMenuItem onClick={() => hacer(() => activarSocios(ids), "Quedaron activos")}>
                  <UserCheck /> Marcar activos
                </DropdownMenuItem>
              )}
              {seleccion.some((s) => s.activo) && (
                <DropdownMenuItem onClick={() => void desactivarSeleccion()}>
                  <UserX /> Marcar inactivos
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <button type="button" aria-label="Quitar selección" onClick={() => setMarcados(new Set())} className="ml-1 grid size-8 flex-none place-items-center rounded-xl hover:bg-white/10">
            <X className="size-4" />
          </button>
        </div>
      )}

      <FichaSocioSheet
        socio={ficha}
        onCerrar={() => setFichaId(null)}
        onEditar={() => {
          if (!elegido) return;
          setFichaId(null);
          setForm({ abierto: true, socio: elegido });
        }}
      />
      <SocioDialog abierto={form.abierto} onAbiertoChange={(v) => setForm((f) => ({ ...f, abierto: v }))} socio={form.socio} socios={socios} conSii={conSii} rutInicial={rutInicial} />
      <ImportarSociosDialog abierto={importando} onAbiertoChange={setImportando} />
      <InvitarPortalDialog abierto={invitando !== null} onAbiertoChange={(v) => !v && setInvitando(null)} socios={invitando ?? []} comite={comite} urlSolicitud={urlSolicitud} />
      {comunicando && <ComunicadoSociosDialog socios={comunicando} comite={comite.nombre} onCerrar={() => setComunicando(null)} />}
      {restableciendo && <RestablecerClaveDialog comite={comite} socio={restableciendo} onCerrar={() => setRestableciendo(null)} />}
      {dialogo}
    </div>
  );
}

/* ─────────── Piezas ─────────── */

/** La primera, la última y la actual con una a cada lado; los huecos van como null. */
function numeros(actual: number, total: number): (number | null)[] {
  const orden = [...new Set([1, total, actual - 1, actual, actual + 1])].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  return orden.flatMap((n, i) => (i > 0 && n - orden[i - 1] > 1 ? [null, n] : [n]));
}

const TONOS = {
  primary: { caja: "bg-[#efeafe] text-primary", anillo: "ring-primary/40", barra: "bg-primary" },
  ok: { caja: "bg-[#e3f9ee] text-[#0b7a46]", anillo: "ring-[#1faa63]/40", barra: "bg-[#1faa63]" },
  danger: { caja: "bg-[#fdecef] text-[#c8102e]", anillo: "ring-[#c8102e]/30", barra: "bg-[#c8102e]" },
  warn: { caja: "bg-[#fff1d6] text-[#8a5a00]", anillo: "ring-[#e0a100]/40", barra: "bg-[#e0a100]" },
} as const;

function Kpi({
  icono: Icono,
  tono,
  etiqueta,
  valor,
  detalle,
  barra,
  activo,
  onClick,
}: {
  icono: React.ElementType;
  tono: keyof typeof TONOS;
  etiqueta: string;
  valor: number;
  detalle: string;
  barra?: number;
  activo: boolean;
  onClick: () => void;
}) {
  const t = TONOS[tono];
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={cn(card, "group flex items-start gap-3 p-4 text-left transition-all hover:-translate-y-px focus-visible:ring-2 focus-visible:outline-none", activo && cn("bg-[#fdfcff] ring-2", t.anillo))}
    >
      <span className={cn("grid size-10 flex-none place-items-center rounded-xl max-sm:hidden", t.caja)}>
        <Icono className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-muted-foreground">{etiqueta}</span>
        <span className="block text-[26px] leading-tight font-bold tracking-tight tabular-nums">{valor}</span>
        <span className="block text-[12.5px] text-muted-foreground">{detalle}</span>
        {barra !== undefined && (
          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-muted">
            <span className={cn("block h-full rounded-full", t.barra)} style={{ width: `${barra * 100}%` }} />
          </span>
        )}
      </span>
      <ChevronRight className="mt-1 size-4 flex-none text-muted-foreground/50 transition-colors group-hover:text-muted-foreground max-sm:hidden" />
    </button>
  );
}

function Avatar({ nombre }: { nombre: string }) {
  return <span className="grid size-9 flex-none place-items-center rounded-full bg-[#efeafe] text-[12px] font-bold text-primary">{iniciales(nombre)}</span>;
}

function Etiquetas({ s }: { s: SocioFila }) {
  return (
    <>
      {s.tipo === "USUARIO" && <span className="flex-none rounded bg-muted px-1.5 text-[10.5px] font-semibold">Usuario</span>}
      {s.uso === "COMERCIAL" && <span className="flex-none rounded bg-[#eef6ff] px-1.5 text-[10.5px] font-semibold text-[#1d5fa8]">Comercial</span>}
      {!s.activo && <span className="flex-none rounded bg-muted px-1.5 text-[10.5px] font-semibold">Inactivo</span>}
    </>
  );
}

function Telefono({ s }: { s: SocioFila }) {
  if (!s.telefono) return <span className="text-[12.5px] font-semibold text-[#8a5a00]">Falta teléfono</span>;
  return <span className="whitespace-nowrap tabular-nums">{formatearTelefono(s.telefono)}</span>;
}

function Direccion({ s }: { s: SocioFila }) {
  return s.direccion ? (
    <span className="text-muted-foreground">{s.direccion}</span>
  ) : (
    <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#8a5a00]">
      <MapPinOff className="size-3.5" />
      Falta dirección
    </span>
  );
}

function Th({ children, onClick, activo, asc, className }: { className?: string; children: React.ReactNode; onClick: () => void; activo: boolean; asc: boolean }) {
  return (
    <th className={cn("px-3", className)} aria-sort={activo ? (asc ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={onClick} className={cn("-ml-1.5 flex items-center gap-1 rounded px-1.5 py-1 font-semibold hover:text-foreground", activo && "text-foreground")}>
        {children}
        <ArrowUpDown className={cn("size-3.5", !activo && "opacity-40")} />
      </button>
    </th>
  );
}

function Cuenta({ s }: { s: SocioFila }) {
  const cortado = s.cortado && <span className="rounded bg-[#1d0f86] px-1.5 text-[10.5px] font-bold text-white">Cortado</span>;
  if (!s.deudaVencida)
    return (
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e3f9ee] px-2 py-0.5 text-[12px] font-semibold text-[#0b7a46]">
          <span className="size-1.5 rounded-full bg-[#1faa63]" />
          Al día
        </span>{" "}
        {cortado}
        {s.ultimoPago && <p className="mt-0.5 text-[11.5px] text-muted-foreground">Pagó el {diaCorto.format(new Date(s.ultimoPago))}</p>}
      </div>
    );
  const grave = s.diasAtraso >= 60;
  return (
    <div>
      <p className={cn("font-bold tabular-nums", grave ? "text-[#b3122e]" : "text-[#9a3412]")}>Debe {clp(s.deudaVencida)}</p>
      <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground max-md:justify-end">
        <span className={cn("rounded px-1.5 text-[10.5px] font-bold", grave ? "bg-[#fdecef] text-[#b3122e]" : "bg-[#fff1e3] text-[#9a3412]")}>
          {s.diasAtraso} {s.diasAtraso === 1 ? "día" : "días"}
        </span>
        {s.boletasVencidas} {s.boletasVencidas === 1 ? "boleta" : "boletas"}
        {cortado}
      </p>
    </div>
  );
}

function BotonLote({ children, className, ...p }: React.ComponentProps<"button">) {
  return (
    <button type="button" {...p} className={cn("flex h-8 flex-none items-center gap-1.5 rounded-xl px-3 font-medium whitespace-nowrap hover:bg-white/10 aria-expanded:bg-white/10", className)}>
      {children}
    </button>
  );
}
