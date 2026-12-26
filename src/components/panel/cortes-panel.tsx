"use client";

import { useEffect, useState, useTransition } from "react";
import {
  AlertTriangle,
  Bell,
  BellRing,
  Camera,
  Check,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Droplets,
  Ellipsis,
  Expand,
  Eye,
  FileText,
  Gauge,
  Hammer,
  Handshake,
  Loader2,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  UserRound,
  Wallet,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  asignarOperador,
  cancelarOrden,
  darDeAlta,
  editarNotaOrden,
  deudaDeArranque,
  pedirOtraEvidencia,
  enviarAvisoCorteWhatsApp,
  registrarAvisoCorte,
  resolverSolicitud,
  type ResultadoOrden,
} from "@/app/panel/ordenes/actions";
import { cancelarRepactacion } from "@/app/panel/pagos/repactaciones-actions";
import { laborParaEditar } from "@/app/panel/labores/actions";
import type { LaborFila } from "@/lib/labores-comun";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { formatearRut, iniciales } from "@/lib/formato";
import { ESTADOS_ORDEN, TIPOS_ORDEN, type TipoCampo, type TipoOrden } from "@/lib/ordenes";
import type { MorosoFila, OrdenFila } from "@/lib/ordenes-datos";
import { seguimientoRepactacion } from "@/lib/repactaciones";
import {
  enlaceWhatsApp,
  enlaceWhatsAppSinNumero,
  mensajeAvisoCorte,
  textoAvisoCorteApi,
  type PlantillaAvisoCorte,
  mensajeCorteRealizado,
  mensajeCuotaAcuerdo,
  mensajeOrdenOperador,
  mensajeReanudacion,
  mensajeReposicion,
  mensajeRespuestaSolicitud,
  primerNombre,
  telefonoValidoParaWhatsApp,
  type DatosComiteWhatsApp,
} from "@/lib/whatsapp";
import { SituacionSocioDialog } from "@/components/panel/situacion-socio-dialog";
import { EvidenciaDialog } from "@/components/panel/evidencia-dialog";
import { OperadorSelect, type Operador } from "@/components/panel/operador-select";
import { NuevaOrdenDialog } from "@/components/panel/nueva-orden-dialog";
import { LaborDialog } from "@/components/panel/labor-dialog";
import { CamposLaborReparacion, datosDeLaborReparacion, laborReparacionInicial } from "@/components/panel/labor-reparacion-campos";
import type { Insumo } from "@/lib/inventario-comun";
import type { OpcionSocio } from "@/components/panel/socio-buscador";
import { useConfirmar } from "@/components/ui/confirmar";
import { CuotaDialog, NuevaRepactacionDialog, type RepactacionFila, type SocioConDeuda } from "@/components/panel/repactaciones-dialogos";

const GRIS = "text-[#5B5970]";
const TARJETA = "rounded-[20px] border border-[#ebe9f5] bg-white shadow-[0_1px_2px_rgb(29_15_134/0.04)]";
const COLUMNAS = "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_150px_196px]";
/** Botón del panel: 36 px y esquinas de 12. */
const BOTON = "h-9 gap-2 rounded-xl px-3 text-[13px] font-semibold";
const CONTORNO = "border-[#e4e2f2] bg-white hover:border-[#cfcbe6] hover:bg-[#faf9ff]";

const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const corta = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" });
const cortaHora = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Santiago" });
const DIA_MS = 86_400_000;

const sinTildes = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const enDias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

type Pestana = "morosos" | "repactados" | "terreno" | "reponer" | "solicitudes" | "cortados" | "historial";

const PESTANAS: { id: Pestana; texto: string; vacio: string }[] = [
  { id: "morosos", texto: "Morosos", vacio: "Nadie con boletas vencidas." },
  { id: "repactados", texto: "Repactados", vacio: "Sin repactaciones activas." },
  { id: "terreno", texto: "En terreno", vacio: "No hay órdenes en curso." },
  { id: "reponer", texto: "Por reponer", vacio: "Nadie pendiente de reposición." },
  { id: "solicitudes", texto: "Solicitudes", vacio: "Sin solicitudes nuevas." },
  { id: "cortados", texto: "Cortados", vacio: "Ningún servicio cortado." },
  { id: "historial", texto: "Historial", vacio: "Aún no hay órdenes cerradas." },
];
const CON_CUENTA: Pestana[] = ["morosos", "terreno", "reponer", "solicitudes"];

type Tono = "danger" | "warning" | "info" | "success" | "muted" | "soft";
const CHIP: Record<Tono, string> = {
  soft: "bg-[#efebff] text-[#3A0CE3]",
  success: "bg-[#e3f9ee] text-[#0b7a46]",
  warning: "bg-[#fff1d6] text-[#8a5a00]",
  danger: "bg-[#fdecef] text-[#b3122e]",
  info: "bg-[#eef4ff] text-[#1d4b85]",
  muted: "bg-[#f1effe] text-[#5f5a85]",
};

const ICONO_TIPO: Record<TipoOrden, LucideIcon> = {
  CORTE: Scissors,
  REPOSICION: RotateCcw,
  REPARACION: Wrench,
  REVISION: Search,
  CAMBIO_MEDIDOR: Gauge,
  RECLAMO: MessageCircle,
  BAJA: X,
  REANUDACION: RotateCcw,
};

type Paso = { t: string; f?: string; icono: LucideIcon; nota?: string | null };
type Accion = { label: string; icono: LucideIcon; run: () => void; contorno?: boolean; peligro?: boolean; inactiva?: boolean };

/** Una línea de la lista, ya con su estado, sus acciones y su seguimiento. */
type Fila = {
  clave: string;
  tab: Pestana;
  socioId: string;
  nombre: string;
  rut: string | null;
  dir: string | null;
  tel: string | null;
  deuda: number;
  detalle: string;
  /** Qué hay que hacer; sin ella, la columna muestra la deuda. */
  orden?: { texto: string; icono: LucideIcon };
  estado: { t: string; tono: Tono; sub: string };
  /** El segundo dato de la ficha, al lado de la deuda. */
  dato: { t: string; v: string };
  principal: Accion | null;
  secundarias: Accion[];
  /** Con qué texto se abre el chat del socio. */
  mensaje: string;
  fotos: string[];
  /** La foto la mandó el socio al pedir la orden: todavía no hay respaldo del operador. */
  fotoSocio?: boolean;
  fotoFecha?: string;
  esperaFoto?: boolean;
  labor?: number | null;
  pasos: Paso[];
  vencido?: boolean;
};

/** Si cortar ahora saltaría el aviso o el plazo, el mensaje a confirmar; null si está todo en regla. */
function avisoPendiente(diasDesdeAviso: number | null, plazo: number) {
  if (diasDesdeAviso === null) return "Todavía no le has avisado a este socio.";
  const quedan = plazo - diasDesdeAviso;
  if (quedan > 0) return `Aún le ${quedan === 1 ? "queda 1 día" : `quedan ${quedan} días`} de plazo después del aviso.`;
  return null;
}

/**
 * Órdenes de terreno del comité, desde el aviso al moroso hasta la foto de respaldo. La directiva avisa y ordena el corte,
 * el operador (o el presidente) sube la foto del medidor y la directiva da de alta. Las reposiciones y reparaciones las
 * puede pedir también el operador o el socio, y aquí se aprueban.
 */
export function CortesPanel({
  ordenes,
  cortados,
  deudas,
  ubicaciones,
  ahora,
  morosos,
  conLabores,
  insumos,
  responsables,
  operadores,
  repactaciones,
  sociosConDeuda,
  socios,
  envioAutomatico,
  plantillaAviso = "aviso_corte_v2",
  comite,
}: {
  /** El panel envía los avisos por la API de WhatsApp en vez de abrir WhatsApp. */
  envioAutomatico: boolean;
  /** La plantilla con que sale el aviso automático, para que la vista previa muestre el mismo texto. */
  plantillaAviso?: PlantillaAvisoCorte;
  /** El plan incluye Labores: una reparación aprobada puede convertirse en labor. */
  conLabores: boolean;
  insumos: Insumo[];
  responsables: string[];
  /** A quién se le puede asignar una orden. Vacío mientras no se pueda asignar. */
  operadores: Operador[];
  /** Los acuerdos de pago con socios morosos, y con quién se puede hacer uno nuevo. */
  repactaciones: RepactacionFila[];
  sociosConDeuda: SocioConDeuda[];
  ordenes: OrdenFila[];
  cortados: OrdenFila[];
  /** Lo que debe hoy cada arranque con órdenes: un cortado con 0 ya pagó y está por reponer. */
  deudas: Record<string, number>;
  /** Dónde está el medidor de cada arranque que ya se ubicó en el mapa. */
  ubicaciones: Record<string, { lat: number; lng: number }>;
  /** El instante en que se armó la pantalla (ms), para contar días sin leer el reloj al dibujar. */
  ahora: number;
  morosos: MorosoFila[];
  socios: OpcionSocio[];
  comite: DatosComiteWhatsApp & { diasAviso: number; costoReconexion: number | null };
}) {
  const { confirmar, dialogo } = useConfirmar();
  const [pestana, setPestana] = useState<Pestana>("terreno");
  const [vencidos, setVencidos] = useState(false);
  const [q, setQ] = useState("");
  /** undefined: la primera de la lista. null: ficha cerrada. */
  const [selClave, setSelClave] = useState<string | null | undefined>(undefined);
  const [hoja, setHoja] = useState(false);
  const [creando, setCreando] = useState(false);
  const [avisando, setAvisando] = useState<MorosoFila | null>(null);
  const [ordenPara, setOrdenPara] = useState<{ fila: Pick<Fila, "socioId" | "nombre" | "dir" | "deuda">; tipo: TipoCampo; moroso?: MorosoFila } | null>(null);
  const [ejecutando, setEjecutando] = useState<OrdenFila | null>(null);
  const [asignando, setAsignando] = useState<OrdenFila | null>(null);
  const [viendo, setViendo] = useState<OrdenFila | null>(null);
  const [laborDe, setLaborDe] = useState<OrdenFila | null>(null);
  const [notaDe, setNotaDe] = useState<OrdenFila | null>(null);
  const [laborEditar, setLaborEditar] = useState<LaborFila | null>(null);
  const [resolviendo, setResolviendo] = useState<{ orden: OrdenFila; aprobar: boolean } | null>(null);
  const [repactando, setRepactando] = useState<{ socio: SocioConDeuda | null } | null>(null);
  const [pagando, setPagando] = useState<RepactacionFila | null>(null);
  const [pendiente, iniciar] = useTransition();

  const hace = (dias: number) => corta.format(new Date(ahora - dias * DIA_MS));
  const dia = (iso: string) => corta.format(new Date(iso));
  const diasDesde = (iso: string) => Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / DIA_MS));

  function ejecutar(accion: () => Promise<ResultadoOrden>, exito: string) {
    iniciar(async () => {
      const r = await accion();
      if (r.ok) toast.success(exito);
      else toast.error(r.error);
    });
  }

  /** Abre WhatsApp con el mensaje ya escrito: solo falta tocar enviar. */
  function abrirWhatsapp(telefono: string | null, texto: string) {
    if (telefono) window.open(enlaceWhatsApp(telefono, texto), "_blank", "noopener");
  }

  /** «Editar» una orden: si tiene labor, se abre la labor (fecha, hora, responsable, materiales); si no, su nota. */
  function editarOrden(o: OrdenFila) {
    if (!o.laborId || !conLabores) return setNotaDe(o);
    const id = o.laborId;
    iniciar(async () => {
      const l = await laborParaEditar(id).catch(() => null);
      if (l) setLaborEditar(l);
      else toast.error("No pudimos abrir la labor de esta orden.");
    });
  }

  async function ordenarCorteDe(m: MorosoFila) {
    // No se prohíbe cortar sin plazo cumplido (decide la directiva), pero se pide confirmar.
    const advertencia = avisoPendiente(m.diasDesdeAviso, comite.diasAviso);
    if (advertencia && !(await confirmar({ titulo: "¿Ordenar el corte igual?", descripcion: advertencia, boton: "Ordenar corte" }))) return;
    setOrdenPara({ fila: { socioId: m.socioId, nombre: m.nombre, dir: m.direccion, deuda: m.deuda }, tipo: "CORTE", moroso: m });
  }

  // ---- Las filas de cada pestaña
  const avisar = (tel: string | null, texto: string): Accion => ({
    label: "Avisar",
    icono: BellRing,
    contorno: true,
    inactiva: !telefonoValidoParaWhatsApp(tel),
    run: () => abrirWhatsapp(tel, texto),
  });
  const saludo = (nombre: string) => `Hola ${primerNombre(nombre)}, te escribe ${comite.nombre}.`;

  const filaMoroso = (m: MorosoFila): Fila => {
    const quedan = m.diasDesdeAviso === null ? null : comite.diasAviso - m.diasDesdeAviso;
    const vencido = quedan !== null && quedan <= 0;
    const cortar: Accion = { label: "Ordenar corte", icono: Scissors, run: () => void ordenarCorteDe(m) };
    const enviar: Accion = { label: m.diasDesdeAviso === null ? "Enviar aviso" : "Volver a avisar", icono: BellRing, contorno: true, run: () => setAvisando(m) };
    const conAcuerdo = sociosConDeuda.find((s) => s.id === m.socioId);
    const pasos: Paso[] = [{ t: "Boleta más antigua vencida", f: hace(m.diasVencida), icono: FileText }];
    if (m.diasDesdeAviso !== null) {
      pasos.push({ t: "Aviso de corte enviado", f: hace(m.diasDesdeAviso), icono: BellRing });
      if (vencido) pasos.push({ t: "Venció el plazo sin pago", f: hace(m.diasDesdeAviso - comite.diasAviso), icono: AlertTriangle });
    }
    if (m.acuerdoAtrasado) pasos.push({ t: `Repactación atrasada en ${clp.format(m.acuerdoAtrasado)}`, icono: AlertTriangle });
    return {
      clave: `m-${m.socioId}`,
      tab: "morosos",
      socioId: m.socioId,
      nombre: m.nombre,
      rut: m.rut,
      dir: m.direccion,
      tel: m.telefono,
      deuda: m.deuda,
      detalle: `${m.boletas} ${m.boletas === 1 ? "boleta vencida" : "boletas vencidas"} · ${enDias(m.diasVencida)}`,
      estado:
        quedan === null
          ? { t: "Sin avisar", tono: "muted", sub: `Vencida hace ${enDias(m.diasVencida)}` }
          : vencido
            ? { t: "Plazo vencido", tono: "danger", sub: `Avisado hace ${enDias(m.diasDesdeAviso!)}` }
            : { t: "En plazo", tono: "warning", sub: `${quedan === 1 ? "Queda" : "Quedan"} ${enDias(quedan)}` },
      dato: { t: "Vencida hace", v: enDias(m.diasVencida) },
      principal: quedan === null ? enviar : cortar,
      secundarias: [quedan === null ? { ...cortar, contorno: true } : enviar, ...(conAcuerdo ? [{ label: "Repactar deuda", icono: Handshake, run: () => setRepactando({ socio: conAcuerdo }) }] : [])],
      mensaje: saludo(m.nombre),
      fotos: [],
      pasos,
      vencido,
    };
  };

  const filaAcuerdo = (r: RepactacionFila): Fila => {
    const s = seguimientoRepactacion({ deudaTotal: r.deudaTotal, cuotas: r.cuotas, primerVencimiento: new Date(r.primerVencimiento) }, r.pagado);
    const activa = r.estado === "ACTIVA";
    const cumplida = r.estado === "CUMPLIDA";
    const cuota = s.proxima?.n ?? r.cuotas;
    const vence = s.proxima ? corta.format(s.proxima.vencimiento) : null;
    const texto = s.proxima ? mensajeCuotaAcuerdo(comite, { socioNombre: r.socioNombre, cuota: s.proxima.n, cuotas: r.cuotas, monto: s.proxima.pendiente, vence: vence! }) : saludo(r.socioNombre);
    const pasos: Paso[] = [{ t: `Repactación en ${r.cuotas} cuotas`, f: dia(r.creada), icono: Handshake, nota: r.nota }];
    if (r.pagado > 0) pasos.push({ t: `${clp.format(r.pagado)} pagado de ${clp.format(r.deudaTotal)}`, icono: Wallet });
    if (!activa) pasos.push(cumplida ? { t: "Acuerdo cumplido", icono: CircleCheck } : { t: "Acuerdo cancelado", icono: X });
    return {
      clave: `r-${r.id}`,
      tab: activa ? "repactados" : "historial",
      socioId: r.socioId,
      nombre: r.socioNombre,
      rut: r.socioRut,
      dir: r.socioDireccion,
      tel: r.socioTelefono,
      deuda: activa ? s.restante : 0,
      detalle: activa ? `Cuota ${cuota} de ${r.cuotas}${vence ? ` · vence ${vence}` : ""}` : `${clp.format(r.pagado)} de ${clp.format(r.deudaTotal)}`,
      orden: activa ? undefined : { texto: "Repactación", icono: Handshake },
      estado: !activa
        ? { t: cumplida ? "Cumplida" : "Cancelada", tono: cumplida ? "success" : "muted", sub: dia(r.creada) }
        : s.atraso > 0
          ? { t: "Atrasado", tono: "danger", sub: `Debe ${clp.format(s.atraso)}` }
          : { t: "Al día", tono: "success", sub: "Repactado" },
      dato: { t: "Cuotas pagadas", v: `${s.cuotasPagadas} de ${r.cuotas}` },
      principal: activa ? avisar(r.socioTelefono, texto) : null,
      secundarias: activa
        ? [
            { label: "Registrar pago", icono: Wallet, run: () => setPagando(r) },
            {
              label: "Cancelar acuerdo",
              icono: X,
              peligro: true,
              run: async () => {
                if (await confirmar({ titulo: `¿Cancelar el acuerdo de ${r.socioNombre}?`, descripcion: "Los pagos que ya hizo se mantienen.", boton: "Cancelar acuerdo" })) ejecutar(() => cancelarRepactacion(r.id), "Acuerdo cancelado");
              },
            },
          ]
        : [],
      mensaje: saludo(r.socioNombre),
      fotos: [],
      pasos,
    };
  };

  const filaOrden = (o: OrdenFila, tab: Pestana): Fila => {
    const T = TIPOS_ORDEN[o.tipo].texto;
    const deuda = deudas[o.socioId] ?? 0;
    const alta = o.estado === "POR_CONFIRMAR";
    const cortadoHace = o.ejecutada ? `Cortado hace ${enDias(diasDesde(o.ejecutada))}` : "Cortado";
    const delSocio = o.origen === "SOCIO";

    const pasos: Paso[] = [{ t: `${T} ${delSocio ? "pedida por el socio" : o.origen === "TECNICO" ? "pedida por el operador" : "ordenada"}`, f: dia(o.creada), icono: ICONO_TIPO[o.tipo], nota: o.detalle }];
    if (o.laborNumero) pasos.push({ t: `Labor L-${o.laborNumero} creada`, icono: Hammer });
    if (o.ejecutada) pasos.push({ t: alta ? "Foto subida" : o.tieneFoto ? `${T} realizada, con foto` : `${T} realizada`, f: dia(o.ejecutada), icono: alta || o.tieneFoto ? Camera : CircleCheck, nota: o.nota });
    else if (o.nota) pasos.push({ t: o.estado === "EN_TRAMITE" ? "Nota del operador" : "Respuesta del comité", icono: FileText, nota: o.nota });
    if (o.estado === "RECHAZADA") pasos.push({ t: "Solicitud rechazada", icono: X });
    if (o.estado === "CANCELADA") pasos.push({ t: "Orden cancelada", icono: X });
    if (tab === "reponer") pasos.push({ t: "Deuda pagada", icono: CircleCheck });

    const paraOrden = { socioId: o.socioId, nombre: o.socioNombre, dir: o.socioDireccion, deuda };
    const reponer: Accion = { label: "Reponer servicio", icono: RotateCcw, run: () => setOrdenPara({ fila: paraOrden, tipo: "REPOSICION" }) };
    const cancelar: Accion = {
      label: "Cancelar orden",
      icono: X,
      peligro: true,
      run: async () => {
        if (await confirmar({ titulo: "¿Cancelar esta orden?", descripcion: `${T} · ${o.socioNombre}`, boton: "Cancelar orden" })) ejecutar(() => cancelarOrden(o.id), "Orden cancelada");
      },
    };

    let estado: Fila["estado"];
    let principal: Accion | null = null;
    let secundarias: Accion[] = [];
    let mensaje = saludo(o.socioNombre);
    let detalle = o.detalle ?? (delSocio ? "Pedida por el socio" : `Pedida el ${dia(o.creada)}`);

    if (tab === "terreno" && alta) {
      estado = { t: "Por dar de alta", tono: "success", sub: "Foto recibida" };
      principal = { label: "Dar de alta", icono: Check, run: () => ejecutar(() => darDeAlta(o.id), "Orden dada de alta") };
      secundarias = [{ label: "Pedir otra foto", icono: Camera, run: () => ejecutar(() => pedirOtraEvidencia(o.id), "La orden vuelve al operador") }, cancelar];
    } else if (tab === "terreno") {
      estado = { t: "Esperando foto", tono: "info", sub: o.operadorNombre ? `Operador ${o.operadorNombre}` : o.laborNumero ? `Labor L-${o.laborNumero}` : `Pedida el ${dia(o.creada)}` };
      principal = {
        label: "Avisar operador",
        icono: BellRing,
        contorno: true,
        run: () => {
          const u = ubicaciones[o.socioId];
          window.open(
            enlaceWhatsAppSinNumero(mensajeOrdenOperador(comite, { tipo: T, socioNombre: o.socioNombre, direccion: o.socioDireccion, detalle: o.detalle, mapa: u ? enlaceMapa(u, null) : null })),
            "_blank",
            "noopener"
          );
        },
      };
      secundarias = [
        { label: "Subir foto manual", icono: Camera, run: () => setEjecutando(o) },
        ...(operadores.length > 0 ? [{ label: o.operadorId ? "Reasignar operador" : "Asignar operador", icono: UserRound, run: () => setAsignando(o) }] : []),
        ...(o.tipo === "REPARACION" && conLabores && !o.laborId ? [{ label: "Crear labor", icono: Hammer, run: () => setLaborDe(o) }] : []),
        { label: "Editar", icono: Pencil, run: () => editarOrden(o) },
        cancelar,
      ];
    } else if (tab === "reponer") {
      estado = { t: "Pagó", tono: "success", sub: "Sin deuda" };
      detalle = cortadoHace;
      principal = reponer;
    } else if (tab === "solicitudes") {
      const label = o.tipo === "RECLAMO" ? "Responder" : o.tipo === "BAJA" ? "Dar de baja" : o.tipo === "REANUDACION" ? "Reanudar" : "Crear orden";
      estado = { t: "Nueva", tono: "soft", sub: `${delSocio ? "Del socio" : "Del operador"} · ${dia(o.creada)}` };
      principal = { label, icono: label === "Crear orden" ? Plus : Check, run: () => setResolviendo({ orden: o, aprobar: true }) };
      secundarias = [
        { label: "Ver situación", icono: Eye, run: () => setViendo(o) },
        { label: "Rechazar", icono: X, peligro: true, run: () => setResolviendo({ orden: o, aprobar: false }) },
      ];
    } else if (tab === "cortados") {
      mensaje = mensajeCorteRealizado(comite, { socioNombre: o.socioNombre, deuda, costoReconexion: comite.costoReconexion });
      estado = { t: "Cortado", tono: "danger", sub: o.ejecutada ? enDias(diasDesde(o.ejecutada)) : "Sin servicio" };
      detalle = o.ejecutada ? `Cortado el ${dia(o.ejecutada)}` : "Sin servicio";
      principal = avisar(o.socioTelefono, mensaje);
      secundarias = [reponer];
    } else {
      const hecha = o.estado === "COMPLETADA";
      estado = { t: ESTADOS_ORDEN[o.estado], tono: hecha ? "success" : "muted", sub: dia(o.ejecutada ?? o.creada) };
      // El chat del socio se abre con el resultado ya escrito, según cómo terminó la orden.
      if (o.tipo === "REANUDACION" && hecha) mensaje = mensajeReanudacion(comite, { socioNombre: o.socioNombre });
      else if (delSocio && (hecha || o.estado === "RECHAZADA")) mensaje = mensajeRespuestaSolicitud(comite, { socioNombre: o.socioNombre, tipo: T, aprobada: hecha, respuesta: o.nota });
      else if (o.tipo === "REPOSICION" && hecha) mensaje = mensajeReposicion(comite, { socioNombre: o.socioNombre });
    }

    // Al pedir otra foto, la rechazada sigue guardada pero ya no es el respaldo de la orden.
    const fotoSocio = delSocio && o.tieneFoto && !o.ejecutada;
    const conFoto = o.tieneFoto && (o.estado !== "EN_TRAMITE" || fotoSocio);
    // Un corte o un cambio de medidor traen dos: primero la de antes. La hora en la dirección evita ver la de un intento anterior.
    const foto = `/api/panel/ordenes/${o.id}/foto`;
    return {
      clave: `o-${tab}-${o.id}`,
      tab,
      socioId: o.socioId,
      nombre: o.socioNombre,
      rut: o.socioRut,
      dir: o.socioDireccion,
      tel: o.socioTelefono,
      deuda,
      detalle,
      orden: tab === "cortados" || tab === "reponer" ? undefined : { texto: T, icono: ICONO_TIPO[o.tipo] },
      estado,
      dato: { t: "Orden", v: T },
      principal,
      secundarias,
      mensaje,
      fotos: conFoto ? [...(o.fotos > 1 ? [`${foto}?n=1&v=${o.ejecutada}`] : []), `${foto}?v=${o.ejecutada}`] : [],
      fotoSocio,
      fotoFecha: fotoSocio ? cortaHora.format(new Date(o.creada)) : o.ejecutada ? cortaHora.format(new Date(o.ejecutada)) : undefined,
      esperaFoto: o.estado === "EN_TRAMITE",
      labor: o.laborNumero,
      pasos,
    };
  };

  const prioridad = (f: Fila) => (f.vencido ? 0 : f.estado.tono === "warning" ? 1 : 2);
  const debe = (o: OrdenFila) => (deudas[o.socioId] ?? 0) > 0;
  const acuerdos = repactaciones.map(filaAcuerdo);
  const filas: Record<Pestana, Fila[]> = {
    morosos: morosos.map(filaMoroso).sort((a, b) => prioridad(a) - prioridad(b) || b.deuda - a.deuda),
    repactados: acuerdos.filter((f) => f.tab === "repactados"),
    // Lo que espera a la directiva va primero.
    terreno: [...ordenes.filter((o) => o.estado === "POR_CONFIRMAR"), ...ordenes.filter((o) => o.estado === "EN_TRAMITE")].map((o) => filaOrden(o, "terreno")),
    reponer: cortados.filter((o) => !debe(o)).map((o) => filaOrden(o, "reponer")),
    solicitudes: ordenes.filter((o) => o.estado === "SOLICITADA").map((o) => filaOrden(o, "solicitudes")),
    cortados: cortados.filter(debe).map((o) => filaOrden(o, "cortados")),
    historial: [...ordenes.filter((o) => ["COMPLETADA", "RECHAZADA", "CANCELADA"].includes(o.estado)).map((o) => filaOrden(o, "historial")), ...acuerdos.filter((f) => f.tab === "historial")],
  };

  const buscado = sinTildes(q.trim());
  const visibles = filas[pestana].filter(
    (f) => (!vencidos || f.vencido) && (!buscado || sinTildes(`${f.nombre} ${f.rut ?? ""} ${f.rut ? formatearRut(f.rut) : ""} ${f.dir ?? ""}`).includes(buscado))
  );
  const elegida = visibles.find((f) => f.clave === selClave) ?? null;
  const actual = selClave === null ? null : (elegida ?? visibles[0] ?? null);
  const filtrado = Boolean(q.trim()) || vencidos;

  function cambiarPestana(p: Pestana, soloVencidos = false) {
    setPestana(p);
    setVencidos(soloVencidos);
    setSelClave(undefined);
    setHoja(false);
  }

  function abrir(f: Fila) {
    setSelClave(f.clave);
    setHoja(!window.matchMedia("(min-width: 1536px)").matches);
  }

  /** Desde la hoja del celular: se cierra antes, para que el paso siguiente no quede tapado. */
  const alEjecutar = (a: Accion) => {
    setHoja(false);
    a.run();
  };

  const kpis: { t: string; v: string; s: string; icono: LucideIcon; tono: string; ir: () => void; on: boolean }[] = [
    { t: "Deuda morosa", v: clp.format(morosos.reduce((s, m) => s + m.deuda, 0)), s: `${morosos.length} ${morosos.length === 1 ? "socio" : "socios"}`, icono: Droplets, tono: "bg-[#fdecef] text-[#c8102e]", ir: () => cambiarPestana("morosos"), on: pestana === "morosos" && !vencidos },
    { t: "Listos para cortar", v: String(filas.morosos.filter((f) => f.vencido).length), s: "Plazo vencido", icono: Scissors, tono: "bg-[#fdecef] text-[#c8102e]", ir: () => cambiarPestana("morosos", true), on: pestana === "morosos" && vencidos },
    { t: "En terreno", v: String(filas.terreno.length), s: "Órdenes en curso", icono: Wrench, tono: "bg-[#fff3df] text-[#b26a00]", ir: () => cambiarPestana("terreno"), on: pestana === "terreno" },
    { t: "Por reponer", v: String(filas.reponer.length), s: "Ya pagaron", icono: RotateCcw, tono: "bg-[#e3f9ee] text-[#0b7a46]", ir: () => cambiarPestana("reponer"), on: pestana === "reponer" },
  ];

  const ficha = (f: Fila, onCerrar: () => void) => (
    <Ficha key={f.clave} f={f} mapa={enlaceMapa(ubicaciones[f.socioId], f.dir)} pendiente={pendiente} onAccion={alEjecutar} onWhatsapp={() => abrirWhatsapp(f.tel, f.mensaje)} onCerrar={onCerrar} />
  );

  return (
    <div className="w-full min-w-0">
      <div className="flex items-end justify-between gap-3 pb-5">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-tight font-bold tracking-[-0.02em] text-[#1f1d33]">Órdenes</h1>
          <p className="mt-0.5 text-[13.5px] text-[#77739a]">Cortes, reposiciones y trabajos en terreno.</p>
        </div>
        <Button
          data-tour="cor-nueva"
          aria-label="Nueva orden"
          onClick={() => setCreando(true)}
          className="h-10 flex-none gap-2 rounded-xl px-4 text-[13px] font-semibold shadow-[0_6px_16px_-6px_rgb(58_12_227/0.55)] max-sm:size-11 max-sm:rounded-full max-sm:p-0 max-sm:[&_svg]:size-5!"
        >
          <Plus />
          <span className="max-sm:hidden">Nueva orden</span>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {kpis.map((k) => (
          <button
            key={k.t}
            type="button"
            aria-pressed={k.on}
            onClick={k.ir}
            className={cn(
              "group flex flex-col gap-3 rounded-2xl border bg-white px-4 py-3.5 text-left shadow-[0_1px_2px_rgb(29_15_134/0.04)] transition-[border-color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-primary/25",
              k.on ? "border-[#3A0CE3]/40 shadow-[0_0_0_3px_rgb(58_12_227/0.08)]" : "border-[#ebe7fb] hover:border-[#d9d5ee]"
            )}
          >
            <span className="flex w-full items-center gap-2.5">
              <span className={cn("grid size-8 flex-none place-items-center rounded-[10px] max-sm:size-7", k.tono)}>
                <k.icono className="size-4" />
              </span>
              <span className="min-w-0 text-[12.5px] leading-tight font-semibold text-[#5f5a85] max-sm:text-[12px]">{k.t}</span>
              <ChevronRight className={cn("ml-auto size-4 flex-none text-[#b4b0cc] transition-[opacity,transform] max-sm:hidden", k.on ? "opacity-100" : "opacity-0 group-hover:translate-x-0.5 group-hover:opacity-100")} />
            </span>
            <span>
              <span className="block text-[24px] leading-none font-bold tracking-[-0.02em] text-[#1f1d33] tabular-nums">{k.v}</span>
              <span className="mt-1 block text-[12px] text-[#8f8bab]">{k.s}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="mt-4 grid items-start gap-4 min-[1536px]:grid-cols-[minmax(0,1fr)_352px]">
        <div className={cn("min-w-0 overflow-hidden", TARJETA)}>
          <div data-tour="cor-pestanas" className="border-b border-[#f0eef8] px-3 max-sm:border-0 sm:px-4">
            <div className="pt-3 sm:hidden">
              <Select value={pestana} onValueChange={(v) => v && cambiarPestana(v as Pestana)}>
                <SelectTrigger aria-label="Etapa" className="h-10! w-full rounded-xl text-[14px] font-semibold">
                  <SelectValue>{(v: string | null) => PESTANAS.find((p) => p.id === v)?.texto ?? ""}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {PESTANAS.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.texto}
                      {filas[p.id].length > 0 && CON_CUENTA.includes(p.id) ? (
                        <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#3A0CE3] px-1.5 text-[11px] font-bold text-white">{filas[p.id].length}</span>
                      ) : null}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div role="tablist" aria-label="Etapas" className="flex flex-wrap gap-1 pt-1 max-sm:hidden">
              {PESTANAS.map((p) => {
                const on = pestana === p.id;
                const n = filas[p.id].length;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => cambiarPestana(p.id)}
                    className={cn(
                      "-mb-px inline-flex h-11 items-center gap-1.5 border-b-2 px-2.5 text-[13.5px] font-semibold whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-primary/20",
                      on ? "border-[#3A0CE3] text-[#3A0CE3]" : "border-transparent text-[#6f6b8f] hover:text-[#2a2745]"
                    )}
                  >
                    {p.texto}
                    {n > 0 && CON_CUENTA.includes(p.id) ? (
                      <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold transition-colors", on ? "bg-[#3A0CE3] text-white" : "bg-[#f1effa] text-[#6f6b8f]")}>{n}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 border-b border-[#f0eef8] px-3 py-3 sm:px-4">
            {vencidos ? (
              <span className={cn("inline-flex h-9 flex-none items-center gap-1 rounded-xl pr-1.5 pl-3 text-[12.5px] font-semibold", CHIP.danger)}>
                Plazo vencido
                <button type="button" aria-label="Quitar filtro" onClick={() => cambiarPestana(pestana)} className="grid size-6 place-items-center rounded-lg hover:bg-[#f9d5dc]">
                  <X className="size-3.5" />
                </button>
              </span>
            ) : null}
            <div className="flex h-9 w-full items-center rounded-xl border border-[#e4e2f2] bg-white text-[#a19eba] shadow-[0_1px_2px_rgb(29_15_134/0.04)] transition-[border-color,box-shadow] focus-within:border-[#3A0CE3]/70 focus-within:text-[#3A0CE3] focus-within:shadow-[0_0_0_4px_rgb(54_7_243/0.10)] hover:border-[#d3cfea] sm:max-w-80">
              <Search aria-hidden className="ml-3.5 size-[18px] flex-none" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Nombre, RUT o dirección"
                aria-label="Buscar socio"
                className="h-full min-w-0 flex-1 bg-transparent px-3 text-[13.5px] text-[#1f1d33] outline-none placeholder:text-[#aeabc6] max-sm:text-base"
              />
              {q ? (
                <button type="button" aria-label="Limpiar búsqueda" onClick={() => setQ("")} className="mr-1.5 grid size-6 place-items-center rounded-md text-[#8f8bab] hover:bg-[#f3f1fb]">
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
            {pestana === "repactados" ? (
              <Button variant="outline" aria-label="Nueva repactación" onClick={() => setRepactando({ socio: null })} className={cn(BOTON, CONTORNO, "ml-auto")}>
                <Plus />
                <span className="max-sm:hidden">Nueva repactación</span>
              </Button>
            ) : null}
          </div>

          <div className={cn("hidden gap-4 border-b border-[#f4f2fa] bg-[#fbfaff] px-5 py-2.5 text-[12px] font-semibold text-[#9a97b5] lg:grid", COLUMNAS)}>
            <span>Socio</span>
            <span>{["morosos", "cortados", "repactados", "reponer"].includes(pestana) ? "Deuda" : "Orden"}</span>
            <span>Estado</span>
            <span className="pr-11 text-right">Acción</span>
          </div>

          {visibles.length === 0 ? (
            <Vacio
              texto={filtrado ? "Sin resultados" : PESTANAS.find((p) => p.id === pestana)!.vacio}
              onLimpiar={
                filtrado
                  ? () => {
                      setQ("");
                      setVencidos(false);
                    }
                  : undefined
              }
            />
          ) : (
            <ul className="divide-y divide-[#f2f0f9]">
              {visibles.map((f) => (
                <FilaLista key={f.clave} f={f} on={actual?.clave === f.clave} pendiente={pendiente} onAbrir={() => abrir(f)} onAccion={alEjecutar} />
              ))}
            </ul>
          )}
        </div>

        <aside aria-label="Ficha del socio" className={cn("sticky top-4 hidden max-h-[calc(100dvh-32px)] overflow-y-auto min-[1536px]:flex", TARJETA)}>
          {actual ? ficha(actual, () => setSelClave(null)) : <Vacio texto="Elige un socio para ver su orden." />}
        </aside>
      </div>

      {pendiente && <Loader2 className="fixed bottom-6 left-6 size-5 animate-spin text-muted-foreground" />}

      {/* La ficha en pantallas chicas */}
      <Sheet open={hoja && !!elegida} onOpenChange={setHoja}>
        <SheetContent showCloseButton={false} className="w-[min(92vw,380px)]! gap-0 overflow-y-auto bg-white p-0">
          <SheetTitle className="sr-only">{elegida?.nombre ?? "Orden"}</SheetTitle>
          <SheetDescription className="sr-only">Detalle de la orden</SheetDescription>
          {elegida ? ficha(elegida, () => setHoja(false)) : null}
        </SheetContent>
      </Sheet>

      {creando && (
        <NuevaOrdenDialog
          socios={socios}
          tipos={["CORTE", "REPOSICION", "REPARACION", "REVISION", "CAMBIO_MEDIDOR"] satisfies TipoCampo[]}
          titulo="Nueva orden"
          descripcion="El operador la recibe en su app."
          laborDe={conLabores ? { insumos, responsables } : undefined}
          operadores={operadores}
          onCerrar={() => setCreando(false)}
        />
      )}

      {ordenPara && (
        <NuevaOrdenDialog
          socios={socios}
          tipos={[ordenPara.tipo]}
          titulo={`Orden de ${TIPOS_ORDEN[ordenPara.tipo].texto.toLowerCase()}`}
          descripcion="El operador la recibe en su app."
          socioFijo={{ id: ordenPara.fila.socioId, nombre: ordenPara.fila.nombre, direccion: ordenPara.fila.dir, deuda: ordenPara.fila.deuda }}
          detalleBase={
            ordenPara.moroso
              ? `Deuda de ${clp.format(ordenPara.moroso.deuda)}, vencida hace ${ordenPara.moroso.diasVencida} días.`
              : ordenPara.tipo === "REPOSICION"
                ? "Reposición del servicio."
                : undefined
          }
          operadores={operadores}
          onCerrar={() => setOrdenPara(null)}
        />
      )}

      {repactando && <NuevaRepactacionDialog socios={sociosConDeuda} socioInicial={repactando.socio} onCerrar={() => setRepactando(null)} />}
      {pagando && <CuotaDialog r={pagando} comite={comite} onCerrar={() => setPagando(null)} />}

      {avisando && (
        <AvisoCorteDialog
          moroso={avisando}
          comite={comite}
          onCerrar={() => setAvisando(null)}
          envioAutomatico={envioAutomatico}
          plantillaAviso={plantillaAviso}
          onEnviar={(m) => {
            const manual = () => {
              abrirWhatsapp(m.telefono, mensajeAvisoCorte(comite, { socioNombre: m.nombre, deuda: m.deuda, diasVencida: m.diasVencida, diasAviso: comite.diasAviso }));
              ejecutar(() => registrarAvisoCorte(m.socioId), "Aviso anotado");
            };
            setAvisando(null);
            if (!envioAutomatico) return manual();
            iniciar(async () => {
              const r = await enviarAvisoCorteWhatsApp(m.socioId);
              if (r.ok) return void toast.success("Aviso enviado por WhatsApp");
              toast.error(r.error);
              if ("manual" in r) manual();
            });
          }}
        />
      )}

      {notaDe && (
        <NotaOrdenDialog
          orden={notaDe}
          onCerrar={() => setNotaDe(null)}
          onGuardar={(detalle) => {
            const id = notaDe.id;
            setNotaDe(null);
            ejecutar(() => editarNotaOrden(id, detalle), "Nota guardada");
          }}
        />
      )}

      {laborEditar && <LaborDialog key={laborEditar.id} labor={laborEditar} insumos={insumos} responsables={responsables} onCerrar={() => setLaborEditar(null)} />}

      {laborDe && (
        <LaborDialog
          labor={null}
          insumos={insumos}
          responsables={responsables}
          ordenInicial={{
            id: laborDe.id,
            titulo: `Reparación · ${laborDe.socioNombre}`,
            lugar: laborDe.socioDireccion,
            descripcion: laborDe.detalle,
          }}
          onCerrar={() => setLaborDe(null)}
        />
      )}

      {asignando && (
        <AsignarDialog
          orden={asignando}
          operadores={operadores}
          onCerrar={() => setAsignando(null)}
          onGuardar={(operadorId) => {
            const id = asignando.id;
            setAsignando(null);
            ejecutar(() => asignarOperador(id, operadorId), operadorId ? "Operador asignado" : "La puede hacer cualquiera");
          }}
        />
      )}

      {viendo && <SituacionSocioDialog ordenId={viendo.id} titulo={viendo.socioNombre} onCerrar={() => setViendo(null)} />}

      {dialogo}

      {resolviendo && <ResolverDialog orden={resolviendo.orden} aprobar={resolviendo.aprobar} operadores={operadores} laborDe={conLabores ? { insumos, responsables } : undefined} onCerrar={() => setResolviendo(null)} />}

      {ejecutando && (
        <EvidenciaDialog
          orden={{ id: ejecutando.id, tipo: ejecutando.tipo, socioNombre: ejecutando.socioNombre, direccion: ejecutando.socioDireccion }}
          onCerrar={() => setEjecutando(null)}
        />
      )}
    </div>
  );
}

/** Al medidor si está ubicado; si no, una búsqueda por la dirección. Null cuando no hay ninguna de las dos. */
function enlaceMapa(u: { lat: number; lng: number } | undefined, dir: string | null) {
  const destino = u ? `${u.lat},${u.lng}` : dir;
  return destino ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destino)}` : null;
}

function EstadoChip({ f }: { f: Fila }) {
  return (
    <span className={cn("inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] leading-4 font-semibold whitespace-nowrap", CHIP[f.estado.tono])}>
      <span aria-hidden className="size-1.5 rounded-full bg-current opacity-80" />
      {f.estado.t}
    </span>
  );
}

function FilaLista({ f, on, pendiente, onAbrir, onAccion }: { f: Fila; on: boolean; pendiente: boolean; onAbrir: () => void; onAccion: (a: Accion) => void }) {
  const a = f.principal;
  return (
    <li
      onClick={onAbrir}
      className={cn(
        "relative grid cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-4 py-4 transition-colors sm:px-5 lg:min-h-[76px] lg:py-3",
        COLUMNAS,
        on ? "bg-[#f7f5ff]" : "hover:bg-[#fbfaff]"
      )}
    >
      <span aria-hidden className={cn("absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-[#3A0CE3] transition-opacity", on ? "opacity-100" : "opacity-0")} />
      <div className="flex min-w-0 items-center gap-3">
        <span aria-hidden className={cn("grid size-9 flex-none place-items-center rounded-full text-[12.5px] font-semibold transition-colors", on ? "bg-[#3A0CE3] text-white" : "bg-[#efebff] text-[#3A0CE3]")}>
          {iniciales(f.nombre)}
        </span>
        <span className="min-w-0">
          {/* El clic sube a la fila; el botón está para abrirla con el teclado. */}
          <button type="button" className="block max-w-full truncate text-left text-[14px] font-semibold text-[#1f1d33] outline-none focus-visible:underline">
            {f.nombre}
          </button>
          <span className="block truncate text-[12.5px] text-[#8f8bab]">{[f.rut ? formatearRut(f.rut) : null, f.dir].filter(Boolean).join(" · ") || "Sin datos"}</span>
        </span>
      </div>
      <div className="lg:hidden">
        <EstadoChip f={f} />
      </div>
      <div className="col-span-2 flex min-w-0 items-center gap-2.5 pl-12 lg:col-span-1 lg:pl-0">
        {f.orden ? (
          <span aria-hidden className="grid size-8 flex-none place-items-center rounded-[10px] bg-[#f5f3fe] text-[#5f5a85]">
            <f.orden.icono className="size-4" />
          </span>
        ) : null}
        <span className="min-w-0">
          <span className={cn("block truncate text-[13.5px] font-semibold", !f.orden && f.deuda ? "text-[#b3122e] tabular-nums" : "text-[#2a2745]")}>{f.orden ? f.orden.texto : f.deuda ? clp.format(f.deuda) : "Al día"}</span>
          <span className="block truncate text-[12.5px] text-[#8f8bab]">{f.detalle}</span>
        </span>
      </div>
      <div className="hidden min-w-0 lg:block">
        <EstadoChip f={f} />
        <span className="mt-1 block truncate pl-1 text-[12px] text-[#8f8bab]">{f.estado.sub}</span>
      </div>
      <div className="col-span-2 flex items-center justify-end gap-1.5 pl-12 lg:col-span-1 lg:pl-0" onClick={(e) => e.stopPropagation()}>
        {a ? (
          <Button
            variant={a.contorno ? "outline" : "default"}
            disabled={pendiente || a.inactiva}
            title={a.inactiva ? "Sin teléfono válido para WhatsApp" : undefined}
            onClick={() => onAccion(a)}
            className={cn(BOTON, "max-sm:flex-1 sm:w-[150px]", a.contorno && CONTORNO)}
          >
            <a.icono />
            {a.label}
          </Button>
        ) : (
          <Button variant="ghost" onClick={onAbrir} className={cn(BOTON, "text-[#3A0CE3] hover:bg-[#f5f3fe] hover:text-[#3A0CE3] sm:w-[150px]")}>
            Ver detalle
            <ChevronRight />
          </Button>
        )}
        {f.secundarias.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon" aria-label="Más acciones" disabled={pendiente} className="size-9 flex-none rounded-xl text-[#77739a] aria-expanded:bg-[#f1eefe] aria-expanded:text-[#3A0CE3]">
                  <Ellipsis />
                </Button>
              }
            />
            <DropdownMenuContent align="end" className="w-52">
              {f.secundarias.flatMap((s) => [
                ...(s.peligro && f.secundarias.length > 1 ? [<DropdownMenuSeparator key={`${s.label}-linea`} />] : []),
                <DropdownMenuItem key={s.label} variant={s.peligro ? "destructive" : "default"} onClick={() => onAccion(s)} className="gap-2 px-2 py-1.5">
                  <s.icono />
                  {s.label}
                </DropdownMenuItem>,
              ])}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span className="hidden size-9 flex-none sm:block" />
        )}
      </div>
    </li>
  );
}

function Ficha({ f, mapa, pendiente, onAccion, onWhatsapp, onCerrar }: { f: Fila; mapa: string | null; pendiente: boolean; onAccion: (a: Accion) => void; onWhatsapp: () => void; onCerrar: () => void }) {
  const [foto, setFoto] = useState<string | null>(null);
  // Lo que cancela o rechaza queda solo en el menú de la fila.
  const acciones = [...(f.principal ? [f.principal] : []), ...f.secundarias.filter((s) => !s.peligro).map((s) => ({ ...s, contorno: true }))];
  const conWhatsapp = telefonoValidoParaWhatsApp(f.tel);

  return (
    <div className="flex min-h-full w-full min-w-0 flex-col">
      <div className="flex items-start gap-3 px-5 pt-5">
        <span aria-hidden className="grid size-12 flex-none place-items-center rounded-full bg-[linear-gradient(135deg,#22078F,#3A0CE3_55%,#3B82F6)] text-[15px] font-semibold text-white">
          {iniciales(f.nombre)}
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="truncate text-[16px] leading-tight font-bold text-[#1f1d33]">{f.nombre}</h2>
          <p className="mt-0.5 truncate text-[12.5px] text-[#8f8bab]">{f.rut ? formatearRut(f.rut) : "Sin RUT"}</p>
          <div className="mt-2">
            <EstadoChip f={f} />
          </div>
        </div>
        <Button variant="ghost" size="icon" aria-label="Cerrar ficha" onClick={onCerrar} className="-mt-1 -mr-2 rounded-lg text-[#8f8bab]">
          <X />
        </Button>
      </div>

      <dl className="mx-5 mt-4 grid grid-cols-2 rounded-2xl bg-[#faf9ff] ring-1 ring-[#efedf8] ring-inset">
        <div className="min-w-0 px-3.5 py-3">
          <dt className="text-[11.5px] font-medium text-[#8f8bab]">Deuda</dt>
          <dd className={cn("mt-0.5 text-[16px] font-bold tabular-nums", f.deuda ? "text-[#b3122e]" : "text-[#0b7a46]")}>{f.deuda ? clp.format(f.deuda) : "Al día"}</dd>
        </div>
        <div className="min-w-0 border-l border-[#efedf8] px-3.5 py-3">
          <dt className="text-[11.5px] font-medium text-[#8f8bab]">{f.dato.t}</dt>
          <dd className="mt-0.5 truncate text-[16px] font-bold text-[#1f1d33]" title={f.dato.v}>
            {f.dato.v}
          </dd>
        </div>
      </dl>

      <div className="mx-5 mt-3 flex items-center gap-2 px-1 text-[13px] text-[#5f5a85]">
        <MapPin aria-hidden className="size-4 flex-none text-[#a19eba]" />
        <span className="min-w-0 flex-1 truncate">{f.dir ?? "Sin dirección"}</span>
        {mapa ? (
          <a href={mapa} target="_blank" rel="noopener noreferrer" className="-mr-2 inline-flex h-7 items-center rounded-lg px-2 text-[12.5px] font-medium text-[#3A0CE3] hover:bg-[#f5f3fe]">
            Ver mapa
          </a>
        ) : null}
      </div>
      <div className="mx-5 mt-2.5 grid grid-cols-2 gap-2">
        <Button variant="outline" disabled={!conWhatsapp} onClick={onWhatsapp} className={cn(BOTON, "border-[#cfeedd] bg-[#f3fbf6] text-[#0b7a46] hover:border-[#a9e0c2] hover:bg-[#e8f7ee] hover:text-[#0b7a46]")}>
          <MessageCircle />
          WhatsApp
        </Button>
        {f.tel ? (
          <a href={`tel:${f.tel.replace(/\s/g, "")}`} className={cn("inline-flex items-center justify-center border text-[#1f1d33] transition-colors", BOTON, CONTORNO)}>
            <Phone className="size-4" />
            Llamar
          </a>
        ) : (
          <Button variant="outline" disabled className={cn(BOTON, CONTORNO)}>
            <Phone />
            Sin teléfono
          </Button>
        )}
      </div>

      {f.fotos.length > 0 || f.esperaFoto ? (
        <section className="mx-5 mt-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[12.5px] font-semibold text-[#6f6b8f]">{f.fotoSocio ? "Foto del socio" : "Foto de respaldo"}</h3>
            {f.labor ? <span className="text-[12px] text-[#a19eba]">Labor L-{f.labor}</span> : null}
          </div>
          {f.fotos.length > 0 ? (
            <div className={cn("grid gap-2", f.fotos.length > 1 && "grid-cols-2")}>
              {f.fotos.map((url, i) => (
                <button key={url} type="button" aria-label="Ampliar foto" onClick={() => setFoto(url)} className="group/foto relative block w-full overflow-hidden rounded-2xl border border-[#efedf8] outline-none focus-visible:ring-[3px] focus-visible:ring-primary/25">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={f.fotoSocio ? "Foto que mandó el socio" : "Foto de respaldo"} className="h-44 w-full object-cover" />
                  <span className="absolute top-2 right-2 grid size-8 place-items-center rounded-lg bg-white/90 text-[#2a2745] opacity-0 shadow-sm transition-opacity group-hover/foto:opacity-100 group-focus-visible/foto:opacity-100">
                    <Expand className="size-4" />
                  </span>
                  <span className="absolute inset-x-2 bottom-2 truncate rounded-lg bg-[#1f1d33]/70 px-2.5 py-1.5 text-left text-[11.5px] font-medium text-white backdrop-blur">{f.fotos.length > 1 && i === 0 ? "Antes" : f.fotoFecha}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="grid h-28 place-items-center rounded-2xl border border-dashed border-[#dcd8f0] bg-[#fbfaff] text-center">
              <span className="text-[12.5px] text-[#8f8bab]">
                <Camera aria-hidden className="mx-auto mb-1.5 size-5 text-[#b4b0cc]" />
                Esperando la foto del operador
              </span>
            </div>
          )}
        </section>
      ) : null}

      <section className="mx-5 mt-5">
        <h3 className="mb-3 text-[12.5px] font-semibold text-[#6f6b8f]">Seguimiento</h3>
        <ol>
          {f.pasos.map((p, i) => {
            const ultimo = i === f.pasos.length - 1;
            return (
              <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
                {!ultimo && <span aria-hidden className="absolute top-8 bottom-0 left-[15px] w-px bg-[#e9e6f5]" />}
                <span aria-hidden className={cn("relative grid size-8 flex-none place-items-center rounded-full", ultimo ? "bg-[#efebff] text-[#3A0CE3] ring-4 ring-[#f7f5ff]" : "bg-[#f5f4fa] text-[#9a97b5]")}>
                  <p.icono className="size-4" />
                </span>
                <span className="min-w-0 flex-1 pt-1.5">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className={cn("min-w-0 text-[13.5px]", ultimo ? "font-semibold text-[#1f1d33]" : "font-medium text-[#5f5a85]")}>{p.t}</span>
                    {p.f ? <span className="flex-none text-[12px] text-[#a19eba]">{p.f}</span> : null}
                  </span>
                  {p.nota ? <span className="mt-0.5 block text-[12.5px] [overflow-wrap:anywhere] text-[#8f8bab]">{p.nota}</span> : null}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      {acciones.length > 0 ? (
        <div className="sticky bottom-0 mt-auto bg-white/95 pt-5 backdrop-blur">
          <div className="grid gap-2 border-t border-[#f0eef8] p-5">
            {acciones.map((a) => (
              <Button key={a.label} variant={a.contorno ? "outline" : "default"} disabled={pendiente || a.inactiva} onClick={() => onAccion(a)} className={cn("h-11 w-full gap-2 rounded-xl text-[14px] font-semibold", a.contorno && CONTORNO)}>
                <a.icono />
                {a.label}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <div className="h-5" />
      )}

      <Dialog open={!!foto} onOpenChange={(v) => !v && setFoto(null)}>
        <DialogContent className="gap-3 bg-white p-3 sm:max-w-2xl">
          <DialogHeader className="px-2 pt-1">
            <DialogTitle className="text-[16px]">Foto de respaldo</DialogTitle>
            <DialogDescription>
              {f.nombre} · {f.dato.v}
            </DialogDescription>
          </DialogHeader>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {foto ? <img src={foto} alt="Foto de respaldo" className="max-h-[75dvh] w-full rounded-xl object-contain" /> : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Vacio({ texto, onLimpiar }: { texto: string; onLimpiar?: () => void }) {
  return (
    <div className="grid w-full place-items-center gap-3 px-6 py-14 text-center">
      <span aria-hidden className="grid size-12 place-items-center rounded-2xl bg-[#f3f1fb] text-[#9a97b5]">
        <ClipboardList className="size-5" />
      </span>
      <p className="text-[14px] font-semibold text-[#2a2745]">{texto}</p>
      {onLimpiar ? (
        <Button variant="outline" onClick={onLimpiar} className={cn(BOTON, CONTORNO)}>
          Limpiar filtros
        </Button>
      ) : null}
    </div>
  );
}

/** El aviso de corte: se ve el mensaje tal como le llega al socio por WhatsApp y se abre el chat con él ya escrito. */
function AvisoCorteDialog({
  moroso,
  comite,
  envioAutomatico,
  plantillaAviso,
  onCerrar,
  onEnviar,
}: {
  moroso: MorosoFila;
  comite: DatosComiteWhatsApp & { diasAviso: number };
  /** Sale por la API de WhatsApp con la plantilla aprobada, en vez de abrir WhatsApp. */
  envioAutomatico: boolean;
  plantillaAviso: PlantillaAvisoCorte;
  onCerrar: () => void;
  onEnviar: (m: MorosoFila) => void;
}) {
  const valido = telefonoValidoParaWhatsApp(moroso.telefono);
  const datosAviso = { socioNombre: moroso.nombre, deuda: moroso.deuda, diasVencida: moroso.diasVencida, diasAviso: comite.diasAviso };
  const texto = envioAutomatico ? textoAvisoCorteApi(comite, datosAviso, plantillaAviso) : mensajeAvisoCorte(comite, datosAviso);
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent showCloseButton={false} className="top-auto bottom-0 left-0 flex max-h-[92dvh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none bg-white p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:max-h-[90vh] sm:w-[520px] sm:max-w-[520px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-0">
        <div className="flex items-start gap-3 border-b border-[#F0EEF6] px-6 pt-5 pb-4">
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF3E0] text-[#B86400]">
            <Bell className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg font-semibold">Aviso de corte</DialogTitle>
            <DialogDescription className={cn("mt-0.5 truncate text-[13px]", GRIS)}>
              {moroso.nombre} · debe {clp.format(moroso.deuda)}
            </DialogDescription>
          </div>
          <DialogClose aria-label="Cerrar" className="flex size-9 shrink-0 items-center justify-center rounded-lg text-[#5B5970] hover:bg-[#F4F3F9]">
            <X className="size-[18px]" />
          </DialogClose>
        </div>
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold">Mensaje por WhatsApp</p>
            <div className="rounded-xl bg-[#EFEAE2] p-3">
              <div className="max-w-[94%] rounded-xl rounded-tl-sm bg-white px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-line shadow-sm">{texto}</div>
            </div>
            <p className={cn("mt-1.5 text-xs", GRIS)}>
              Plazo para pagar: {comite.diasAviso} días. Se cambia en Configuración → Cortes.
            </p>
          </div>
          {!valido ? <p className="rounded-lg bg-[#FFF6E8] px-3 py-2 text-xs text-[#6B4300]">Este socio no tiene un teléfono válido para WhatsApp. Agrégalo en su ficha de Socios.</p> : null}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-[#F0EEF6] bg-[#FAFAFD] px-6 py-3.5">
          <Button type="button" variant="ghost" onClick={onCerrar} className="h-11 rounded-xl font-semibold text-[#46435C]">
            Cancelar
          </Button>
          <Button type="button" disabled={!valido} onClick={() => onEnviar(moroso)} className="h-11 rounded-xl px-5 font-semibold">
            <MessageCircle className="size-4" />
            {envioAutomatico ? "Enviar por WhatsApp" : "Abrir WhatsApp"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Resolver una solicitud. En un reclamo la respuesta es obligatoria (el socio la
 * ve en su portal); en una baja, aprobarla deja el arranque inactivo; al
 * rechazar, el motivo es opcional pero también lo ve el socio.
 */
function ResolverDialog({
  orden,
  aprobar,
  laborDe,
  operadores,
  onCerrar,
}: {
  orden: OrdenFila;
  aprobar: boolean;
  /** Al aprobar una reparación se piden además los datos de su labor. */
  laborDe?: { insumos: Insumo[]; responsables: string[] };
  operadores: Operador[];
  onCerrar: () => void;
}) {
  const [respuesta, setRespuesta] = useState("");
  const [labor, setLabor] = useState(laborReparacionInicial);
  const [operadorId, setOperadorId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  // Solo para bajas: lo que debe hoy el arranque, y si la directiva ya lo vio.
  const [deuda, setDeuda] = useState<number | null>(null);
  const [confirmaDeuda, setConfirmaDeuda] = useState(false);

  const reclamo = orden.tipo === "RECLAMO";
  const baja = orden.tipo === "BAJA";
  const reanudacion = orden.tipo === "REANUDACION";
  useEffect(() => {
    if (orden.tipo !== "BAJA" || !aprobar) return;
    let vivo = true;
    deudaDeArranque(orden.socioId)
      .then((d) => vivo && setDeuda(d))
      .catch(() => vivo && setDeuda(0));
    return () => {
      vivo = false;
    };
  }, [orden.tipo, orden.socioId, aprobar]);

  const conDeuda = baja && aprobar && (deuda ?? 0) > 0;
  // Solo lo que va a terreno se asigna; en una reparación con labor, manda su responsable.
  const asignable = aprobar && !reclamo && !baja && !reanudacion && !(orden.tipo === "REPARACION" && laborDe) && operadores.length > 0;
  const pideTexto = reclamo || !aprobar || baja || reanudacion;

  const titulo = !aprobar
    ? `Rechazar ${TIPOS_ORDEN[orden.tipo].texto.toLowerCase()}`
    : reclamo
      ? "Responder el reclamo"
      : baja
        ? "Dar de baja el servicio"
        : reanudacion
          ? "Reanudar el servicio"
          : `Aprobar ${TIPOS_ORDEN[orden.tipo].texto.toLowerCase()}`;

  const descripcion = !aprobar
    ? "Si escribes un motivo, el socio lo ve en su portal."
    : reclamo
      ? "Tu respuesta le aparece al socio en su portal."
      : baja
        ? "El arranque queda inactivo y deja de aparecer en los cobros. Lo que debe hasta hoy no se borra."
        : reanudacion
          ? "El arranque vuelve a estar activo. Si hay que reconectarlo en terreno, ordena una reposición."
          : "Pasa a trámite: el operador (o el presidente) va a terreno y sube la foto.";

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>
            {titulo} · {orden.socioNombre}
          </DialogTitle>
          <DialogDescription>{descripcion}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          {orden.detalle && (
            <p className="rounded-lg bg-muted/60 px-3.5 py-2.5 text-[0.86rem]">
              <span className="font-medium">El socio escribió: </span>
              {orden.detalle}
            </p>
          )}
          {pideTexto && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="respuesta-orden">
                {aprobar && reclamo ? "Respuesta" : "Mensaje para el socio (opcional)"}
              </Label>
              <Textarea
                id="respuesta-orden"
                rows={4}
                maxLength={500}
                value={respuesta}
                onChange={(e) => setRespuesta(e.target.value)}
                autoFocus
              />
            </div>
          )}
          {aprobar && orden.tipo === "REPARACION" && laborDe ? <CamposLaborReparacion valor={labor} onCambio={setLabor} insumos={laborDe.insumos} responsables={laborDe.responsables} /> : null}
          {asignable ? <OperadorSelect operadores={operadores} valor={operadorId} onCambio={setOperadorId} /> : null}
          {conDeuda && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-3 text-[0.84rem]">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={confirmaDeuda}
                onChange={(e) => setConfirmaDeuda(e.target.checked)}
              />
              <span>
                <span className="font-semibold text-destructive">
                  Este arranque debe {clp.format(deuda ?? 0)}.
                </span>{" "}
                Dar de baja no borra la deuda: queda pendiente de cobro. Confirmo que quiero darlo de baja igual.
              </span>
            </label>
          )}
          {error && <p className="text-[0.88rem] text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            variant={!aprobar ? "destructive" : "default"}
            disabled={pendiente || (aprobar && reclamo && !respuesta.trim()) || (baja && aprobar && deuda === null) || (conDeuda && !confirmaDeuda)}
            onClick={() =>
              iniciar(async () => {
                setError(null);
                const r = await resolverSolicitud(orden.id, aprobar, respuesta, confirmaDeuda, aprobar && orden.tipo === "REPARACION" && laborDe ? datosDeLaborReparacion(labor) : undefined, operadorId);
                if (r.ok) {
                  toast.success(aprobar ? "Listo" : "Solicitud rechazada");
                  onCerrar();
                } else {
                  setError(r.error);
                  toast.error(r.error);
                }
              })
            }
          >
            {pendiente && <Loader2 className="animate-spin" />}
            {!aprobar ? "Rechazar" : reclamo ? "Enviar respuesta" : baja ? "Dar de baja" : reanudacion ? "Reanudar" : "Aprobar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Cambiar la nota para el operador de una orden abierta. */
function NotaOrdenDialog({ orden, onCerrar, onGuardar }: { orden: OrdenFila; onCerrar: () => void; onGuardar: (detalle: string) => void }) {
  const [detalle, setDetalle] = useState(orden.detalle ?? "");
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nota para el operador</DialogTitle>
          <DialogDescription>{orden.socioNombre}</DialogDescription>
        </DialogHeader>
        <Textarea value={detalle} onChange={(e) => setDetalle(e.target.value)} maxLength={300} rows={4} placeholder="Ej.: fuga en el empalme" autoFocus />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
          <Button onClick={() => onGuardar(detalle)}>Guardar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Elegir quién hace una orden que ya está en terreno. */
function AsignarDialog({ orden, operadores, onCerrar, onGuardar }: { orden: OrdenFila; operadores: Operador[]; onCerrar: () => void; onGuardar: (operadorId: string | null) => void }) {
  const [operadorId, setOperadorId] = useState(orden.operadorId);
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{orden.operadorId ? "Reasignar operador" : "Asignar operador"}</DialogTitle>
          <DialogDescription>
            {TIPOS_ORDEN[orden.tipo].texto} · {orden.socioNombre}
          </DialogDescription>
        </DialogHeader>
        <OperadorSelect operadores={operadores} valor={operadorId} onCambio={setOperadorId} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
          <Button disabled={operadorId === orden.operadorId} onClick={() => onGuardar(operadorId)}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
