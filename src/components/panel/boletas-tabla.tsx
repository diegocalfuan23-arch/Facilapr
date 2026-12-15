"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  ChevronDown,
  CircleCheck,
  Clock,
  Download,
  Ellipsis,
  FileText,
  History,
  ListPlus,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { anularBoleta, eliminarBoleta, enviarBoletaPorWhatsApp } from "@/app/panel/boletas/actions";
import { consultarBoletas } from "@/app/panel/boletas/consulta-actions";
import { BoletaForm, clp, DeudaDialog, EnviarUnoDialog, ImportarDialog, ImprimirDialog, WhatsAppDialog } from "@/components/panel/boletas/dialogos";
import { CargosDialog } from "@/components/panel/cargos-dialog";
import { PagoDialog } from "@/components/panel/pago-dialog";
import { Paginador } from "@/components/panel/paginador";
import type { OpcionSocio } from "@/components/panel/socio-buscador";
import { Button } from "@/components/ui/button";
import { useConfirmar } from "@/components/ui/confirmar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { INTERVALO_RAPIDO } from "@/lib/avisos-datos";
import { formatearPeriodo, saldo } from "@/lib/boletas";
import { formatearRut } from "@/lib/formato";
import { cn } from "@/lib/utils";
import type { CupoWhatsapp } from "@/lib/whatsapp-cupo-comun";
import {
  enlaceWhatsApp,
  mensajeBoleta,
  PLANTILLA_POR_DEFECTO,
  primerNombre,
  telefonoValidoParaWhatsApp,
  type DatosComiteWhatsApp,
  type PlantillaBoleta,
} from "@/lib/whatsapp";

type Estado = "PENDIENTE" | "PAGADA" | "VENCIDA" | "ANULADA";

export type BoletaFila = {
  id: string;
  socioId: string;
  socioNombre: string;
  socioRut: string | null;
  socioTelefono: string | null;
  socioConsentimiento: boolean;
  periodo: string;
  montoTotal: number;
  montoPagado: number;
  estado: Estado;
  fechaEmision: Date;
  fechaVencimiento: Date;
  lecturaAnterior: number | null;
  lecturaActual: number | null;
  consumoM3: number | null;
  observacion: string | null;
  /** Enlace firmado al recibo en PDF. */
  reciboUrl: string;
  /** Su boleta electrónica del SII, si ya se emitió. Solo en los planes con SII. */
  sii?: { id: string; folio: number; estado: string; prueba: boolean } | null;
};

export type SocioOpcion = OpcionSocio;

/**
 * wa.me no avisa si el mensaje salió, así que "enviada" es lo que la directiva
 * tocó desde este navegador. Se guarda aquí (no en la base) para no exigir un
 * cambio de esquema; si hace falta compartirlo entre usuarios, pasa a columna.
 */
const CLAVE_ENVIADAS = "facilapr-boletas-wa-enviadas";

/** El mensaje editado se recuerda en este navegador, igual que las enviadas. */
const CLAVE_PLANTILLA = "facilapr-boletas-wa-plantilla";

function leerPlantilla(): string {
  if (typeof window === "undefined") return PLANTILLA_POR_DEFECTO;
  try {
    return localStorage.getItem(CLAVE_PLANTILLA) ?? PLANTILLA_POR_DEFECTO;
  } catch {
    return PLANTILLA_POR_DEFECTO;
  }
}

function leerEnviadas(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const crudo = localStorage.getItem(CLAVE_ENVIADAS);
    return new Set(crudo ? (JSON.parse(crudo) as string[]) : []);
  } catch {
    return new Set();
  }
}

/** Una boleta sin saldo por pagar no se cobra por WhatsApp. */
function cobrable(b: BoletaFila) {
  return (
    (b.estado === "PENDIENTE" || b.estado === "VENCIDA") &&
    saldo(b.montoTotal, b.montoPagado) > 0
  );
}

type Pestana = "todas" | Estado;

const TARJETA = "rounded-2xl border border-border/70 bg-white shadow-[0_1px_2px_rgb(29_15_134/0.04),0_8px_24px_-12px_rgb(29_15_134/0.12)]";
const POR_PAGINA = 12;

const fecha = new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "2-digit", year: "numeric" });
const vence = (b: BoletaFila) => fecha.format(new Date(b.fechaVencimiento));

const ESTADO: Record<Estado, { l: string; c: string; i: React.ElementType }> = {
  PENDIENTE: { l: "Pendiente", c: "bg-[#fff1d6] text-[#8a5a00]", i: Clock },
  VENCIDA: { l: "Vencida", c: "bg-[#fdecef] text-[#b3122e]", i: TriangleAlert },
  PAGADA: { l: "Pagada", c: "bg-[#e3f9ee] text-[#0b7a46]", i: CircleCheck },
  ANULADA: { l: "Anulada", c: "bg-muted text-muted-foreground", i: Ban },
};

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** El PDF se abre en este mismo dominio: el enlace firmado trae el de producción. */
const rutaPdf = (url: string) => {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
};
const abrir = (url: string) => window.open(url, "_blank", "noopener");

type Acciones = Record<"ver" | "pdf" | "wa" | "pagar" | "editar" | "cargos" | "anular" | "eliminar", (b: BoletaFila) => void>;

export function BoletasTabla({
  boletas: boletasIniciales,
  socios: sociosIniciales,
  tarifas,
  tarifasComercial,
  comite,
  envioAutomatico: envioIniciales,
  cupoWhatsapp: cupoIniciales,
  plantillaBoleta,
  vencidaActiva,
}: {
  boletas: BoletaFila[];
  socios: SocioOpcion[];
  tarifas: { cargoFijo: number; valorM3: number } | null;
  /** Tarifa de los arranques comerciales, si el comité la definió. */
  tarifasComercial: { cargoFijo: number; valorM3: number } | null;
  comite: DatosComiteWhatsApp;
  /** Si es true, "Enviar por WhatsApp" manda el mensaje por la API en vez de abrir wa.me. */
  envioAutomatico: boolean;
  /** Mensajes automáticos del mes (null si el envío por API no está activo). */
  cupoWhatsapp: CupoWhatsapp | null;
  /** Plantilla de Meta que usa el envío automático: de ella depende el texto de la vista previa. */
  plantillaBoleta: PlantillaBoleta;
  /** Las boletas vencidas se avisan con el recordatorio `boleta_vencida` (está aprobado y activo). */
  vencidaActiva: boolean;
}) {
  // Parte con lo que trajo el servidor y se actualiza sola: cada 10 segundos, al volver a la pestaña y tras cada cambio.
  const { data } = useQuery({
    queryKey: ["boletas"],
    queryFn: () => consultarBoletas(),
    initialData: { boletas: boletasIniciales, socios: sociosIniciales, cupoWhatsapp: cupoIniciales, envioAutomatico: envioIniciales },
    refetchInterval: INTERVALO_RAPIDO,
  });
  const { boletas, socios, cupoWhatsapp, envioAutomatico } = data;
  const cliente = useQueryClient();
  const volverAPedir = useCallback(() => void cliente.invalidateQueries({ queryKey: ["boletas"] }), [cliente]);

  const [busqueda, setBusqueda] = useState("");
  const [pestana, setPestana] = useState<Pestana>("todas");
  const [periodo, setPeriodo] = useState("todos");
  const [pagina, setPagina] = useState(1);
  const buscador = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<{ boleta?: BoletaFila } | null>(null);
  const [conDeuda, setConDeuda] = useState(false);
  const [importando, setImportando] = useState(false);
  const [imprimiendo, setImprimiendo] = useState(false);
  const [enLoteAbierto, setEnLoteAbierto] = useState(false);
  const [verId, setVerId] = useState<string | null>(null);
  const [pagoId, setPagoId] = useState<string | null>(null);
  const [cargosId, setCargosId] = useState<string | null>(null);
  const [envioId, setEnvioId] = useState<string | null>(null);
  const [plantilla, setPlantillaEstado] = useState<string>(leerPlantilla);
  const [enviadas, setEnviadas] = useState<Set<string>>(leerEnviadas);
  const { confirmar, dialogo } = useConfirmar();

  function cambiarPlantilla(texto: string) {
    setPlantillaEstado(texto);
    try {
      localStorage.setItem(CLAVE_PLANTILLA, texto);
    } catch {
      // Sin almacenamiento el cambio vale solo mientras la página siga abierta.
    }
  }
  const [, iniciar] = useTransition();

  // Boletas cuyo mensaje se está mandando por la API en este momento.
  const [enviando, setEnviando] = useState<Set<string>>(new Set());
  const [enLote, setEnLote] = useState(false);
  const detenerLote = useRef(false);

  function marcarEnviada(id: string) {
    setEnviadas((prev) => {
      const sig = new Set(prev).add(id);
      try {
        localStorage.setItem(CLAVE_ENVIADAS, JSON.stringify([...sig]));
      } catch {
        // Sin almacenamiento: el estado vive solo mientras la página siga abierta.
      }
      return sig;
    });
  }

  /** Manda la boleta como mensaje por la API. Devuelve si salió; `avisar` apaga el aviso individual en los envíos en lote. */
  async function enviarPorApi(b: BoletaFila, avisar = true) {
    setEnviando((prev) => new Set(prev).add(b.id));
    const r = await enviarBoletaPorWhatsApp(b.id).catch(
      () => ({ ok: false, error: "No pudimos enviar el mensaje. Vuelve a intentarlo." }) as const
    );
    setEnviando((prev) => {
      const sig = new Set(prev);
      sig.delete(b.id);
      return sig;
    });
    if (r.ok) {
      marcarEnviada(b.id);
      if (avisar) toast.success(`Enviada a ${primerNombre(b.socioNombre)}`);
      return true;
    }
    // Se acabaron los mensajes automáticos del plan este mes: se envía a mano con wa.me.
    if ("sinCupo" in r && r.sinCupo) {
      if (avisar && b.socioTelefono) {
        toast.info(r.error);
        window.open(enlaceWhatsApp(b.socioTelefono, mensajeBoleta(comite, b, plantilla)), "_blank", "noopener");
        marcarEnviada(b.id);
        return true;
      }
      return "sinCupo" as const;
    }
    if (avisar) toast.error(r.error);
    return false;
  }

  /** De a una, para no saturar a WhatsApp ni a la base. */
  async function enviarTodas(lista: BoletaFila[]) {
    const pendientes = lista.filter(
      (b) => telefonoValidoParaWhatsApp(b.socioTelefono) && !enviadas.has(b.id)
    );
    let salieron = 0;
    let sinCupo = false;
    detenerLote.current = false;
    setEnLote(true);
    for (const b of pendientes) {
      if (detenerLote.current) break;
      const r = await enviarPorApi(b, false);
      if (r === "sinCupo") {
        sinCupo = true;
        break;
      }
      if (r) salieron++;
    }
    setEnLote(false);
    if (detenerLote.current) {
      toast.info(`Envío detenido: ${salieron} enviadas`);
      return;
    }
    const fallaron = pendientes.length - salieron;
    if (sinCupo) toast.info(`${salieron} enviadas. Se acabaron los mensajes automáticos de este mes: el resto se envía a mano, una por una.`);
    else if (fallaron === 0) toast.success(`${salieron} boletas enviadas`);
    else toast.error(`${salieron} enviadas y ${fallaron} no salieron. Revisa y reintenta esas.`);
  }

  function enviarPorWhatsApp(b: BoletaFila) {
    if (!b.socioTelefono) return;
    if (envioAutomatico) {
      void enviarPorApi(b);
      return;
    }
    window.open(
      enlaceWhatsApp(b.socioTelefono, mensajeBoleta(comite, b, plantilla)),
      "_blank",
      "noopener"
    );
    marcarEnviada(b.id);
  }

  const periodos = useMemo(() => [...new Set(boletas.map((b) => b.periodo))].sort().reverse(), [boletas]);
  const enPeriodo = useMemo(() => (periodo === "todos" ? boletas : boletas.filter((b) => b.periodo === periodo)), [boletas, periodo]);
  const de = (e: Estado) => enPeriodo.filter((b) => b.estado === e);
  const vigentes = enPeriodo.filter((b) => b.estado !== "ANULADA");
  const porCobrar = vigentes.reduce((a, b) => a + saldo(b.montoTotal, b.montoPagado), 0);
  const cobrado = vigentes.reduce((a, b) => a + b.montoPagado, 0);

  const lista = useMemo(() => {
    const t = sinTildes(busqueda.trim()).replace(/\./g, "");
    return enPeriodo.filter(
      (b) =>
        (pestana === "todas" || b.estado === pestana) &&
        (!t || sinTildes(`${b.socioNombre} ${b.socioRut ?? ""} ${b.sii?.folio ?? ""}`).replace(/\./g, "").includes(t))
    );
  }, [enPeriodo, pestana, busqueda]);
  const totalPaginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  const paginaActual = Math.min(pagina, totalPaginas);
  const visibles = lista.slice((paginaActual - 1) * POR_PAGINA, paginaActual * POR_PAGINA);

  const porId = (id: string | null) => (id ? (boletas.find((b) => b.id === id) ?? null) : null);
  const ver = porId(verId);
  const enPago = porId(pagoId);
  const enCargos = porId(cargosId);
  const enEnvio = porId(envioId);
  const prueba = boletas.some((b) => b.sii?.prueba);
  const sinSocios = socios.length === 0;

  function filtrar(f: () => void) {
    f();
    setPagina(1);
  }

  // Atajos: «/» busca y «N» crea una boleta.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable], [role=dialog]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        buscador.current?.focus();
      } else if (e.key.toLowerCase() === "n" && !sinSocios) {
        e.preventDefault();
        setForm({});
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [sinSocios]);

  function cambiarBoleta(accion: typeof anularBoleta, b: BoletaFila, listo: string) {
    iniciar(async () => {
      const r = await accion(b.id);
      volverAPedir();
      if (r.ok) toast.success(listo);
      else toast.error(r.error);
    });
  }
  const resumen = (b: BoletaFila) => `${b.socioNombre} · ${formatearPeriodo(b.periodo)} · ${clp(b.montoTotal)}.`;

  const acciones: Acciones = {
    ver: (b) => setVerId(b.id),
    pdf: (b) => abrir(b.reciboUrl),
    wa: (b) => setEnvioId(b.id),
    pagar: (b) => setPagoId(b.id),
    editar: (b) => setForm({ boleta: b }),
    cargos: (b) => setCargosId(b.id),
    anular: async (b) => {
      if (await confirmar({ titulo: "¿Anular esta boleta?", descripcion: resumen(b), boton: "Anular" })) cambiarBoleta(anularBoleta, b, "Boleta anulada");
    },
    eliminar: async (b) => {
      if (!(await confirmar({ titulo: "¿Eliminar esta boleta?", descripcion: `${resumen(b)} No se puede deshacer.`, boton: "Eliminar" }))) return;
      setVerId(null);
      cambiarBoleta(eliminarBoleta, b, "Boleta eliminada");
    },
  };

  const menu = (b: BoletaFila) => <Menu b={b} a={acciones} enviada={enviadas.has(b.id)} />;
  const chip = (b: BoletaFila) => <EstadoChip b={b} enviada={enviadas.has(b.id)} />;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-2.5 text-[26px] leading-tight font-bold tracking-[-0.02em] text-[#1d0f86]">
            Boletas
            {prueba ? (
              <span title="Las boletas se emiten en el ambiente de certificación del SII y no tienen valor tributario." className="inline-flex items-center gap-1.5 rounded-full border border-[#f1dca8] bg-[#fff8e8] px-2.5 py-0.5 text-[12px] font-semibold tracking-normal text-[#8a5a00]">
                <span className="size-1.5 rounded-full bg-[#e0a100]" />
                SII en pruebas
              </span>
            ) : null}
          </h1>
          {cupoWhatsapp && cupoWhatsapp.limite ? (
            <p className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
              <MessageCircle className="size-3.5" aria-hidden />
              <span>
                <b className="text-foreground">{cupoWhatsapp.restantes}</b> de {cupoWhatsapp.limite} mensajes
              </span>
              <span aria-hidden className="h-1.5 w-16 overflow-hidden rounded-full bg-[#efeafe]">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, ((cupoWhatsapp.restantes ?? 0) / cupoWhatsapp.limite) * 100)}%` }} />
              </span>
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="outline" data-tour="bol-imprimir" className="h-10 rounded-xl bg-white max-sm:flex-1">
                  Más
                  <ChevronDown className="opacity-60" />
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem disabled={periodos.length === 0} onClick={() => setImprimiendo(true)}>
                <Printer /> Imprimir recibos
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setImportando(true)}>
                <Upload /> Importar CSV o Excel
              </DropdownMenuItem>
              <DropdownMenuItem disabled={sinSocios} onClick={() => setConDeuda(true)}>
                <History /> Deuda anterior
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" data-tour="bol-whatsapp" className="h-10 rounded-xl bg-white max-sm:flex-1" disabled={!enPeriodo.some(cobrable)} onClick={() => setEnLoteAbierto(true)}>
            <MessageCircle className="text-[#1faa63]" />
            Enviar por WhatsApp
          </Button>
          <Button data-tour="bol-nueva" className="h-10 rounded-xl px-4 shadow-[0_6px_16px_-6px_rgb(54_7_243/0.6)] max-sm:w-full" disabled={sinSocios} onClick={() => setForm({})}>
            <Plus />
            Nueva boleta
            <kbd className="ml-1 rounded-md bg-white/20 px-1.5 text-[11px] font-semibold max-sm:hidden">N</kbd>
          </Button>
        </div>
      </header>

      {sinSocios ? (
        <p className="flex items-center gap-2 rounded-xl border border-[#f1dca8] bg-[#fffaf0] px-4 py-3 text-[13.5px] font-semibold text-[#5c3b00]">
          <TriangleAlert className="size-4" /> Primero carga a tus socios.
        </p>
      ) : null}

      <section data-tour="bol-kpis" aria-label="Resumen" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi icono={Receipt} tono="primary" etiqueta="Boletas" valor={String(enPeriodo.length)} activo={pestana === "todas"} onClick={() => filtrar(() => setPestana("todas"))} />
        <Kpi icono={Wallet} tono="warn" etiqueta="Por cobrar" valor={clp(porCobrar)} activo={pestana === "PENDIENTE"} onClick={() => filtrar(() => setPestana("PENDIENTE"))} />
        <Kpi icono={CircleCheck} tono="ok" etiqueta="Cobrado" valor={clp(cobrado)} activo={pestana === "PAGADA"} onClick={() => filtrar(() => setPestana("PAGADA"))} />
        <Kpi icono={TriangleAlert} tono="danger" etiqueta="Vencidas" valor={String(de("VENCIDA").length)} activo={pestana === "VENCIDA"} onClick={() => filtrar(() => setPestana("VENCIDA"))} />
      </section>

      <section className={cn(TARJETA, "overflow-hidden")}>
        <div data-tour="bol-pestanas" role="tablist" aria-label="Estado" className="flex gap-1 border-b px-2 sm:px-3">
          {(
            [
              ["todas", "Todas", enPeriodo.length],
              ["PENDIENTE", "Pendientes", de("PENDIENTE").length],
              ["VENCIDA", "Vencidas", de("VENCIDA").length],
              ["PAGADA", "Pagadas", de("PAGADA").length],
              ["ANULADA", "Anuladas", de("ANULADA").length],
            ] as const
          ).map(([v, l, n]) => {
            const activa = pestana === v;
            return (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={activa}
                onClick={() => filtrar(() => setPestana(v))}
                className={cn(
                  "relative flex h-12 items-center gap-2 px-3.5 text-[13.5px] font-semibold after:absolute after:inset-x-1.5 after:-bottom-px after:h-[2.5px] after:rounded-full max-sm:h-14 max-sm:flex-1 max-sm:flex-col max-sm:justify-center max-sm:gap-0.5 max-sm:px-0 max-sm:text-[12px]",
                  activa ? "text-[#1d0f86] after:bg-primary" : "text-muted-foreground hover:bg-[#faf9ff] hover:text-foreground"
                )}
              >
                {l}
                <span className={cn("min-w-6 rounded-full px-1.5 py-px text-center text-[11px] font-bold", activa ? (v === "todas" ? "bg-[#efeafe] text-primary" : ESTADO[v].c) : "bg-muted text-muted-foreground")}>{n}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 border-b px-4 py-3">
          <div className="relative w-full sm:w-[340px]">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input ref={buscador} value={busqueda} onChange={(e) => filtrar(() => setBusqueda(e.target.value))} placeholder="Socio, RUT o folio" aria-label="Buscar boleta" className="h-9 rounded-lg pr-9 pl-9" />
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
                <Button variant="outline" className="h-9 rounded-lg max-sm:w-full sm:ml-auto">
                  <Clock />
                  {periodo === "todos" ? "Todos los meses" : formatearPeriodo(periodo)}
                  <ChevronDown className="opacity-60" />
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="max-h-80 w-52">
              {["todos", ...periodos].map((p) => (
                <DropdownMenuItem key={p} onClick={() => filtrar(() => setPeriodo(p))}>
                  {p === "todos" ? "Todos los meses" : formatearPeriodo(p)}
                  {periodo === p ? <Check className="ml-auto text-primary" /> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div data-tour="bol-tabla" className="max-md:hidden">
          <table className="w-full table-fixed text-[13.5px]">
            <thead className="bg-[#fbfaff] text-left text-[12.5px] font-semibold text-muted-foreground">
              <tr className="border-b">
                <th className="py-2.5 pl-4">Socio</th>
                <th className="w-[15%] px-3 max-lg:hidden">Período</th>
                <th className="w-[13%] px-3 max-xl:hidden">Consumo</th>
                <th className="w-[120px] px-3 text-right">Monto</th>
                <th className="w-[160px] px-3">Estado</th>
                <th className="w-[118px] px-3 max-lg:hidden">Vence</th>
                <th className="w-14 pr-4">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((b) => (
                <tr key={b.id} onClick={() => acciones.ver(b)} className={cn("cursor-pointer border-b last:border-0 hover:bg-[#fbfaff]", b.estado === "ANULADA" && "text-muted-foreground", verId === b.id && "bg-[#f6f3ff] shadow-[inset_3px_0_0_var(--primary)] hover:bg-[#f6f3ff]")}>
                  <td className="py-3 pl-4">
                    <button type="button" className="block max-w-full truncate text-left font-semibold">
                      {b.socioNombre}
                    </button>
                    <p className="truncate text-[12px] text-muted-foreground">
                      {formatearRut(b.socioRut)}
                      <span className="lg:hidden"> · {formatearPeriodo(b.periodo)}</span>
                    </p>
                  </td>
                  <td className="px-3 py-3 max-lg:hidden">{formatearPeriodo(b.periodo)}</td>
                  <td className="px-3 py-3 max-xl:hidden">
                    {b.consumoM3 !== null ? (
                      <>
                        <p className="font-semibold">{b.consumoM3} m³</p>
                        {b.lecturaAnterior !== null && b.lecturaActual !== null ? (
                          <p className="text-[12px] text-muted-foreground">
                            {b.lecturaAnterior} → {b.lecturaActual}
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-[12.5px] text-muted-foreground">{b.observacion === "Deuda anterior" ? "Deuda anterior" : "Sin lectura"}</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right">
                    <p className={cn("font-bold", b.estado === "ANULADA" && "line-through")}>{clp(b.montoTotal)}</p>
                    {b.montoPagado > 0 && b.estado !== "PAGADA" ? <p className="text-[12px] text-[#0b7a46]">pagó {clp(b.montoPagado)}</p> : null}
                    {b.consumoM3 !== null ? <p className="text-[12px] text-muted-foreground xl:hidden">{b.consumoM3} m³</p> : null}
                  </td>
                  <td className="px-3 py-3">
                    {chip(b)}
                    <p className="mt-0.5 text-[11.5px] text-muted-foreground lg:hidden">vence {vence(b)}</p>
                  </td>
                  <td className="px-3 py-3 text-muted-foreground max-lg:hidden">{vence(b)}</td>
                  <td className="pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                    {menu(b)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ul className="md:hidden">
          {visibles.map((b) => (
            <li key={b.id} className="flex items-start gap-1 border-b py-3 pr-2 pl-4 last:border-0">
              <button type="button" onClick={() => acciones.ver(b)} className="min-w-0 flex-1 text-left">
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold">{b.socioNombre}</span>
                    <span className="block text-[12px] text-muted-foreground">
                      {formatearPeriodo(b.periodo)}
                      {b.consumoM3 !== null ? ` · ${b.consumoM3} m³` : ""}
                    </span>
                  </span>
                  <span className={cn("flex-none text-[15px] font-bold", b.estado === "ANULADA" && "line-through")}>{clp(b.montoTotal)}</span>
                </span>
                <span className="mt-2 flex items-center justify-between gap-2">
                  {chip(b)}
                  <span className="text-[12px] text-muted-foreground">vence {vence(b)}</span>
                </span>
              </button>
              {menu(b)}
            </li>
          ))}
        </ul>

        {visibles.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-[#efeafe] text-primary">
              <Receipt className="size-6" />
            </span>
            <p className="mt-3 text-[15px] font-semibold">{busqueda ? `Nada para «${busqueda}»` : "No hay boletas aquí"}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">{busqueda ? "Prueba con otro nombre, RUT o folio." : "Cambia de pestaña o de mes."}</p>
            {busqueda ? (
              <Button variant="outline" size="sm" className="mt-4 rounded-lg" onClick={() => filtrar(() => setBusqueda(""))}>
                Limpiar búsqueda
              </Button>
            ) : null}
          </div>
        ) : null}

        <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-4 py-3 text-[13px] text-muted-foreground">
          <span>
            <b className="text-foreground">{lista.length}</b> {lista.length === 1 ? "boleta" : "boletas"}
          </span>
          <Paginador pagina={paginaActual} total={totalPaginas} onCambiar={setPagina} />
        </footer>
      </section>

      <Sheet open={!!ver} onOpenChange={(v) => !v && setVerId(null)}>
        <SheetContent className="gap-0 bg-white p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[640px]">
          {ver ? <Detalle b={ver} a={acciones} enviada={enviadas.has(ver.id)} /> : null}
        </SheetContent>
      </Sheet>

      {form ? <BoletaForm socios={socios} tarifas={tarifas} tarifasComercial={tarifasComercial} boleta={form.boleta} onCerrar={() => setForm(null)} /> : null}
      {conDeuda ? <DeudaDialog socios={socios} onCerrar={() => setConDeuda(false)} /> : null}
      {importando ? <ImportarDialog onCerrar={() => setImportando(false)} /> : null}
      {imprimiendo ? <ImprimirDialog boletas={boletas} onCerrar={() => setImprimiendo(false)} /> : null}
      {enLoteAbierto ? (
        <WhatsAppDialog
          boletas={enPeriodo.filter(cobrable)}
          enviadas={enviadas}
          enviando={enviando}
          onEnviar={enviarPorWhatsApp}
          automatico={envioAutomatico}
          restantes={cupoWhatsapp?.restantes ?? null}
          enLote={enLote}
          onEnviarTodas={enviarTodas}
          onDetener={() => {
            detenerLote.current = true;
          }}
          onCerrar={() => {
            // Cerrar la ventana también corta el envío en lote.
            detenerLote.current = true;
            setEnLoteAbierto(false);
          }}
        />
      ) : null}
      {enEnvio ? (
        <EnviarUnoDialog
          boleta={enEnvio}
          enviadas={enviadas}
          enviando={enviando}
          onEnviar={enviarPorWhatsApp}
          comite={comite}
          plantilla={plantilla}
          onPlantilla={cambiarPlantilla}
          automatico={envioAutomatico}
          plantillaBoleta={plantillaBoleta}
          vencidaActiva={vencidaActiva}
          onCerrar={() => setEnvioId(null)}
        />
      ) : null}
      {enPago ? <PagoDialog boleta={enPago} comite={comite} onCerrar={() => setPagoId(null)} /> : null}
      {enCargos ? <CargosDialog boleta={enCargos} onCerrar={() => setCargosId(null)} onCambio={volverAPedir} /> : null}
      {dialogo}
    </div>
  );
}

const TONO = {
  primary: { caja: "bg-[#efeafe] text-primary", aro: "ring-primary/40" },
  ok: { caja: "bg-[#e3f9ee] text-[#0b7a46]", aro: "ring-[#1faa63]/40" },
  warn: { caja: "bg-[#fff1d6] text-[#8a5a00]", aro: "ring-[#e0a100]/40" },
  danger: { caja: "bg-[#fdecef] text-[#c8102e]", aro: "ring-[#c8102e]/30" },
} as const;

function Kpi({ icono: Icono, tono, etiqueta, valor, activo, onClick }: { icono: React.ElementType; tono: keyof typeof TONO; etiqueta: string; valor: string; activo: boolean; onClick: () => void }) {
  const t = TONO[tono];
  return (
    <button type="button" aria-pressed={activo} onClick={onClick} className={cn(TARJETA, "flex items-center gap-3 p-4 text-left focus-visible:ring-2 focus-visible:outline-none", activo && cn("ring-2", t.aro))}>
      <span className={cn("grid size-10 flex-none place-items-center rounded-xl max-sm:hidden", t.caja)}>
        <Icono className="size-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] text-muted-foreground">{etiqueta}</span>
        <span className="block truncate text-[22px] leading-tight font-bold tracking-tight sm:text-[24px]">{valor}</span>
      </span>
    </button>
  );
}

function EstadoChip({ b, enviada }: { b: BoletaFila; enviada: boolean }) {
  const e = ESTADO[b.estado];
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold", e.c)}>
        <e.i className="size-3.5" />
        {e.l}
      </span>
      {enviada && b.estado !== "ANULADA" ? <MessageCircle className="size-3.5 text-[#1faa63]" aria-label="Enviada por WhatsApp" /> : null}
    </span>
  );
}

const abierta = (b: BoletaFila) => b.estado === "PENDIENTE" || b.estado === "VENCIDA";
const puedeWhatsApp = (b: BoletaFila) => cobrable(b) && telefonoValidoParaWhatsApp(b.socioTelefono);

/** Con boleta del SII se anula; sin ella, además se puede borrar. */
function Bajas({ b, a }: { b: BoletaFila; a: Acciones }) {
  return (
    <>
      {b.estado !== "ANULADA" ? (
        <DropdownMenuItem onClick={() => a.anular(b)}>
          <Ban /> Anular
        </DropdownMenuItem>
      ) : null}
      {b.sii ? null : (
        <DropdownMenuItem variant="destructive" onClick={() => a.eliminar(b)}>
          <Trash2 /> Eliminar
        </DropdownMenuItem>
      )}
    </>
  );
}

function Menu({ b, a, enviada }: { b: BoletaFila; a: Acciones; enviada: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button type="button" aria-label={`Acciones para la boleta de ${b.socioNombre}`} className="grid size-8 flex-none place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground">
            <Ellipsis className="size-4" />
          </button>
        }
      />
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={() => a.ver(b)}>
          <FileText /> Ver boleta
        </DropdownMenuItem>
        {b.estado !== "ANULADA" ? (
          <DropdownMenuItem onClick={() => a.pdf(b)}>
            <Download /> Descargar PDF
          </DropdownMenuItem>
        ) : null}
        {puedeWhatsApp(b) ? (
          <DropdownMenuItem onClick={() => a.wa(b)}>
            <MessageCircle /> {enviada ? "Reenviar" : "Enviar"} por WhatsApp
          </DropdownMenuItem>
        ) : null}
        {abierta(b) ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => a.pagar(b)}>
              <Wallet /> Registrar pago
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => a.editar(b)}>
              <Pencil /> Editar
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => a.cargos(b)}>
              <ListPlus /> Cargos y descuentos
            </DropdownMenuItem>
          </>
        ) : null}
        {b.estado === "PAGADA" ? (
          <DropdownMenuItem onClick={() => a.pagar(b)}>
            <Wallet /> Ver pagos
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <Bajas b={b} a={a} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const SII_TEXTO: Record<string, string> = { ACEPTADA: "aceptada", ENVIADA: "enviada", ENVIANDO: "enviando", FIRMADA: "sin enviar", RECHAZADA: "rechazada" };

/** La boleta abierta al costado, con el mismo PDF que recibe el socio. */
function Detalle({ b, a, enviada }: { b: BoletaFila; a: Acciones; enviada: boolean }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b px-6 pt-6 pr-12 pb-4">
        <SheetTitle className="text-[19px] font-bold text-[#1d0f86]">{b.sii ? `Boleta N.º ${b.sii.folio}` : b.observacion === "Deuda anterior" ? "Deuda anterior" : "Boleta"}</SheetTitle>
        <SheetDescription className="text-[13px]">
          {b.socioNombre} · {formatearPeriodo(b.periodo)}
        </SheetDescription>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <EstadoChip b={b} enviada={enviada} />
          {b.sii ? (
            <a href={`/panel/sii/documento/${b.sii.id}`} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold hover:underline", b.sii.estado === "RECHAZADA" ? "bg-[#fdecef] text-[#b3122e]" : "bg-[#e3f9ee] text-[#0b7a46]")}>
              <Check className="size-3.5" />
              SII{b.sii.prueba ? " pruebas" : ""} · {SII_TEXTO[b.sii.estado] ?? b.sii.estado}
            </a>
          ) : null}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto bg-[#f7f6fb] px-6 py-5">
        {b.estado === "ANULADA" ? (
          <Button variant="outline" className="h-10 rounded-xl bg-white" onClick={() => abrir(`/recibos/${b.id}`)}>
            <FileText /> Ver recibo
          </Button>
        ) : (
          <>
            {/* Los navegadores del celular no dibujan un PDF dentro de la página: ahí se abre aparte. */}
            <iframe src={rutaPdf(b.reciboUrl)} title="Boleta" className="hidden aspect-[612/860] w-full flex-none rounded-lg border bg-white sm:block" />
            <Button variant="outline" className="h-10 rounded-xl bg-white sm:hidden" onClick={() => a.pdf(b)}>
              <FileText /> Abrir boleta
            </Button>
          </>
        )}
        {b.observacion ? (
          <p className="rounded-xl border bg-white px-4 py-3 text-[13px] text-muted-foreground">
            <b className="text-foreground">Observación:</b> {b.observacion}
          </p>
        ) : null}
        {b.estado !== "ANULADA" ? (
          <p className="flex items-center gap-2 text-[12.5px] text-muted-foreground">
            <MessageCircle className={cn("size-4", enviada && "text-[#1faa63]")} />
            {enviada ? "Enviada por WhatsApp" : telefonoValidoParaWhatsApp(b.socioTelefono) ? "Aún no se envía por WhatsApp" : "Sin teléfono: entregar impresa"}
          </p>
        ) : null}
      </div>

      <div className="flex items-center gap-2 border-t p-4">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="icon" aria-label="Más acciones" className="size-10 rounded-xl">
                <Ellipsis />
              </Button>
            }
          />
          <DropdownMenuContent side="top" align="start" className="w-60">
            {abierta(b) ? (
              <>
                <DropdownMenuItem onClick={() => a.editar(b)}>
                  <Pencil /> Editar
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => a.cargos(b)}>
                  <ListPlus /> Cargos y descuentos
                </DropdownMenuItem>
              </>
            ) : null}
            {puedeWhatsApp(b) ? (
              <DropdownMenuItem onClick={() => a.wa(b)}>
                <MessageCircle /> {enviada ? "Reenviar" : "Enviar"} por WhatsApp
              </DropdownMenuItem>
            ) : null}
            {b.estado === "PAGADA" ? (
              <DropdownMenuItem onClick={() => a.pagar(b)}>
                <Wallet /> Ver pagos
              </DropdownMenuItem>
            ) : null}
            <Bajas b={b} a={a} />
          </DropdownMenuContent>
        </DropdownMenu>
        {b.estado !== "ANULADA" ? (
          <Button variant="outline" className="ml-auto h-10 rounded-xl" onClick={() => a.pdf(b)}>
            <Download /> PDF
          </Button>
        ) : null}
        {abierta(b) ? (
          <Button className="h-10 rounded-xl px-4" onClick={() => a.pagar(b)}>
            <Wallet /> Registrar pago
          </Button>
        ) : null}
      </div>
    </div>
  );
}
