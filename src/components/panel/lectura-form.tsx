"use client";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { CloudOff, Droplet, History, ListTodo, Loader2, Map as IconoMapa, MapPin, Menu, Users } from "lucide-react";
import { omitirLectura, registrarLectura } from "@/app/panel/lecturas/actions";
import { InstalarApp } from "@/components/socio/instalar-app";
import { Cabecera, miles, porHacer, TIPOS, type SocioTerreno, type Tarea } from "@/components/panel/terreno/comun";
import { borrarBorrador, LecturaLabor } from "@/components/panel/terreno/lectura";
import { contextoDeOrden, OrdenLabor } from "@/components/panel/terreno/orden";
import { Terminado, VistaHistorial, VistaRuta, VistaTareas, type OrdenTareas, type Registro } from "@/components/panel/terreno/vistas";
import { useUbicacionTerreno } from "@/components/panel/terreno/ubicacion";
import { distanciaM, type Punto } from "@/lib/ubicacion";
import { MenuTerreno, type UsuarioTerreno } from "@/components/panel/terreno/menu";
import type { OrdenFila } from "@/lib/ordenes-datos";
import { textoTipoLabor, type LaborFila } from "@/lib/labores-comun";
import { TIPOS_ORDEN, type TipoCampo, type TipoOrden } from "@/lib/ordenes";
import { RutasPanel, guardarRutaElegida, useRutaElegida } from "@/components/panel/rutas-panel";
import { COLOR_ESTADO, CroquisRuta } from "@/components/panel/croquis-ruta";
import { UbicacionSocioCampo } from "@/components/panel/ubicacion-socio";
import { enviarUbicacionesPendientes } from "@/lib/ubicaciones-offline";
import { enviarMarcasDeLaborPendientes } from "@/lib/labores-offline";
import type { RutaVista } from "@/lib/rutas-comun";
import {
  COLA_VACIA,
  encolarLectura,
  hayConexion,
  parsearCola,
  quitarDeCola,
  snapshotCola,
  suscribirCola,
  suscribirConexion,
  type LecturaEnCola,
} from "@/lib/lecturas-offline";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatearPeriodo } from "@/lib/boletas";
import { cn } from "@/lib/utils";

const MapaRuta = dynamic(() => import("@/components/panel/mapa-arranques").then((m) => m.MapaRuta), {
  ssr: false,
  loading: () => <div className="h-[220px] animate-pulse rounded-xl bg-[#ECEAF4]" />,
});

type LecturaReciente = {
  id: string;
  socioId: string;
  socio: string;
  periodo: string;
  valor: number;
  /** Lo que consumió contra la lectura aprobada anterior; null si es la primera. */
  consumo: number | null;
  estado: "PENDIENTE" | "APROBADA" | "RECHAZADA";
  motivoRechazo: string | null;
  creada: number;
};

/** Quién ya tiene lectura en un mes (pendiente o aprobada), la haya cargado quien la haya cargado. */
type LecturaDelMes = { socioId: string; periodo: string; estado: "PENDIENTE" | "APROBADA" };

type Omitida = { socioId: string; periodo: string; motivo: string; propia: boolean; creada: number };

type Ejecutada = { id: string; tipo: string; nota: string | null; nombre: string; cuando: number };

type EstadoForm = { ok: true; enCola?: boolean; sinFoto?: boolean } | { ok: false; error: string };

/** Lecturas que el servidor rechazó al sincronizar (p. ej. período inválido). */
type Rechazada = { lectura: LecturaEnCola; error: string };

/** Lo hecho en esta sesión (o lo que no se pudo), antes de que vuelva del servidor. */
type Anotado = { resultado: string; cuando: number };

type Vista = "labor" | "tareas" | "ruta" | "historial";

const TITULOS: Record<Vista, string> = { labor: "Tarea actual", tareas: "Tareas de hoy", ruta: "Ruta", historial: "Historial" };

const clave = (socioId: string, periodo: string) => `${socioId}|${periodo}`;
const claveLectura = (socioId: string) => `lec:${socioId}`;
const esHoy = (ms: number) => new Date(ms).toDateString() === new Date().toDateString();

const periodoActual = () => {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
};
const nombreMes = (p: string) => formatearPeriodo(p).split(" ")[0];

function SinSocios({ puedeCargar }: { puedeCargar: boolean }) {
  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col items-center rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-muted">
        <Users className="size-5 text-muted-foreground" />
      </span>
      <h1 className="mt-4 text-[1.1rem] font-semibold">Aún no tienes socios cargados</h1>
      <p className="mt-2 max-w-[42ch] text-[0.92rem] leading-relaxed text-muted-foreground">
        {puedeCargar ? "Para tomar lecturas primero hay que cargar el padrón: los socios y usuarios de tu comité." : "La directiva todavía no cargó los socios del comité. Avísale para poder tomar lecturas."}
      </p>
      {puedeCargar && (
        <Link href="/panel/socios" className={cn(buttonVariants(), "mt-5")}>
          Cargar socios
        </Link>
      )}
    </div>
  );
}

export function LecturaForm({
  socios: todosLosSocios,
  recientes,
  leidas = [],
  puedeCargarSocios = false,
  rutas = [],
  esAdmin = false,
  ordenes = [],
  labores = [],
  omitidas = [],
  ejecutadas = [],
  usuario,
}: {
  socios: SocioTerreno[];
  /** Las rutas que puede usar quien mira: las aprobadas y las propias por aprobar (el administrador ve todas). */
  rutas?: RutaVista[];
  esAdmin?: boolean;
  /** Las órdenes de corte, reposición y reparación que esperan la foto: van como labores de la ruta. */
  ordenes?: OrdenFila[];
  /** Las labores del comité en las rutas: cada socio pendiente es una labor más del recorrido. */
  labores?: LaborFila[];
  /** Los arranques que no se pudieron leer en estos meses, con el motivo. */
  omitidas?: Omitida[];
  recientes: LecturaReciente[];
  /** Las lecturas de los últimos meses de todo el comité: de ahí sale cuánto lleva leído de la ruta. */
  leidas?: LecturaDelMes[];
  /** La directiva puede ir a cargar el padrón; el operador solo avisarle. */
  puedeCargarSocios?: boolean;
  /** Las órdenes que ya ejecutó quien mira, para su historial. */
  ejecutadas?: Ejecutada[];
  usuario: UsuarioTerreno;
}) {
  const router = useRouter();
  const enviandoCola = useRef(false);
  const [enviando, setEnviando] = useState(false);
  const [vista, setVista] = useState<Vista>("labor");
  const [periodo, setPeriodo] = useState(periodoActual);
  /** La labor elegida a mano desde Tareas o Ruta; sin elección, toca la siguiente. */
  const [elegida, setElegida] = useState<string | null>(null);
  /** La última labor cerrada o saltada: la siguiente se busca desde ahí. */
  const [cursor, setCursor] = useState<string | null>(null);
  const [enMapa, setEnMapa] = useState<string | null>(null);
  const [saltadas, setSaltadas] = useState<string[]>([]);
  const [hechas, setHechas] = useState<Record<string, Anotado>>({});
  const [fallidas, setFallidas] = useState<Record<string, Anotado>>({});
  const [formKey, setFormKey] = useState(0);
  // Lo que se cargó en esta sesión: cuenta de inmediato, sin esperar a recargar.
  const [marcados, setMarcados] = useState<string[]>([]);
  const [rechazadas, setRechazadas] = useState<Rechazada[]>([]);
  const [hojaUbic, setHojaUbic] = useState(false);
  const [sinUbicacionOk, setSinUbicacionOk] = useState(false);
  const [ubicEstado, setUbicEstado] = useState<Record<string, string>>({});
  const [distancia, setDistancia] = useState<{ socioId: string; metros: number; precision: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [verRutas, setVerRutas] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(id);
  }, [toast]);

  // Las ubicaciones y las marcas de labor hechas sin señal se envían solas al abrir la pantalla y cuando vuelve la conexión.
  useEffect(() => {
    const enviar = () => {
      void enviarUbicacionesPendientes();
      void enviarMarcasDeLaborPendientes().then((n) => {
        if (n > 0) {
          setToast(n === 1 ? "Se envió 1 marca guardada sin señal" : `Se enviaron ${n} marcas guardadas sin señal`);
          router.refresh();
        }
      });
    };
    enviar();
    window.addEventListener("online", enviar);
    return () => window.removeEventListener("online", enviar);
  }, [router]);

  // Con espacio suficiente se ven a la vez las tareas, la labor y la ruta. Se mide el hueco que deja el
  // menú lateral del panel, no la ventana: con el menú abierto queda menos que con él recogido.
  const [enPC, setEnPC] = useState(false);
  const medirAncho = useCallback((nodo: HTMLDivElement | null) => {
    if (!nodo) return;
    const observador = new ResizeObserver(([e]) => setEnPC(e.contentRect.width >= 900));
    observador.observe(nodo);
    return () => observador.disconnect();
  }, []);

  // La ruta que eligió este teléfono: sus socios, en el orden del recorrido. Sin ruta, todos por orden alfabético.
  const elegidaGuardada = useRutaElegida();
  const rutaActiva = rutas.find((r) => r.id === elegidaGuardada) ?? null;
  const socios = useMemo(() => {
    if (!rutaActiva) return todosLosSocios;
    const porId = new Map(todosLosSocios.map((s) => [s.id, s]));
    return rutaActiva.socioIds.flatMap((id) => porId.get(id) ?? []);
  }, [rutaActiva, todosLosSocios]);
  const socioPorId = useMemo(() => new Map(todosLosSocios.map((s) => [s.id, s])), [todosLosSocios]);

  const crudoCola = useSyncExternalStore(suscribirCola, snapshotCola, () => COLA_VACIA);
  const cola = useMemo(() => parsearCola(crudoCola), [crudoCola]);
  const enLinea = useSyncExternalStore(suscribirConexion, hayConexion, () => true);
  // El formulario se arma solo en el navegador: recupera el borrador del teléfono sin desajustes con el servidor.
  const enNavegador = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  // Quién ya tiene lectura en cada mes: lo del servidor, lo cargado ahora y lo que espera señal.
  const estadoPorClave = useMemo(() => {
    const m = new Map<string, "PENDIENTE" | "APROBADA">();
    for (const l of leidas) m.set(clave(l.socioId, l.periodo), l.estado);
    for (const k of marcados) m.set(k, "PENDIENTE");
    for (const c of cola) m.set(clave(c.socioId, c.periodo), "PENDIENTE");
    return m;
  }, [leidas, marcados, cola]);

  const periodoValido = /^\d{4}-(0[1-9]|1[0-2])$/.test(periodo);

  // Las labores del día, en el orden del recorrido: la lectura de cada socio y, justo después, sus órdenes y labores.
  // Las de socios fuera de la ruta van al final.
  const tareasRuta = useMemo(() => {
    const base = (key: string, s: SocioTerreno | undefined, socioId: string, nombre: string) => ({
      key,
      socioId,
      nombre,
      numero: s?.numeroCliente ?? null,
      medidor: s?.medidor ?? null,
      direccion: s?.direccion ?? "Sin dirección registrada",
      ubicacion: s?.ubicacion ?? null,
    });
    const estadoDe = (key: string, pendienteCon: string | null): Pick<Tarea, "estado" | "resultado"> => {
      if (hechas[key]) return { estado: "hecha", resultado: hechas[key].resultado };
      if (fallidas[key]) return { estado: "no-realizada", resultado: `No se pudo: ${fallidas[key].resultado}` };
      if (saltadas.includes(key)) return { estado: "saltada", resultado: null };
      // Quedó pendiente de otro día con un motivo: sigue por hacer, con el motivo a la vista.
      if (pendienteCon) return { estado: "saltada", resultado: `No se pudo: ${pendienteCon}` };
      return { estado: "pendiente", resultado: null };
    };

    const lecturaDe = (s: SocioTerreno): Tarea => {
      const key = claveLectura(s.id);
      const comun = { ...base(key, s, s.id, s.nombre), tipo: "LECTURA" as const };
      if (estadoPorClave.has(clave(s.id, periodo))) {
        const l = recientes.find((r) => r.socioId === s.id && r.periodo === periodo && r.estado !== "RECHAZADA");
        return { ...comun, contexto: null, urgente: false, estado: "hecha", resultado: hechas[key]?.resultado ?? (l ? `Lectura ${miles(l.valor)} m³` : "Lectura registrada") };
      }
      const rechazo = recientes.find((r) => r.socioId === s.id && r.periodo === periodo && r.estado === "RECHAZADA");
      const omitida = omitidas.find((o) => o.socioId === s.id && o.periodo === periodo);
      const hoyOmitida = omitida && esHoy(omitida.creada);
      return {
        ...comun,
        contexto: rechazo ? `Rechazada: ${miles(rechazo.valor)} m³${rechazo.motivoRechazo ? ` · «${rechazo.motivoRechazo}»` : ""}. Vuelve a leer` : null,
        urgente: Boolean(rechazo),
        ...(hoyOmitida && !hechas[key] ? { estado: "no-realizada" as const, resultado: `No se pudo leer: ${omitida.motivo}` } : estadoDe(key, omitida?.motivo ?? null)),
      };
    };

    const deOrdenes: Tarea[] = ordenes.map((o) => {
      const s = socioPorId.get(o.socioId);
      return {
        ...base(o.id, s, o.socioId, o.socioNombre),
        tipo: o.tipo as TipoCampo,
        direccion: o.socioDireccion ?? "Sin dirección registrada",
        contexto: contextoDeOrden(o.detalle, o.tipo === "CORTE" ? o.deudaAlOrdenar : null),
        // Reponer el agua a quien pagó siempre corre prisa; lo demás, si la oficina lo marcó.
        urgente: o.urgente || o.tipo === "REPOSICION",
        orden: { id: o.id },
        ...estadoDe(o.id, o.nota?.startsWith("No se pudo: ") ? o.nota.slice(12) : null),
      };
    });
    const deLabores: Tarea[] = labores.flatMap((l) =>
      l.socios.map((x) => {
        const key = `labor:${l.id}:${x.paradaId}`;
        return {
          ...base(key, socioPorId.get(x.socioId), x.socioId, x.nombre),
          tipo: "LABOR" as const,
          contexto: `${textoTipoLabor(l.tipo)}: ${l.titulo}`,
          urgente: false,
          labor: { laborId: l.id, paradaId: x.paradaId, titulo: l.titulo, lugar: l.lugar, cuando: `${l.fecha.split("-").reverse().join("-")}${l.hora ? ` · ${l.hora}` : ""}` },
          ...(x.hecha ? { estado: "hecha" as const, resultado: "Hecha" } : estadoDe(key, x.nota ?? null)),
        };
      })
    );
    const otras = [...deOrdenes, ...deLabores];
    const enRuta = new Set(socios.map((s) => s.id));
    return [...socios.flatMap((s) => [lecturaDe(s), ...otras.filter((t) => t.socioId === s.id)]), ...otras.filter((t) => !enRuta.has(t.socioId))];
  }, [socios, socioPorId, ordenes, labores, omitidas, recientes, periodo, estadoPorClave, hechas, fallidas, saltadas]);

  // El orden de la lista: el de la ruta, o por cercanía medida desde donde estaba el teléfono al elegirlo (no se mueve con
  // cada paso: así la tarea que sigue no salta mientras se camina).
  const { permiso, aqui, pedir } = useUbicacionTerreno();
  const [orden, setOrden] = useState<OrdenTareas>("ruta");
  const [desde, setDesde] = useState<Punto | null>(null);
  const medirDesdeAqui = () => {
    if (aqui) setDesde({ lat: aqui.lat, lng: aqui.lng });
  };
  // Con un orden por cercanía ya elegido y sin medida todavía, vale la primera posición que llegue.
  const origen = desde ?? (orden !== "ruta" && aqui ? { lat: aqui.lat, lng: aqui.lng } : null);
  const elegirOrden = (o: OrdenTareas) => {
    setOrden(o);
    if (o === "ruta") return;
    if (permiso !== "granted") pedir();
    else medirDesdeAqui();
  };
  const distancias = useMemo(() => {
    const m = new Map<string, number>();
    if (!origen) return m;
    for (const t of tareasRuta) if (t.ubicacion) m.set(t.key, distanciaM(origen, t.ubicacion));
    return m;
    // `origen` se rearma en cada render; solo importa cuando cambia de lugar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tareasRuta, origen?.lat, origen?.lng]);
  const tareas = useMemo(() => {
    if (orden === "ruta" || distancias.size === 0) return tareasRuta;
    const signo = orden === "cerca" ? 1 : -1;
    // Las que no tienen ubicación van al final, en su orden de ruta.
    return tareasRuta
      .map((t, i) => ({ t, i, d: distancias.get(t.key) }))
      .sort((a, b) => (a.d === undefined ? 1 : 0) - (b.d === undefined ? 1 : 0) || (a.d !== undefined && b.d !== undefined ? signo * (a.d - b.d) : 0) || a.i - b.i)
      .map((x) => x.t);
  }, [tareasRuta, distancias, orden]);

  // Primero las urgentes, después lo que sigue en la ruta desde la última cerrada, y al final las saltadas.
  const siguiente = useMemo(() => {
    const otras = tareas.filter((t) => t.key !== cursor);
    const desde = tareas.findIndex((t) => t.key === cursor);
    const despues = tareas.slice(desde + 1);
    return (
      otras.find((t) => t.urgente && t.estado === "pendiente") ??
      despues.find((t) => t.estado === "pendiente") ??
      otras.find((t) => t.estado === "pendiente") ??
      despues.find((t) => t.estado === "saltada") ??
      tareas.find(porHacer) ??
      null
    );
  }, [tareas, cursor]);
  const actual = (elegida ? tareas.find((t) => t.key === elegida && t.estado !== "hecha") : null) ?? siguiente;

  // Lo ejecutado hoy que el servidor ya sacó de la lista igual cuenta en el avance.
  const fueraDeLista = ejecutadas.filter((e) => esHoy(e.cuando) && !tareas.some((t) => t.key === e.id)).length;
  const total = tareas.length + fueraDeLista;
  const listas = tareas.filter((t) => !porHacer(t)).length + fueraDeLista;
  const pct = total ? Math.round((listas / total) * 100) : 0;

  function avanzar(desde: string) {
    setCursor(desde);
    setElegida(null);
    setFormKey((k) => k + 1);
    setHojaUbic(false);
  }

  function irA(key: string) {
    setElegida(key);
    setSaltadas((s) => s.filter((k) => k !== key));
    setFallidas((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== key)));
    setEnMapa(key);
    setFormKey((k) => k + 1);
    setVista("labor");
  }

  function saltar(t: Tarea) {
    setSaltadas((s) => (tareas.every((x) => !porHacer(x) || x.key === t.key || s.includes(x.key)) ? [] : [...s.filter((k) => k !== t.key), t.key]));
    if (t.tipo === "LECTURA") borrarBorrador();
    avanzar(t.key);
    setToast(`Saltaste a ${t.nombre.split(" ")[0]}. Sigue en Tareas`);
  }

  async function sinLectura(t: Tarea, motivo: string) {
    // Sin señal el motivo no puede guardarse: la labor se salta y queda pendiente.
    const r = await omitirLectura(t.socioId, periodo, motivo).catch(() => null);
    if (!r) {
      saltar(t);
      return setToast("Sin señal: el motivo no se guardó. Queda pendiente");
    }
    if (!r.ok) return setToast(r.error);
    setFallidas((f) => ({ ...f, [t.key]: { resultado: motivo, cuando: Date.now() } }));
    borrarBorrador();
    avanzar(t.key);
    setToast(`Anotado: no se pudo leer a ${t.nombre.split(" ")[0]}`);
  }

  function alGuardar(socioId: string, valor: number, guardadaEnTelefono: boolean, sinFoto = false) {
    const nombre = (socioPorId.get(socioId)?.nombre ?? "Socio").split(" ")[0];
    const key = claveLectura(socioId);
    setHechas((h) => ({ ...h, [key]: { resultado: `Lectura ${miles(valor)} m³`, cuando: Date.now() } }));
    borrarBorrador();
    avanzar(key);
    setToast(sinFoto ? `${nombre}: guardada sin la foto, no cabía en el teléfono` : guardadaEnTelefono ? `${nombre}: guardada en el teléfono, se envía cuando haya señal` : `Listo: lectura de ${nombre}`);
  }

  function guardarSinConexion(formData: FormData): EstadoForm {
    const campo = (n: string) => String(formData.get(n) ?? "");
    const socioId = campo("socioId");
    const lectura = {
      socioId,
      socioNombre: socios.find((s) => s.id === socioId)?.nombre ?? "Socio",
      periodo: campo("periodo"),
      valor: campo("valor"),
      observacion: campo("observacion"),
      medidorCambiado: campo("medidorCambiado"),
      lecturaFinalAnterior: campo("lecturaFinalAnterior"),
      comoInicial: campo("comoInicial"),
      estadoMedidor: campo("estadoMedidor"),
    };
    const foto = campo("fotoBase64");
    if (encolarLectura(foto ? { ...lectura, fotoMime: campo("fotoMime"), fotoBase64: foto } : lectura)) return { ok: true, enCola: true };
    // Las fotos pesan: si no caben en el teléfono, la lectura se guarda igual.
    if (foto && encolarLectura(lectura)) return { ok: true, enCola: true, sinFoto: true };
    return { ok: false, error: "No hay señal y este teléfono no dejó guardar la lectura. Anótala y envíala cuando tengas conexión." };
  }

  async function enviar(formData: FormData): Promise<EstadoForm> {
    if (!hayConexion()) return guardarSinConexion(formData);
    try {
      return await registrarLectura(null, formData);
    } catch (error) {
      // Señal que se cayó justo al enviar. Cualquier otro error es un bug
      // real y no debe esconderse en la cola.
      if (error instanceof TypeError || !hayConexion()) {
        return guardarSinConexion(formData);
      }
      throw error;
    }
  }

  const [, accion, pendiente] = useActionState<EstadoForm | null, FormData>(async (_prev, formData) => {
    const r = await enviar(formData);
    if (r.ok) {
      const socioId = String(formData.get("socioId") ?? "");
      setMarcados((m) => [...m, clave(socioId, String(formData.get("periodo") ?? ""))]);
      alGuardar(socioId, Number(formData.get("valor")), !!r.enCola, !!r.sinFoto);
      // Con señal, la lista «Mis lecturas» se pone al día en segundo plano (sin esperar al guardar).
      if (!r.enCola) router.refresh();
      // Una vibración corta confirma el guardado sin mirar la pantalla.
      navigator.vibrate?.(40);
    } else {
      setToast(r.error);
    }
    return r;
  }, null);

  // El service worker deja abierta esta pantalla sin señal. Sin soporte o con
  // un fallo al registrarlo, el formulario sigue funcionando: solo no abre
  // offline desde cero.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/panel/lecturas" }).catch(() => {});
  }, []);

  async function enviarCola() {
    if (enviandoCola.current) return;
    enviandoCola.current = true;
    setEnviando(true);
    let enviadas = 0;
    try {
      for (const lectura of parsearCola(snapshotCola())) {
        const datos = new FormData();
        datos.set("socioId", lectura.socioId);
        datos.set("periodo", lectura.periodo);
        datos.set("valor", lectura.valor);
        if (lectura.observacion) datos.set("observacion", lectura.observacion);
        if (lectura.comoInicial) datos.set("comoInicial", lectura.comoInicial);
        if (lectura.estadoMedidor) datos.set("estadoMedidor", lectura.estadoMedidor);
        if (lectura.fotoBase64) {
          datos.set("fotoMime", lectura.fotoMime ?? "image/jpeg");
          datos.set("fotoBase64", lectura.fotoBase64);
        }
        if (lectura.medidorCambiado === "1") {
          datos.set("medidorCambiado", "1");
          if (lectura.lecturaFinalAnterior) datos.set("lecturaFinalAnterior", lectura.lecturaFinalAnterior);
        }

        try {
          const r = await registrarLectura(null, datos);
          quitarDeCola(lectura.idLocal);
          if (r.ok) enviadas++;
          else setRechazadas((prev) => [...prev, { lectura, error: r.error }]);
        } catch {
          break; // sigue sin señal: se reintenta al volver la conexión
        }
      }
    } finally {
      enviandoCola.current = false;
      setEnviando(false);
    }
    if (enviadas > 0) router.refresh();
  }

  // Al volver la señal (o al abrir la pantalla con conexión) se vacía la cola.
  useEffect(() => {
    if (enLinea && cola.length > 0) void enviarCola();
    // enviarCola solo usa refs y el store local: no depende del render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enLinea, cola.length]);

  // El historial: lo que espera señal, lo que ya está en el servidor y lo anotado en esta sesión.
  const registros = useMemo<Registro[]>(() => {
    const nombreDe = (id: string) => socioPorId.get(id)?.nombre ?? "Socio";
    const locales: Registro[] = cola.map((c) => ({
      id: c.idLocal,
      tipo: "LECTURA",
      nombre: c.socioNombre,
      resultado: `Lectura ${miles(Number(c.valor))} m³`,
      cuando: c.guardadaEn,
      estado: "hecha",
      envio: enviando ? "enviando" : "en-cola",
    }));
    const lecturas: Registro[] = recientes.map((l) => {
      const rechazada = l.estado === "RECHAZADA";
      const sinRepetir = rechazada && l.periodo === periodo && !estadoPorClave.has(clave(l.socioId, l.periodo));
      const detalle = `${miles(l.valor)} m³${l.consumo === null ? "" : ` · consumo ${miles(l.consumo)}`}`;
      return {
        id: l.id,
        tipo: "LECTURA",
        nombre: l.socio,
        resultado: rechazada ? `Rechazada: ${l.motivoRechazo ?? detalle}` : `Lectura ${detalle}${l.estado === "PENDIENTE" ? " · por aprobar" : ""}`,
        cuando: l.creada,
        estado: rechazada ? "no-realizada" : "hecha",
        envio: "enviada",
        repetir: sinRepetir ? claveLectura(l.socioId) : undefined,
      };
    });
    const sinLeer: Registro[] = omitidas
      .filter((o) => o.propia)
      .map((o) => ({ id: `om:${o.socioId}:${o.periodo}`, tipo: "LECTURA", nombre: nombreDe(o.socioId), resultado: `No se pudo leer: ${o.motivo}`, cuando: o.creada, estado: "no-realizada", envio: "enviada" }));
    const ordenesHechas: Registro[] = ejecutadas.map((e) => ({
      id: e.id,
      tipo: e.tipo as TipoCampo,
      nombre: e.nombre,
      resultado: e.nota ?? TIPOS_ORDEN[e.tipo as TipoOrden].texto,
      cuando: e.cuando,
      estado: "hecha",
      envio: "enviada",
    }));
    const yaEnServidor = new Set([...ordenesHechas, ...sinLeer].map((r) => r.id));
    const sesion: Registro[] = [
      ...Object.entries(hechas).map(([key, a]) => ({ key, a, estado: "hecha" as const })),
      ...Object.entries(fallidas).map(([key, a]) => ({ key, a, estado: "no-realizada" as const })),
    ].flatMap(({ key, a, estado }) => {
      const t = tareas.find((x) => x.key === key);
      // Las lecturas tomadas ya salen de la cola o del servidor.
      if (!t || yaEnServidor.has(key) || (t.tipo === "LECTURA" && (estado === "hecha" || yaEnServidor.has(`om:${t.socioId}:${periodo}`)))) return [];
      return [{ id: `s:${key}`, tipo: t.tipo, nombre: t.nombre, resultado: estado === "hecha" ? a.resultado : `No se pudo: ${a.resultado}`, cuando: a.cuando, estado, envio: "enviada" as const }];
    });
    return [...locales, ...lecturas, ...sinLeer, ...ordenesHechas, ...sesion];
  }, [cola, recientes, omitidas, ejecutadas, hechas, fallidas, tareas, socioPorId, enviando, periodo, estadoPorClave]);

  // Sin padrón no hay a quién tomarle la lectura: se dice claro, en vez de una pantalla vacía.
  if (socios.length === 0) {
    return <SinSocios puedeCargar={puedeCargarSocios} />;
  }

  const socio = actual ? socioPorId.get(actual.socioId) : undefined;
  const lejos = distancia && actual && distancia.socioId === actual.socioId ? distancia : null;
  // Solo se bloquea cuando el GPS asegura que está lejos: descontando su margen de error.
  const cerca = !lejos || lejos.metros - lejos.precision <= 100;
  const enCola = cola.length;
  const enMapaTarea = tareas.find((t) => t.key === enMapa) ?? actual ?? tareas[0] ?? null;
  const nombreRuta = rutaActiva ? rutaActiva.nombre : "Todos los socios";
  const urgentes = tareas.some((t) => t.urgente && t.estado === "pendiente");

  const cabecera = actual && (
    <Cabecera tarea={actual}>
      <UbicacionSocioCampo
        key={actual.socioId}
        socioId={actual.socioId}
        nombre={actual.nombre}
        numero={actual.numero}
        ubicacion={actual.ubicacion}
        abierta={hojaUbic}
        onAbierta={setHojaUbic}
        onEstado={(e) => setUbicEstado((m) => ({ ...m, [actual.socioId]: e }))}
        onDistancia={(socioId, d) => setDistancia(d ? { socioId, ...d } : null)}
      />
    </Cabecera>
  );

  const laborEl = (!actual ? (
        <Terminado enCola={enCola} onHistorial={() => setVista("historial")} />
      ) : !enNavegador ? (
        <div className="flex-1 p-3 lg:mx-auto lg:w-full lg:max-w-[640px]">{cabecera}</div>
      ) : actual.tipo === "LECTURA" && socio ? (
        <LecturaLabor
          key={`${actual.key}-${periodo}-${formKey}`}
          socio={socio}
          periodo={periodo}
          enLinea={enLinea}
          cerca={cerca}
          metros={lejos?.metros ?? null}
          repetir={actual.urgente}
          bloqueado={estadoPorClave.get(clave(socio.id, periodo)) === "PENDIENTE" || !periodoValido}
          pendiente={pendiente}
          accion={accion}
          sinUbicacion={!socio.ubicacion && !ubicEstado[socio.id]}
          onMarcarUbicacion={() => setHojaUbic(true)}
          onSaltar={() => saltar(actual)}
          onSinLectura={(motivo) => void sinLectura(actual, motivo)}
          onToast={setToast}
          cabecera={cabecera}
          tecladoAPedido={enPC}
        />
      ) : (
        <OrdenLabor
          key={`${actual.key}-${formKey}`}
          tarea={actual}
          cerca={cerca}
          cabecera={cabecera}
          onToast={setToast}
          onSaltar={() => saltar(actual)}
          onHecha={(resultado, pendiente) => {
            setHechas((h) => ({ ...h, [actual.key]: { resultado, cuando: Date.now() } }));
            avanzar(actual.key);
            setToast(pendiente ? "Guardado en el teléfono: se envía al volver la señal" : `Listo: ${TIPOS[actual.tipo].label.toLowerCase()} de ${actual.nombre.split(" ")[0]}`);
            if (!pendiente) router.refresh();
          }}
          onNoSePudo={(motivo, pendiente) => {
            setFallidas((f) => ({ ...f, [actual.key]: { resultado: motivo, cuando: Date.now() } }));
            avanzar(actual.key);
            setToast(pendiente ? "Guardado en el teléfono: se envía al volver la señal" : `Anotado: no se pudo con ${actual.nombre.split(" ")[0]}`);
          }}
        />)
  );
  const tareasEl = <VistaTareas tareas={tareas} actual={actual?.key ?? null} onIr={irA} orden={orden} onOrden={elegirOrden} distancias={distancias} permiso={permiso} onActualizar={medirDesdeAqui} />;
  const puntosRuta = socios.flatMap((s, i) => {
    if (!s.ubicacion) return [];
    const t = tareas.find((x) => x.key === claveLectura(s.id));
    const estado =
      t?.estado === "hecha" ? ("hecho" as const) : t?.estado === "no-realizada" ? ("fallido" as const) : actual?.socioId === s.id ? ("actual" as const) : t?.estado === "saltada" ? ("saltado" as const) : ("pendiente" as const);
    return [{ n: i + 1, lat: s.ubicacion.lat, lng: s.ubicacion.lng, estado, urgente: tareas.some((x) => x.socioId === s.id && x.urgente && x.estado === "pendiente") }];
  });
  const sinUbicar = socios.filter((s) => !s.ubicacion).length;
  const rutaEl = (
      <VistaRuta
        tareas={tareas}
        actual={actual?.key ?? null}
        elegida={enMapaTarea}
        onElegir={setEnMapa}
        onIr={irA}
        filtros={
          <>
            <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => setVerRutas(true)}>
              {nombreRuta} · Cambiar ruta
            </Button>
            <label className={cn(buttonVariants({ variant: "outline", size: "sm" }), "relative rounded-full")}>
              <span className="capitalize">{nombreMes(periodo)}</span> · Cambiar mes
              <input
                type="month"
                aria-label="Mes de las lecturas"
                value={periodo}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setPeriodo(e.target.value);
                  setElegida(null);
                  setCursor(null);
                  setSaltadas([]);
                  setHechas({});
                  setFallidas({});
                }}
                // Tocar el campo invisible no siempre abre el calendario: se abre a mano.
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker();
                  } catch {
                    /* el navegador lo abre por su cuenta */
                  }
                }}
                className="absolute inset-0 size-full cursor-pointer opacity-0"
              />
            </label>
          </>
        }
        mapa={
          // Antes del mapa se pide la ubicación (si aún no se decidió), para marcar dónde está quien lo mira.
          permiso === "prompt" && !sinUbicacionOk ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl bg-[#F3F4FA] px-6 py-8 text-center ring-1 ring-[#ECEAF4]">
              <span className="grid size-12 place-items-center rounded-full bg-[#ECE8FD] text-primary">
                <MapPin className="size-6" aria-hidden />
              </span>
              <p className="text-base font-bold">Activa tu ubicación</p>
              <p className="text-[13px] text-muted-foreground">Así ves dónde estás en el mapa y puedes ordenar las tareas por cercanía.</p>
              <Button type="button" className="w-full rounded-xl" onClick={pedir}>
                Activar ubicación
              </Button>
              <button type="button" onClick={() => setSinUbicacionOk(true)} className="text-[13px] font-semibold text-muted-foreground">
                Ahora no
              </button>
            </div>
          ) : // Con señal, el mapa real; sin señal no cargan las imágenes, así que queda el croquis.
          enLinea && puntosRuta.length > 0 ? (
            <>
              <MapaRuta
                alto={enPC ? 340 : 220}
                puntos={puntosRuta.map((p) => ({ n: p.n, lat: p.lat, lng: p.lng, color: COLOR_ESTADO[p.estado], actual: p.estado === "actual", urgente: p.urgente }))}
                onElegir={(n) => setEnMapa(claveLectura(socios[n - 1].id))}
              />
              {sinUbicar > 0 && <p className="mt-1.5 text-right text-[11px] font-medium text-[#8A4B00]">{sinUbicar} sin ubicación</p>}
            </>
          ) : (
            <CroquisRuta nombre={nombreRuta} color="#3607f3" seguirme puntos={puntosRuta} faltan={sinUbicar} onElegir={(n) => setEnMapa(claveLectura(socios[n - 1].id))} />
          )
        }
        pie={
          <div className="mt-3">
            <InstalarApp compacto titulo="Lleva la app a terreno" descripcion="Carga lecturas en terreno, aunque no haya señal." />
          </div>
        }
      />
  );
  const histEl = (
      <VistaHistorial
        registros={registros}
        enLinea={enLinea}
        porEnviar={enCola}
        onReintentar={() => void enviarCola()}
        onRepetir={irA}
        avisos={
          rechazadas.length > 0 && (
            <div className="mx-3 mt-3 flex-none rounded-2xl bg-[#fde8eb] p-3 text-[13px] text-[#7a0c1f]">
              {rechazadas.map((r) => (
                <p key={r.lectura.idLocal}>
                  {r.lectura.socioNombre}: {r.error}
                </p>
              ))}
              <Button type="button" variant="outline" size="sm" className="mt-2 w-full bg-white" onClick={() => setRechazadas([])}>
                Entendido
              </Button>
            </div>
          )
        }
      />
  );

  return (
    <div className="fixed inset-0 z-40 md:relative md:inset-auto md:z-auto md:grid md:place-items-center lg:-m-6 lg:-mb-28 lg:block lg:h-[calc(100dvh-56px)] lg:overflow-hidden">
    <div ref={medirAncho} className="relative flex size-full min-w-0 flex-col overflow-hidden bg-[#f4f3fa] md:h-[calc(100dvh-104px)] md:min-h-[640px] md:max-w-[430px] md:rounded-[28px] md:border md:border-border lg:h-full lg:min-h-0 lg:max-w-none lg:rounded-none lg:border-0">
      <header className="flex-none bg-white">
        <div className="flex items-center gap-2.5 px-4 pt-[calc(12px+env(safe-area-inset-top))] pb-3">
          {/* En el computador el menú ya está en la barra del panel. */}
          {!enPC && (
            <Button type="button" variant="ghost" size="icon" className="size-11 flex-none rounded-xl bg-[#f4f3fa] hover:bg-[#e9e7f5]" aria-label="Menú" onClick={() => setMenu(true)}>
              <Menu />
            </Button>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-lg leading-tight font-extrabold tracking-tight">{enPC ? "Modo terreno" : TITULOS[vista]}</p>
            <p className="truncate text-xs text-muted-foreground">
              {listas} de {total} hechas
            </p>
          </div>
          {enPC && (
            <div className="flex flex-none rounded-xl bg-muted p-1" role="tablist" aria-label="Vista" data-tour="ter-nav">
              {(
                [
                  ["labor", "Tarea actual", Droplet],
                  ["historial", "Historial", History],
                ] as const
              ).map(([id, texto, Icono]) => {
                const activa = (vista === "historial") === (id === "historial");
                return (
                  <button key={id} type="button" role="tab" aria-selected={activa} onClick={() => setVista(id)} className={cn("flex h-9 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold", activa ? "bg-white text-primary shadow-sm" : "text-muted-foreground")}>
                    <Icono className="size-4" aria-hidden /> {texto}
                    {id === "historial" && enCola > 0 && <span className="rounded-full bg-[#e0a100] px-1.5 text-[10px] font-bold text-white">{enCola}</span>}
                  </button>
                );
              })}
            </div>
          )}
          <span
            data-tour="ter-estado"
            role="status"
            className={cn("flex h-9 flex-none items-center gap-1.5 rounded-full px-3 text-xs font-semibold", enLinea ? "bg-[#e7f8ef] text-[#0b7a46]" : "bg-[#fff1d6] text-[#8a5a00]")}
          >
            {!enLinea ? <CloudOff className="size-3.5" aria-hidden /> : enCola ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <span className="size-2 rounded-full bg-[#1faa63]" />}
            {!enLinea ? `Sin señal${enCola ? ` · ${enCola}` : ""}` : enCola ? `Enviando ${enCola}` : "Al día"}
          </span>
        </div>
        <div className="h-1 bg-muted" role="progressbar" aria-label="Avance del día" aria-valuenow={listas} aria-valuemin={0} aria-valuemax={total}>
          <div className="h-full rounded-r-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
      </header>

      {enPC ? (
        <main className="grid min-h-0 flex-1 grid-cols-[minmax(230px,26%)_minmax(0,1fr)_minmax(340px,35%)]">
          <aside aria-label="Tareas de hoy" className="flex min-h-0 flex-col border-r border-border">
            {tareasEl}
          </aside>
          <div className="flex min-h-0 flex-col">{vista === "historial" ? histEl : laborEl}</div>
          <aside aria-label="Ruta" data-tour="ter-ruta" className="flex min-h-0 flex-col border-l border-border bg-white">
            {rutaEl}
          </aside>
        </main>
      ) : (
        <main className="flex min-h-0 flex-1 flex-col">
          {vista === "labor" && laborEl}
          {vista === "tareas" && tareasEl}
          {vista === "ruta" && rutaEl}
          {vista === "historial" && histEl}
        </main>
      )}

      {!enPC && (
        <nav aria-label="Modo terreno" data-tour="ter-nav" className="grid flex-none grid-cols-4 border-t border-border bg-white pt-2 pb-[calc(12px+env(safe-area-inset-bottom))] text-[11px] font-semibold">
          {(
            [
              ["labor", "Actual", Droplet],
              ["tareas", "Tareas", ListTodo],
              ["ruta", "Ruta", IconoMapa],
              ["historial", "Historial", History],
            ] as const
          ).map(([id, texto, Icono]) => (
            <button
              key={id}
              type="button"
              data-tour={id === "ruta" ? "ter-ruta" : undefined}
              aria-current={vista === id ? "page" : undefined}
              onClick={() => setVista(id)}
              className={cn("relative flex flex-col items-center gap-1", vista === id ? "text-primary" : "text-muted-foreground")}
            >
              <Icono className="size-5" aria-hidden />
              {texto}
              {id === "historial" && enCola > 0 && <span className="absolute -top-1 left-1/2 ml-2 grid min-w-4 place-items-center rounded-full bg-[#e0a100] px-1 text-[10px] font-bold text-white">{enCola}</span>}
              {id === "tareas" && urgentes && <span className="absolute top-0 left-1/2 ml-2 size-2 rounded-full bg-[#c8102e]" />}
            </button>
          ))}
        </nav>
      )}

      <MenuTerreno abierto={menu} onAbierto={setMenu} usuario={usuario} enCola={enCola} enLinea={enLinea} onEnviar={() => (enLinea ? void enviarCola() : setToast("Sin señal. Se envían solas apenas vuelva"))} />

      {toast && (
        <div role="status" className="animate-in fade-in slide-in-from-top-2 absolute inset-x-4 top-20 z-50 rounded-xl lg:inset-x-auto lg:left-1/2 lg:w-[440px] lg:-translate-x-1/2 bg-foreground px-4 py-3 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}

      {verRutas && (
        <RutasPanel
          socios={todosLosSocios.map((s) => ({ id: s.id, nombre: s.nombre, numeroCliente: s.numeroCliente, lat: s.ubicacion?.lat ?? null, lng: s.ubicacion?.lng ?? null }))}
          rutas={rutas}
          esAdmin={esAdmin}
          elegida={rutaActiva?.id ?? ""}
          onElegir={(id) => {
            guardarRutaElegida(id);
            setElegida(null);
            setCursor(null);
            setEnMapa(null);
            setSaltadas([]);
          }}
          onCerrar={() => setVerRutas(false)}
        />
      )}
    </div>
    </div>
  );
}
