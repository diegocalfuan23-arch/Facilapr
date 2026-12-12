"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ClipboardList, MapPin, Navigation, CloudOff, Delete, Droplets, Map as IconoMapa, Menu, Search, SkipForward, Users } from "lucide-react";
import { omitirLectura, registrarLectura } from "@/app/panel/lecturas/actions";
import { InstalarApp } from "@/components/socio/instalar-app";
import { ParadaOrden, PARADA, type Tarea } from "@/components/panel/terreno-orden";
import type { OrdenFila } from "@/lib/ordenes-datos";
import { textoTipoLabor, type LaborFila } from "@/lib/labores-comun";
import { TIPOS_ORDEN } from "@/lib/ordenes";
import { AvatarSocio } from "@/components/panel/avatar-socio";
import { RutasPanel, guardarRutaElegida, useRutaElegida } from "@/components/panel/rutas-panel";
import { CroquisRuta } from "@/components/panel/croquis-ruta";
import { UbicacionSocioCampo, type UbicacionSocio } from "@/components/panel/ubicacion-socio";
import { useSidebar } from "@/components/ui/sidebar";
import { enviarUbicacionesPendientes } from "@/lib/ubicaciones-offline";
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
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { formatearPeriodo } from "@/lib/boletas";
import { formatearRut } from "@/lib/formato";
import type { OpcionSocio } from "@/components/panel/socio-buscador";
import "./terreno.css";


/** `anterior`: la última lectura aprobada del socio (o, si no tiene, la de su última boleta): la base del consumo. */
type Socio = OpcionSocio & {
  anterior: { valor: number; periodo: string; origen: "LECTURA" | "BOLETA" } | null;
  /** Su consumo típico (m³ por mes), si tiene lecturas aprobadas con las que calcularlo. */
  promedio?: number | null;
  /** El número que trae su medidor, si se anotó. */
  medidor?: string | null;
  /** Dónde queda su casa, si alguien la marcó con el GPS. */
  ubicacion?: UbicacionSocio | null;
};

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
};

/** Quién ya tiene lectura en un mes (pendiente o aprobada), la haya cargado quien la haya cargado. */
type LecturaDelMes = { socioId: string; periodo: string; estado: "PENDIENTE" | "APROBADA" };

type EstadoForm = { ok: true; enCola?: boolean } | { ok: false; error: string };

/** Lecturas que el servidor rechazó al sincronizar (p. ej. período inválido). */
type Rechazada = { lectura: LecturaEnCola; error: string };

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const miles = (n: number) => n.toLocaleString("es-CL");
const clave = (socioId: string, periodo: string) => `${socioId}|${periodo}`;

const periodoActual = () => {
  const hoy = new Date();
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
};
const nombreMes = (p: string) => formatearPeriodo(p).split(" ")[0];

// ---- el borrador: si la app se cierra a mitad de una lectura, se recupera lo anotado
const CLAVE_BORRADOR = "facilapr.terreno.borrador";
type Borrador = { socioId: string; periodo: string; valor: string; obs: string | null };
function leerBorrador(socioId: string, periodo: string): Borrador | null {
  try {
    const b = JSON.parse(localStorage.getItem(CLAVE_BORRADOR) ?? "null") as Borrador | null;
    return b && b.socioId === socioId && b.periodo === periodo && (b.valor || b.obs) ? b : null;
  } catch {
    return null;
  }
}
function guardarBorrador(b: Borrador) {
  try {
    if (b.valor || b.obs) localStorage.setItem(CLAVE_BORRADOR, JSON.stringify(b));
    else localStorage.removeItem(CLAVE_BORRADOR);
  } catch {
    /* sin almacenamiento: el borrador solo vive mientras la pantalla siga abierta */
  }
}
function borrarBorrador() {
  try {
    localStorage.removeItem(CLAVE_BORRADOR);
  } catch {
    /* sin almacenamiento */
  }
}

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

/** Una tecla del teclado numérico, como la del teléfono. */
function Tecla({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "grid h-[clamp(40px,6.2dvh,54px)] touch-manipulation place-items-center rounded-xl bg-[#f4f3fa] text-[clamp(20px,3dvh,26px)] font-semibold tabular-nums transition-[transform,background-color] duration-100 select-none active:scale-[.96] active:bg-[#e4e0f6]",
        className
      )}
      {...props}
    />
  );
}

const MOTIVOS_CAMBIO = ["Dañado", "Detenido", "Robado", "Recambio programado"];

const ETIQUETAS = ["Fuga visible", "Medidor empañado", "Tapa rota", "Medidor enterrado", "Acceso difícil", "Consumo sospechoso"];

/**
 * La lectura de un socio: en el celular con teclado propio y los botones fijos abajo; en el computador se escribe y
 * Enter registra. Se vuelve a montar con cada socio (por su `key`), así empieza limpio y recupera su borrador.
 */
function FormularioLectura({
  socio,
  periodo,
  enLinea,
  repetir,
  bloqueado,
  yaAprobada,
  pendiente,
  accion,
  onSaltar,
  sinUbicacion,
  onMarcarUbicacion,
  children,
}: {
  socio: Socio;
  periodo: string;
  enLinea: boolean;
  /** La directiva rechazó una lectura anterior de este socio en el mes: hay que volver a leerlo. */
  repetir: { valor: number; motivo: string | null } | null;
  /** Este socio ya tiene una lectura por revisar: el servidor no admite otra mientras tanto. */
  bloqueado: boolean;
  yaAprobada: boolean;
  pendiente: boolean;
  accion: (formData: FormData) => void;
  onSaltar: () => void;
  /** El arranque no tiene ubicación y todavía no se marcó ni se dejó para después. */
  sinUbicacion: boolean;
  onMarcarUbicacion: () => void;
  /** La ficha del socio, arriba de la lectura. */
  children: React.ReactNode;
}) {
  const borrador = useMemo(() => leerBorrador(socio.id, periodo), [socio.id, periodo]);
  const [valor, setValor] = useState(borrador?.valor ?? "");
  const [obs, setObs] = useState(borrador?.obs ?? "");
  const [confirmar, setConfirmar] = useState(false);
  const [cambio, setCambio] = useState(false);
  const [finalViejo, setFinalViejo] = useState("");
  const [numNuevo, setNumNuevo] = useState("");
  const [inicialNuevo, setInicialNuevo] = useState("0");
  const [motivoCambio, setMotivoCambio] = useState<string | null>(null);
  const [hoja, setHoja] = useState<"obs" | "medidor" | null>(null);

  const anterior = socio.anterior;
  const v = valor === "" ? null : Number(valor);
  const fin = finalViejo === "" ? null : Number(finalViejo);
  // Sin lectura anterior no hay consumo que mostrar: sería el medidor completo.
  // Con medidor nuevo (parte en 0): lo que consumió el viejo hasta retirarlo + lo que lleva el nuevo.
  const ini = Number(inicialNuevo || 0);
  const consumo =
    v !== null && anterior ? (cambio ? (fin !== null ? fin - anterior.valor : 0) + (v - ini) : v - anterior.valor) : null;
  // El servidor suma «lo que marcó el viejo − la anterior + lo que lleva el nuevo»: con un nuevo que no parte en 0 se le
  // manda la lectura final menos esa lectura inicial, y lo real queda anotado en la observación.
  const finalParaServidor = fin === null ? null : fin - ini;
  const finalMalo = fin === null || numNuevo.trim() === "" || (!!anterior && (fin < anterior.valor || fin - ini < anterior.valor));
  const textoCambio = cambio ? `Cambio de medidor: N.º ${numNuevo.trim()}${motivoCambio ? ` (${motivoCambio.toLowerCase()})` : ""}, el antiguo cerró en ${fin ?? "—"}, el nuevo parte en ${ini}` : "";
  const obsEnviada = [obs, textoCambio].filter(Boolean).join(" · ").slice(0, 300);
  const menor = !cambio && consumo !== null && consumo < 0;
  const alto = !menor && consumo !== null && socio.promedio != null && socio.promedio > 0 && consumo > socio.promedio * 2;
  const aviso = menor || alto;
  const puede = v !== null && !bloqueado && !(cambio && finalMalo);

  function cambiar(nuevoValor: string, nuevaObs: string) {
    setValor(nuevoValor);
    setObs(nuevaObs);
    setConfirmar(false);
    guardarBorrador({ socioId: socio.id, periodo, valor: nuevoValor, obs: nuevaObs || null });
  }
  const tecla = (n: string) => valor.length < 7 && cambiar((valor + n).replace(/^0+(?=\d)/, ""), obs);
  const etiquetar = (t: string) => {
    const partes = obs ? obs.split(" · ") : [];
    cambiar(valor, (partes.includes(t) ? partes.filter((p) => p !== t) : [...partes, t]).join(" · ").slice(0, 300));
  };

  function alEnviar(e: React.FormEvent<HTMLFormElement>) {
    // Un arranque sin ubicación pide marcarla antes de registrar la lectura.
    if (sinUbicacion) {
      e.preventDefault();
      onMarcarUbicacion();
      return;
    }
    // Una lectura dudosa (menor o muy alta) pide tocar una segunda vez antes de enviarla.
    if (!puede) e.preventDefault();
    else if (aviso && !confirmar) {
      e.preventDefault();
      setConfirmar(true);
    }
  }

  const [clase, mensaje] = bloqueado
    ? ["bad", `Ya tiene una lectura por revisar en ${formatearPeriodo(periodo)}.`]
    : menor
      ? ["bad", `Es menor que la anterior (${miles(anterior?.valor ?? 0)}). Revisa el número.`]
      : alto
        ? ["warn", `${miles(consumo ?? 0)} m³: más del doble de su promedio.`]
        : yaAprobada
          ? ["warn", "Ya tiene su lectura de este mes aprobada."]
          : v === null
            ? ["", anterior ? "Escribe la lectura" : "Primera lectura de este socio"]
            : ["ok", anterior ? "Consumo normal" : "Lectura inicial"];

  const largo = Math.max(4, valor.length);

  return (
    <form action={accion} onSubmit={alEnviar} className="col">
      <input type="hidden" name="socioId" value={socio.id} />
      <input type="hidden" name="periodo" value={periodo} />
      <input type="hidden" name="valor" value={valor} />
      <input type="hidden" name="observacion" value={obsEnviada} />
      {cambio && <input type="hidden" name="medidorCambiado" value="1" />}
      {cambio && <input type="hidden" name="lecturaFinalAnterior" value={String(finalParaServidor ?? "")} />}
      {/* Sin lectura anterior: puede ser el punto de partida del medidor. La directiva la aprueba sin cobrar nada. */}
      {!anterior && !cambio && <input type="hidden" name="comoInicial" value="on" />}

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 [@media(max-height:800px)]:gap-1.5 [@media(max-height:800px)]:p-2">
        {repetir && (
          <p className="rounded-xl bg-[#ffe8ec] px-3 py-2.5 text-sm font-semibold text-[#c2132f]">
            Repetir: se rechazó {miles(repetir.valor)} m³{repetir.motivo ? ` («${repetir.motivo}»)` : ""}.
          </p>
        )}
        {children}

        <section data-tour="ter-medidor" className="rounded-2xl bg-white p-4 [@media(max-height:800px)]:p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-muted-foreground">Lectura, m³</p>
            <div className="flex gap-1.5">
              <Button type="button" variant="outline" size="sm" className={cn("h-7 rounded-full text-xs", obs && "border-[#0b7a46] bg-[#e3f6ec] text-[#0b7a46]")} onClick={() => setHoja("obs")}>
                {obs ? "Observación ✓" : "Observación"}
              </Button>
              {anterior && (
                <Button type="button" variant="outline" size="sm" className={cn("h-7 rounded-full text-xs", cambio && "border-[#0b7a46] bg-[#e3f6ec] text-[#0b7a46]")} onClick={() => setHoja("medidor")}>
                  {cambio ? "Medidor nuevo ✓" : "Cambió medidor"}
                </Button>
              )}
            </div>
          </div>

          <div className="mt-3 flex justify-center min-[900px]:hidden [@media(max-height:800px)]:mt-2" role="status" aria-label={`Lectura ${valor || "sin escribir"}`}>
            <div className="flex gap-1.5 rounded-2xl bg-[#ECE8FD]/70 p-1.5 ring-1 ring-[#e2ddfb]">
              {Array.from({ length: largo }, (_, k) => {
                const c = valor.padStart(largo, " ")[k];
                const ultimo = k === largo - 1 && valor.length > 0;
                return (
                  <span
                    key={k}
                    aria-hidden
                    className={cn(
                      "grid h-[clamp(40px,5.8dvh,48px)] w-10 place-items-center rounded-xl text-2xl font-extrabold tabular-nums transition-colors",
                      c === " " ? "bg-white/70 text-[#cfc9f3]" : ultimo ? "bg-primary text-white" : "bg-white text-foreground"
                    )}
                  >
                    {c === " " ? "0" : c}
                  </span>
                );
              })}
            </div>
          </div>
          <div className="campo">
            <Input
              autoFocus
              className="h-auto rounded-none border-0 bg-transparent p-0 text-[32px] font-bold shadow-none focus-visible:border-0 focus-visible:ring-0 md:text-[32px]"
              inputMode="numeric"
              autoComplete="off"
              aria-label="Lectura en metros cúbicos"
              placeholder="0000"
              value={valor}
              onChange={(e) => cambiar(e.target.value.replace(/\D/g, "").slice(0, 7), obs)}
              onKeyDown={(e) => e.key === "Escape" && cambiar("", obs)}
            />
            <span>m³</span>
          </div>

          <div className="mt-3 grid grid-cols-3 border-t border-border pt-3 text-center text-xs [@media(max-height:800px)]:mt-2 [@media(max-height:800px)]:pt-2">
            <div>
              <p className="text-muted-foreground">{cambio ? "Inicial nuevo" : "Anterior"}</p>
              <p className="text-base font-bold">{cambio ? ini : anterior ? miles(anterior.valor) : "—"}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Consumo</p>
              <p className={cn("flex items-center justify-center gap-1 text-base font-bold", clase === "ok" && "text-[#0b7a46]", clase === "warn" && "text-[#a86a00]", clase === "bad" && "text-[#b3122e]")}>
                {consumo === null || consumo < 0 ? "—" : `${miles(consumo)} m³`}
                {clase === "ok" && consumo !== null && <Check className="size-4" strokeWidth={3} aria-hidden />}
                {(clase === "warn" || clase === "bad") && <AlertTriangle className="size-4" aria-hidden />}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Promedio</p>
              <p className="text-base font-bold">{socio.promedio != null ? `${miles(socio.promedio)} m³` : "—"}</p>
            </div>
          </div>
          {(clase === "warn" || clase === "bad") && (
            <p role="status" className={cn("mt-2 text-center text-xs font-medium", clase === "bad" ? "text-[#b3122e]" : "text-[#8a5a00]")}>
              {mensaje}
            </p>
          )}
        </section>
      </div>

      <div className="rounded-t-[28px] bg-white px-3 pt-2.5 pb-2 shadow-[0_-14px_34px_-26px_rgb(29_15_134/.55)] min-[900px]:rounded-none min-[900px]:shadow-none">
        <div className="grid grid-cols-3 gap-1.5 min-[900px]:hidden [@media(max-height:800px)]:gap-1">
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
            <Tecla key={n} onClick={() => tecla(n)}>
              {n}
            </Tecla>
          ))}
          <Tecla onClick={() => cambiar("", obs)} aria-label="Borrar todo" className="bg-transparent text-base font-semibold text-muted-foreground active:bg-[#f4f3fa]">
            Borrar
          </Tecla>
          <Tecla onClick={() => tecla("0")}>0</Tecla>
          <Tecla onClick={() => cambiar(valor.slice(0, -1), obs)} aria-label="Borrar último dígito" className="bg-transparent text-muted-foreground active:bg-[#f4f3fa]">
            <Delete className="size-6" strokeWidth={1.8} />
          </Tecla>
        </div>
        <div className="mt-2 flex gap-2 min-[900px]:mt-0" data-tour="ter-botones">
          <Button type="button" variant="ghost" className="h-[clamp(42px,6dvh,48px)] rounded-xl px-4 text-[15px] text-muted-foreground" onClick={onSaltar}>
            <SkipForward />
            Saltar
          </Button>
          <Button
            type="submit"
            className={cn("h-[clamp(42px,6dvh,48px)] flex-1 rounded-xl text-[15px] font-bold shadow-[0_10px_24px_-14px_rgb(54_7_243/.9)] disabled:shadow-none", confirmar && "bg-[#b45309] shadow-none hover:bg-[#b45309]/90")}
            disabled={!puede || pendiente}
          >
            {sinUbicacion && puede ? (
              <>
                <MapPin />
                Marcar ubicación y registrar
              </>
            ) : confirmar ? "Guardar igual" : v === null ? "Registrar" : `${enLinea ? "Registrar" : "Guardar"} ${miles(v)}`}
          </Button>
        </div>
      </div>

      <Sheet open={hoja !== null} onOpenChange={(v) => !v && setHoja(null)}>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl" onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && e.preventDefault()}>
          {hoja === "obs" ? (
            <>
              <SheetHeader>
                <SheetTitle>Observación del medidor</SheetTitle>
                <SheetDescription>El comité la verá junto a la lectura.</SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-4">
                <div className="flex flex-wrap gap-2">
                  {ETIQUETAS.map((t) => (
                    <Button key={t} type="button" size="sm" variant={obs.split(" · ").includes(t) ? "default" : "outline"} aria-pressed={obs.split(" · ").includes(t)} className="h-10 rounded-lg" onClick={() => etiquetar(t)}>
                      {t}
                    </Button>
                  ))}
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="obs-detalle">Detalle</Label>
                  <Textarea id="obs-detalle" rows={3} maxLength={300} value={obs} onChange={(e) => cambiar(valor, e.target.value)} />
                </div>
              </div>
              <SheetFooter className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="h-11" onClick={() => { cambiar(valor, ""); setHoja(null); }}>
                  Quitar
                </Button>
                <Button type="button" className="h-11" onClick={() => setHoja(null)}>
                  Guardar observación
                </Button>
              </SheetFooter>
            </>
          ) : (
            <>
              <SheetHeader>
                <SheetTitle>Cambio de medidor</SheetTitle>
                <SheetDescription>Registra el cierre del medidor antiguo y los datos del nuevo.</SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="medidor-viejo">Medidor antiguo</Label>
                    <Input id="medidor-viejo" readOnly value={socio.medidor ? `N.º ${socio.medidor}` : "Sin número"} className="h-11" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="medidor-final">Lectura final</Label>
                    <Input id="medidor-final" inputMode="numeric" autoFocus value={finalViejo} placeholder={`Ej.: ${miles((anterior?.valor ?? 0) + 12)}`} className="h-11" onChange={(e) => { setCambio(true); setConfirmar(false); setFinalViejo(e.target.value.replace(/\D/g, "").slice(0, 7)); }} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="medidor-nuevo">N.º medidor nuevo</Label>
                    <Input id="medidor-nuevo" inputMode="numeric" placeholder="Ej.: 30987" value={numNuevo} className="h-11" onChange={(e) => { setConfirmar(false); setNumNuevo(e.target.value.slice(0, 20)); }} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="medidor-inicial">Lectura inicial</Label>
                    <Input id="medidor-inicial" inputMode="numeric" value={inicialNuevo} className="h-11" onChange={(e) => { setConfirmar(false); setInicialNuevo(e.target.value.replace(/\D/g, "").slice(0, 7)); }} />
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Motivo</Label>
                  <div className="flex flex-wrap gap-2">
                    {MOTIVOS_CAMBIO.map((m) => (
                      <Button key={m} type="button" size="sm" variant={motivoCambio === m ? "default" : "outline"} aria-pressed={motivoCambio === m} className="h-10 rounded-lg" onClick={() => setMotivoCambio(motivoCambio === m ? null : m)}>
                        {m}
                      </Button>
                    ))}
                  </div>
                </div>
                <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">El consumo del mes suma lo que marcó el medidor antiguo hasta el cambio y lo que lleva el nuevo.</p>
              </div>
              <SheetFooter className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="h-11" onClick={() => { setCambio(false); setFinalViejo(""); setNumNuevo(""); setInicialNuevo("0"); setMotivoCambio(null); setHoja(null); }}>
                  Quitar
                </Button>
                <Button type="button" className="h-11" disabled={finalMalo} onClick={() => { setCambio(true); setHoja(null); }}>
                  Guardar cambio
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </form>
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
}: {
  socios: Socio[];
  /** Las rutas que puede usar quien mira: las aprobadas y las propias por aprobar (el administrador ve todas). */
  rutas?: RutaVista[];
  esAdmin?: boolean;
  /** Las órdenes de corte, reposición y reparación que esperan la foto: van como paradas de la ruta. */
  ordenes?: OrdenFila[];
  /** Las labores del comité en las rutas: cada socio pendiente es una labor más del recorrido. */
  labores?: LaborFila[];
  /** Los arranques que no se pudieron leer en estos meses, con el motivo. */
  omitidas?: { socioId: string; periodo: string; motivo: string }[];
  recientes: LecturaReciente[];
  /** Las lecturas de los últimos meses de todo el comité: de ahí sale cuánto lleva leído de la ruta. */
  leidas?: LecturaDelMes[];
  /** La directiva puede ir a cargar el padrón; el operador solo avisarle. */
  puedeCargarSocios?: boolean;
}) {
  const router = useRouter();
  const enviandoCola = useRef(false);
  const [enviando, setEnviando] = useState(false);
  const [pestana, setPestana] = useState<"parada" | "ruta" | "mias">("parada");
  const [ordenElegida, setOrdenElegida] = useState<string | null>(null);
  const [ordenesHechas, setOrdenesHechas] = useState<string[]>([]);
  const [ordenesSaltadas, setOrdenesSaltadas] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(ordenes.filter((o) => o.nota?.startsWith("No se pudo: ")).map((o) => [o.id, o.nota!.slice(12)])),
    ...Object.fromEntries(labores.flatMap((l) => l.socios.filter((x) => !x.hecha && x.nota).map((x) => [`labor:${l.id}:${x.paradaId}`, x.nota!]))),
  }));
  const [periodo, setPeriodo] = useState(periodoActual);
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const [saltados, setSaltados] = useState<string[]>(() => omitidas.filter((o) => o.periodo === periodoActual()).map((o) => o.socioId));
  const [saltando, setSaltando] = useState(false);
  const [hojaUbic, setHojaUbic] = useState(false);
  const [ubicEstado, setUbicEstado] = useState<Record<string, string>>({});
  const [motivoSalto, setMotivoSalto] = useState<string | null>(null);
  const [detalleSalto, setDetalleSalto] = useState("");
  const [errorSalto, setErrorSalto] = useState<string | null>(null);
  const [guardandoSalto, iniciarSalto] = useTransition();
  const [motivosLocales, setMotivosLocales] = useState<Record<string, string>>({});
  const [formKey, setFormKey] = useState(0);
  // Lo que se cargó en esta sesión: cuenta de inmediato en la ruta, sin esperar a recargar.
  const [marcados, setMarcados] = useState<string[]>([]);
  const [ultimo, setUltimo] = useState<{ nombre: string; enCola: boolean } | null>(null);
  const [rechazadas, setRechazadas] = useState<Rechazada[]>([]);
  const [busquedaLecturas, setBusquedaLecturas] = useState("");
  const [verRutas, setVerRutas] = useState(false);
  const [filtro, setFiltro] = useState<"LOCAL" | "PENDIENTE" | "APROBADA" | "RECHAZADA" | null>(null);
  const { toggleSidebar } = useSidebar();

  // Las ubicaciones marcadas sin señal se envían solas al abrir la pantalla y cuando vuelve la conexión.
  useEffect(() => {
    const enviar = () => void enviarUbicacionesPendientes();
    enviar();
    window.addEventListener("online", enviar);
    return () => window.removeEventListener("online", enviar);
  }, []);

  // La ruta que eligió este teléfono: sus socios, en el orden del recorrido. Sin ruta, todos por orden alfabético.
  const elegidaGuardada = useRutaElegida();
  const rutaActiva = rutas.find((r) => r.id === elegidaGuardada) ?? null;
  const socios = useMemo(() => {
    if (!rutaActiva) return todosLosSocios;
    const porId = new Map(todosLosSocios.map((s) => [s.id, s]));
    return rutaActiva.socioIds.flatMap((id) => porId.get(id) ?? []);
  }, [rutaActiva, todosLosSocios]);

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
  const leidosN = socios.filter((s) => estadoPorClave.has(clave(s.id, periodo))).length;
  const pendientes = socios.filter((s) => !estadoPorClave.has(clave(s.id, periodo)));

  // Las lecturas que la directiva rechazó este mes y todavía no se repiten: van primero en la ruta.
  const porRepetirMap = useMemo(() => {
    const m = new Map<string, { valor: number; motivo: string | null }>();
    for (const l of recientes) {
      if (l.estado === "RECHAZADA" && l.periodo === periodo && !estadoPorClave.has(clave(l.socioId, periodo)) && !m.has(l.socioId)) m.set(l.socioId, { valor: l.valor, motivo: l.motivoRechazo });
    }
    return m;
  }, [recientes, periodo, estadoPorClave]);
  const porRepetir = pendientes.filter((s) => porRepetirMap.has(s.id));
  const ruta = [...pendientes.filter((s) => !saltados.includes(s.id) && porRepetirMap.has(s.id)), ...pendientes.filter((s) => !saltados.includes(s.id) && !porRepetirMap.has(s.id))];

  const elegido = elegidoId ? (socios.find((s) => s.id === elegidoId) ?? null) : null;
  const actual = elegido ?? ruta[0] ?? pendientes[0] ?? null;
  const pct = socios.length ? Math.round((leidosN / socios.length) * 100) : 0;
  const yaLeido = actual ? (estadoPorClave.get(clave(actual.id, periodo)) ?? null) : null;

  // Las órdenes son paradas de la ruta: cada una va justo después de su socio, y las de socios fuera de la ruta, al final.
  const ordenesRuta = useMemo<Tarea[]>(() => {
    const deOrdenes: Tarea[] = ordenes
      .filter((o) => o.tipo === "CORTE" || o.tipo === "REPOSICION" || o.tipo === "REPARACION")
      .map((o) => ({ id: o.id, tipo: o.tipo as "CORTE" | "REPOSICION" | "REPARACION", socioId: o.socioId, socioNombre: o.socioNombre, socioRut: o.socioRut, socioDireccion: o.socioDireccion, detalle: o.detalle, texto: TIPOS_ORDEN[o.tipo].texto }));
    const deLabores: Tarea[] = labores.flatMap((l) =>
      l.socios
        .filter((x) => !x.hecha)
        .map((x) => ({
          id: `labor:${l.id}:${x.paradaId}`,
          tipo: "LABOR" as const,
          socioId: x.socioId,
          socioNombre: x.nombre,
          socioRut: null,
          socioDireccion: l.lugar,
          detalle: l.titulo,
          texto: textoTipoLabor(l.tipo),
          labor: { laborId: l.id, paradaId: x.paradaId, titulo: l.titulo, lugar: l.lugar, cuando: `${l.fecha.split("-").reverse().join("-")}${l.hora ? ` · ${l.hora}` : ""}` },
        }))
    );
    return [...deOrdenes, ...deLabores].filter((t) => !ordenesHechas.includes(t.id));
  }, [ordenes, labores, ordenesHechas]);
  // La parada que toca es la primera que falta en el orden del recorrido, sea lectura u orden (como en la maqueta).
  const primerPaso = [
    ...socios.flatMap((x) => [{ id: x.id, o: null as Tarea | null, falta: !estadoPorClave.has(clave(x.id, periodo)) && !saltados.includes(x.id) }, ...ordenesRuta.filter((o) => o.socioId === x.id).map((o) => ({ id: x.id, o, falta: !ordenesSaltadas[o.id] }))]),
    ...ordenesRuta.filter((o) => !socios.some((x) => x.id === o.socioId)).map((o) => ({ id: o.socioId, o, falta: !ordenesSaltadas[o.id] })),
  ].find((x) => x.falta);
  const ordenActual = ordenElegida
    ? (ordenesRuta.find((o) => o.id === ordenElegida) ?? null)
    : elegido || porRepetir.length > 0
      ? null
      : (primerPaso?.o ?? (!actual ? (ordenesRuta.find((o) => !ordenesSaltadas[o.id]) ?? ordenesRuta[0] ?? null) : null));
  const nOrdenesListas = ordenesHechas.length;

  function limpiar() {
    setElegidoId(null);
    setFormKey((k) => k + 1);
    borrarBorrador();
  }

  function saltar() {
    if (!actual) return;
    setSaltados((s) => (pendientes.every((p) => s.includes(p.id) || p.id === actual.id) ? [] : [...s, actual.id]));
    limpiar();
    setUltimo(null);
  }

  function irA(id: string) {
    setElegidoId(id);
    setFormKey((k) => k + 1);
    setPestana("parada");
  }

  function guardarSinConexion(formData: FormData): EstadoForm {
    const socioId = String(formData.get("socioId") ?? "");
    const guardada = encolarLectura({
      socioId,
      socioNombre: socios.find((s) => s.id === socioId)?.nombre ?? "Socio",
      periodo: String(formData.get("periodo") ?? ""),
      valor: String(formData.get("valor") ?? ""),
      observacion: String(formData.get("observacion") ?? ""),
      medidorCambiado: String(formData.get("medidorCambiado") ?? ""),
      lecturaFinalAnterior: String(formData.get("lecturaFinalAnterior") ?? ""),
      comoInicial: String(formData.get("comoInicial") ?? ""),
    });
    return guardada
      ? { ok: true, enCola: true }
      : {
          ok: false,
          error: "No hay señal y este teléfono no dejó guardar la lectura. Anótala y envíala cuando tengas conexión.",
        };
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

  const [estado, accion, pendiente] = useActionState<EstadoForm | null, FormData>(async (_prev, formData) => {
    const r = await enviar(formData);
    if (r.ok) {
      const socioId = String(formData.get("socioId") ?? "");
      setMarcados((m) => [...m, clave(socioId, String(formData.get("periodo") ?? ""))]);
      setUltimo({ nombre: socios.find((s) => s.id === socioId)?.nombre ?? "Socio", enCola: !!r.enCola });
      limpiar();
      // Con señal, la lista «Mis lecturas» se pone al día en segundo plano (sin esperar al guardar).
      if (!r.enCola) router.refresh();
      // Una vibración corta confirma el guardado sin mirar la pantalla.
      navigator.vibrate?.(40);
    } else {
      setUltimo(null);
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

  // Las lecturas que se ven en «Mis lecturas»: las que esperan señal y las del servidor.
  type ItemLectura = { id: string; socioId: string; socio: string; periodo: string; valor: number; consumo: number | null; estado: "LOCAL" | "PENDIENTE" | "APROBADA" | "RECHAZADA"; motivo: string | null };
  const items: ItemLectura[] = useMemo(() => {
    const anteriorDe = new Map(socios.map((s) => [s.id, s.anterior?.valor ?? null]));
    const locales: ItemLectura[] = [...cola].reverse().map((c) => {
      const ant = anteriorDe.get(c.socioId) ?? null;
      const valor = Number(c.valor);
      return { id: c.idLocal, socioId: c.socioId, socio: c.socioNombre, periodo: c.periodo, valor, consumo: ant === null ? null : valor - ant, estado: "LOCAL", motivo: null };
    });
    const delServidor: ItemLectura[] = recientes.map((l) => ({ id: l.id, socioId: l.socioId, socio: l.socio, periodo: l.periodo, valor: l.valor, consumo: l.consumo, estado: l.estado, motivo: l.motivoRechazo }));
    return [...locales, ...delServidor];
  }, [cola, recientes, socios]);

  const buscandoLecturas = busquedaLecturas.trim() !== "";
  const q = sinTildes(busquedaLecturas.trim());
  const mostradas = items.filter((l) => (!filtro || l.estado === filtro) && (q ? sinTildes(`${l.socio} ${formatearPeriodo(l.periodo)} ${l.valor}`).includes(q) : l.periodo === periodo));
  const delMes = items.filter((l) => l.periodo === periodo);
  const cuantas = (e: ItemLectura["estado"]) => delMes.filter((l) => l.estado === e).length;
  const nBadge = porRepetir.length + cola.length;

  // Sin padrón no hay a quién tomarle la lectura: se dice claro, en vez de un
  // buscador que parece roto ("Ningún socio coincide").
  if (socios.length === 0) {
    return <SinSocios puedeCargar={puedeCargarSocios} />;
  }

  const ESTADOS = [
    ["LOCAL", "Sin enviar", "p", "#9a5b00", "Sin enviar"],
    ["PENDIENTE", "Por aprobar", "q", "#1f4fd1", "Por aprobar"],
    ["APROBADA", "Aprobadas", "a", "#0b7a46", "Aprobada"],
    ["RECHAZADA", "Rechazadas", "r", "#c2132f", "Rechazada"],
  ] as const;
  const orden = { RECHAZADA: 0, LOCAL: 1, PENDIENTE: 2, APROBADA: 3 };
  const ordenadas = [...mostradas].sort((a, b) => orden[a.estado] - orden[b.estado]);
  const posicion = actual ? socios.findIndex((s) => s.id === actual.id) + 1 : 0;
  const despues = ruta.find((s) => s.id !== actual?.id) ?? null;
  const nombreRuta = rutaActiva ? rutaActiva.nombre : "Todos los socios";
  const titulo = pestana === "parada" ? "Labor actual" : pestana === "ruta" ? "Ruta de hoy" : "Mis lecturas";
  const subtitulo =
    pestana === "parada" && ordenActual ? `${ordenActual.texto} · ${ordenActual.socioNombre}` : pestana === "parada" && actual ? `Labor ${posicion} de ${socios.length}` : pestana === "ruta" ? `${nombreRuta} · ${socios.length + ordenesRuta.length + nOrdenesListas} labores` : formatearPeriodo(periodo);
  const red = (
    <span data-tour="ter-estado" className={cn("net", enLinea ? "on" : "off")}>
      {enLinea ? "En línea" : "Sin señal"}
    </span>
  );

  const ficha = actual && (
    <section className="rounded-2xl bg-white p-4 [@media(max-height:800px)]:p-3">
      <span className="mb-2 block w-fit rounded-full bg-[#efebff] px-2.5 py-1 text-xs font-semibold text-[#3607f3]">
        Lectura · Labor {posicion} de {socios.length}
      </span>
      <div className="flex items-center gap-3">
        <AvatarSocio id={actual.id} nombre={actual.nombre} className="size-11 text-sm" />
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">
            {actual.numeroCliente ? `N.º ${actual.numeroCliente}` : "Sin número"}
            {actual.medidor ? ` · Medidor ${actual.medidor}` : ""}
            {actual.rut ? ` · ${formatearRut(actual.rut)}` : ""}
            {actual.tipo === "USUARIO" ? " · Usuario" : ""}
          </p>
          <p className="truncate text-[17px] leading-tight font-bold">{actual.nombre}</p>
        </div>
      </div>
      <div className="loc">
        <UbicacionSocioCampo key={actual.id} socioId={actual.id} nombre={actual.nombre} numero={actual.numeroCliente} ubicacion={actual.ubicacion ?? null} abierta={hojaUbic} onAbierta={setHojaUbic} onEstado={(e) => setUbicEstado((m) => ({ ...m, [actual.id]: e }))} />
      </div>
      {despues && (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground [@media(max-height:800px)]:hidden">
          <Navigation className="size-3.5" aria-hidden /> Después: <b className="text-foreground">{despues.nombre}</b>
        </p>
      )}
    </section>
  );

  return (
    <div className="terreno">
      <header className="bg-white min-[900px]:hidden">
        <div className="flex items-center gap-3 px-4 pt-[calc(8px+env(safe-area-inset-top))] pb-3">
          <Button type="button" variant="ghost" size="icon" className="size-11 rounded-xl bg-[#f4f3fa] text-foreground hover:bg-[#e9e7f5]" aria-label="Menú" onClick={toggleSidebar}>
            <Menu />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="text-lg leading-tight font-extrabold tracking-tight">{titulo}</p>
            <p className="truncate text-xs text-muted-foreground">{subtitulo}</p>
          </div>
          {red}
        </div>
        <div className="h-1 bg-muted" role="progressbar" aria-label="Avance de tu ruta" aria-valuenow={leidosN} aria-valuemin={0} aria-valuemax={socios.length}>
          <div className="h-full rounded-r-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
      </header>

      <div className="zona">
        <aside className="lado">
          <h1>Modo terreno</h1>
          <p>
            Carga aunque no haya señal · <span className="capitalize">{nombreMes(periodo)}</span>
          </p>
          <Card size="sm" className="card" style={{ background: "var(--bg)" }}>
            <b style={{ fontSize: 18 }}>{leidosN}</b> de {socios.length} lecturas
            <div className="bar">
              <i style={{ width: `${pct}%`, background: "var(--brand)" }} />
            </div>
          </Card>
          {red}
          <Button type="button" variant="outline" className={cn("h-11 justify-start", pestana !== "mias" && "border-primary bg-[#f1edff] text-primary")} onClick={() => setPestana("ruta")}>
            Ruta
          </Button>
          <Button type="button" variant="outline" className={cn("h-11 justify-start", pestana === "mias" && "border-primary bg-[#f1edff] text-primary")} onClick={() => setPestana("mias")}>
            Mis lecturas{nBadge > 0 ? ` · ${nBadge}` : ""}
          </Button>
        </aside>

        {/* ─── Parada ─── */}
        <section aria-label="Labor actual" className={cn("col parada", pestana !== "parada" && "oculta")}>
          {ultimo && (
            <p role="status" className="ban ok" style={{ margin: "8px 12px 0" }}>
              <Check className="size-4 shrink-0" aria-hidden />
              <span className="truncate">{ultimo.enCola ? `${ultimo.nombre}: guardada en el teléfono` : `${ultimo.nombre}: guardada`}</span>
            </p>
          )}
          {estado && !estado.ok && (
            <p role="alert" className="ban bad" style={{ margin: "8px 12px 0" }}>
              {estado.error}
            </p>
          )}
          {ordenActual ? (
            <ParadaOrden
              key={ordenActual.id}
              orden={ordenActual}
              posicion={socios.length + nOrdenesListas + ordenesRuta.indexOf(ordenActual) + 1}
              total={socios.length + ordenesRuta.length + nOrdenesListas}
              onHecha={() => {
                setOrdenesHechas((h) => [...h, ordenActual.id]);
                setOrdenElegida(null);
              }}
              onNoSePudo={(motivo) => {
                setOrdenesSaltadas((m) => ({ ...m, [ordenActual.id]: motivo }));
                setOrdenElegida(null);
              }}
            />
          ) : !actual ? (
            <div className="body">
              <Card size="sm" className="card text-center" style={{ padding: 32 }}>
                <b>Ruta completa</b>
                <p>{cola.length > 0 ? "Quedan lecturas por enviar." : `Todos tienen lectura en ${formatearPeriodo(periodo)}.`}</p>
              </Card>
            </div>
          ) : enNavegador ? (
            <FormularioLectura
              key={`${actual.id}-${periodo}-${formKey}`}
              socio={actual}
              periodo={periodo}
              enLinea={enLinea}
              repetir={porRepetirMap.get(actual.id) ?? null}
              bloqueado={yaLeido === "PENDIENTE" || !periodoValido}
              yaAprobada={yaLeido === "APROBADA"}
              pendiente={pendiente}
              accion={accion}
              sinUbicacion={!actual.ubicacion && !ubicEstado[actual.id]}
              onMarcarUbicacion={() => setHojaUbic(true)}
              onSaltar={() => {
                setMotivoSalto(null);
                setDetalleSalto("");
                setErrorSalto(null);
                setSaltando(true);
              }}
            >
              {ficha}
            </FormularioLectura>
          ) : (
            <div className="body">{ficha}</div>
          )}
        </section>

        {/* ─── Ruta ─── (en el computador se ve al centro mientras no se pidan «Mis lecturas») */}
        <section aria-label="Ruta" data-tour="ter-ruta" className={cn("col medio ruta", pestana !== "ruta" && "oculta", pestana === "parada" && "defecto")}>
          <div className="body">
            <div className="filtros">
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
                    if (e.target.value) setPeriodo(e.target.value);
                    limpiar();
                    setSaltados([]);
                    setUltimo(null);
                  }}
                  // Tocar el campo invisible no siempre abre el calendario: se abre a mano.
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker();
                    } catch {
                      /* el navegador lo abre por su cuenta */
                    }
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </label>
            </div>
            <CroquisRuta
              nombre={nombreRuta}
              color="#3607f3"
              seguirme={pestana === "ruta"}
              puntos={socios.flatMap((s, i) =>
                s.ubicacion ? [{ n: i + 1, lat: s.ubicacion.lat, lng: s.ubicacion.lng, estado: estadoPorClave.has(clave(s.id, periodo)) ? ("hecho" as const) : s.id === actual?.id ? ("actual" as const) : ("pendiente" as const) }] : []
              )}
              faltan={socios.filter((s) => !s.ubicacion).length}
            />
            <div className="rsum">
              <div>
                <b>{leidosN + nOrdenesListas}</b>Listas
              </div>
              <div>
                <b>{pendientes.filter((s) => saltados.includes(s.id)).length + Object.keys(ordenesSaltadas).filter((id) => ordenesRuta.some((o) => o.id === id)).length}</b>Saltadas
              </div>
              <div>
                <b>{pendientes.filter((s) => !saltados.includes(s.id)).length + ordenesRuta.filter((o) => !ordenesSaltadas[o.id]).length}</b>Faltan
              </div>
            </div>
            <div className="lst">
              {[
                ...socios.flatMap((s, i) => [{ s, i, o: null as Tarea | null }, ...ordenesRuta.filter((o) => o.socioId === s.id).map((o) => ({ s, i, o }))]),
                ...ordenesRuta.filter((o) => !socios.some((s) => s.id === o.socioId)).map((o) => ({ s: null, i: -1, o })),
              ].map(({ s, i, o }) => {
                if (o) {
                  const P = PARADA[o.tipo];
                  const salto = ordenesSaltadas[o.id];
                  const ahora = ordenActual?.id === o.id;
                  return (
                    <Button key={o.id} type="button" variant="ghost" className={cn("stop h-auto", ahora ? "cu" : salto ? "sk" : "")} style={{ ["--c" as string]: P.color }} onClick={() => { setOrdenElegida(o.id); setPestana("parada"); }}>
                      <span className="nb">{salto ? "–" : "•"}</span>
                      <span className="n">
                        <b>{o.socioNombre}</b>
                        <span>
                          <i className="tbadge" style={{ color: P.color, background: P.fondo, fontStyle: "normal", borderRadius: 6, padding: "1px 6px", marginRight: 6 }}>{o.texto}</i>
                          {salto ?? o.socioDireccion ?? "Sin dirección"}
                        </span>
                      </span>
                      {ahora && <em>Ahora</em>}
                    </Button>
                  );
                }
                if (!s) return null;
                const hecho = estadoPorClave.has(clave(s.id, periodo));
                const t = hecho ? "ok" : s.id === actual?.id && !ordenActual ? "cu" : saltados.includes(s.id) ? "sk" : "";
                return (
                  <Button key={s.id} type="button" variant="ghost" className={cn("stop h-auto", t)} disabled={hecho} onClick={() => { setOrdenElegida(null); irA(s.id); }}>
                    <span className="nb">{hecho ? <Check className="size-4" aria-label="Listo" /> : t === "sk" ? "–" : i + 1}</span>
                    <span className="n">
                      <b>{s.nombre}</b>
                      <span>
                        <i style={{ color: "#3607f3", background: "#efebff", fontStyle: "normal", borderRadius: 6, padding: "1px 6px", marginRight: 6 }}>Lectura</i>
                        {saltados.includes(s.id) && (motivosLocales[s.id] ?? omitidas.find((o) => o.socioId === s.id && o.periodo === periodo)?.motivo) ? `No se pudo: ${motivosLocales[s.id] ?? omitidas.find((o) => o.socioId === s.id && o.periodo === periodo)?.motivo}` : porRepetirMap.has(s.id) ? "Por repetir" : s.anterior ? `Anterior ${miles(s.anterior.valor)} m³` : "Primera lectura"}
                      </span>
                    </span>
                    {t === "cu" && <em>Ahora</em>}
                  </Button>
                );
              })}
            </div>
            <InstalarApp compacto titulo="Lleva la app a terreno" descripcion="Carga lecturas en terreno, aunque no haya señal." />
          </div>
        </section>

        {/* ─── Mis lecturas ─── */}
        <section aria-label="Mis lecturas" className={cn("col medio", pestana !== "mias" && "oculta")}>
          <div className="body">
            {cola.length > 0 || enviando ? (
              <div className="ban">
                <CloudOff className="size-5 shrink-0" aria-hidden />
                <span role="status">{enviando ? "Enviando lecturas…" : `${cola.length} ${cola.length === 1 ? "lectura espera señal" : "lecturas esperan señal"}.`}</span>
                {enLinea && !enviando && (
                  <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => void enviarCola()}>
                    Enviar ahora
                  </Button>
                )}
              </div>
            ) : (
              enLinea && (
                <div className="ban ok">
                  <Check className="size-5 shrink-0" aria-hidden />
                  <span>Todo enviado al comité.</span>
                </div>
              )
            )}
            {rechazadas.length > 0 && (
              <div className="ban bad">
                <span>
                  {rechazadas.map((r) => (
                    <span key={r.lectura.idLocal} className="block">
                      {r.lectura.socioNombre}: {r.error}
                    </span>
                  ))}
                </span>
                <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={() => setRechazadas([])}>
                  Entendido
                </Button>
              </div>
            )}
            <Card size="sm" className="card prog">
              <div className="r">
                <span>Lecturas de {nombreMes(periodo)}</span>
                <span>
                  <b>{delMes.length}</b> de {socios.length}
                </span>
              </div>
              <div className="bar">
                {ESTADOS.map(([k, , , color]) => (
                  <i key={k} style={{ width: `${(cuantas(k) / socios.length) * 100}%`, background: color }} />
                ))}
              </div>
            </Card>
            <div className="sum">
              {ESTADOS.map(([k, nombre, , color]) => (
                <Button key={k} type="button" variant="outline" aria-pressed={filtro === k} className={cn("h-auto", filtro === k && "sel")} style={{ "--c": color } as React.CSSProperties} onClick={() => setFiltro(filtro === k ? null : k)}>
                  <b>{cuantas(k)}</b>
                  {nombre}
                </Button>
              ))}
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input aria-label="Buscar socio" placeholder="Buscar socio" value={busquedaLecturas} onChange={(e) => setBusquedaLecturas(e.target.value)} className="h-11 pl-9" />
            </div>
            {porRepetir.length > 0 && !filtro && !buscandoLecturas && (
              <>
                <p className="hdr2">Por corregir</p>
                {porRepetir.map((p) => (
                  <Card key={p.id} size="sm" className="card rej">
                    <div className="li">
                      <AvatarSocio id={p.id} nombre={p.nombre} className="size-9" />
                      <span className="n">
                        <b>{p.nombre}</b>
                        <span className="st r">Rechazada</span>
                      </span>
                      <span className="v">
                        <b>{miles(porRepetirMap.get(p.id)!.valor)}</b>
                      </span>
                    </div>
                    <p className="why">{porRepetirMap.get(p.id)?.motivo ?? "La directiva rechazó la lectura"}</p>
                    <Button type="button" className="h-11 w-full" onClick={() => irA(p.id)}>
                      Volver a leer
                    </Button>
                  </Card>
                ))}
              </>
            )}
            {ordenadas.length > 0 ? (
              <div className="lst">
                {ordenadas.map((l) => {
                  const [, , tono, , nombre] = ESTADOS.find((e) => e[0] === l.estado)!;
                  return (
                    <div key={l.id} className="li">
                      <AvatarSocio id={l.socioId} nombre={l.socio} className="size-9" />
                      <span className="n">
                        <b>{l.socio}</b>
                        <span className={`st ${tono}`}>
                          {nombre}
                          {buscandoLecturas ? ` · ${formatearPeriodo(l.periodo)}` : ""}
                        </span>
                        {l.estado === "RECHAZADA" && l.motivo && <span>{l.motivo}</span>}
                      </span>
                      <span className="v">
                        <b>{miles(l.valor)}</b>
                        <span>{l.consumo === null ? "inicial" : `${l.consumo > 0 ? "+" : ""}${miles(l.consumo)} m³`}</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <Card size="sm" className="card text-center text-muted-foreground" style={{ padding: 24 }}>
                {buscandoLecturas ? "Sin resultados" : filtro === "LOCAL" ? "Todo enviado" : "Sin lecturas"}
              </Card>
            )}
          </div>
        </section>
      </div>

      <nav aria-label="Secciones" data-tour="ter-nav" className="grid grid-cols-3 border-t bg-white pt-2 pb-[calc(12px+env(safe-area-inset-bottom))] text-xs font-semibold min-[900px]:hidden [@media(max-height:800px)]:pt-1.5 [@media(max-height:800px)]:pb-2">
        {(
          [
            ["parada", "Labor", Droplets, 0],
            ["ruta", "Ruta", IconoMapa, 0],
            ["mias", "Mis lecturas", ClipboardList, nBadge],
          ] as const
        ).map(([id, texto, Icono, n]) => (
          <button key={id} type="button" className={cn("relative flex flex-col items-center gap-1 py-1", pestana === id ? "text-primary" : "text-muted-foreground")} aria-current={pestana === id ? "page" : undefined} onClick={() => setPestana(id)}>
            <Icono className="size-5" aria-hidden />
            {texto}
            {n > 0 && <span className="absolute top-0 left-[calc(50%+6px)] grid h-[18px] min-w-[18px] place-items-center rounded-full bg-destructive px-1 text-[11px] font-bold text-white">{n}</span>}
          </button>
        ))}
      </nav>

      <Sheet open={saltando} onOpenChange={setSaltando}>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>¿Por qué no pudiste leer?</SheetTitle>
            <SheetDescription>El comité verá el motivo junto al socio y la lectura queda para reintentar.</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-4 px-4">
            <div className="flex flex-wrap gap-2">
              {["Nadie en la casa", "Medidor inaccesible", "Medidor enterrado", "No dejaron entrar", "Otro motivo"].map((m) => (
                <Button key={m} type="button" size="sm" variant={motivoSalto === m ? "default" : "outline"} aria-pressed={motivoSalto === m} className="h-10 rounded-lg" onClick={() => setMotivoSalto(m)}>
                  {m}
                </Button>
              ))}
            </div>
            {motivoSalto === "Otro motivo" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="salto-detalle">Cuéntale al comité qué pasó</Label>
                <Textarea id="salto-detalle" rows={2} maxLength={250} value={detalleSalto} onChange={(e) => setDetalleSalto(e.target.value)} />
              </div>
            )}
            {errorSalto && (
              <p role="alert" className="text-sm text-destructive">
                {errorSalto}
              </p>
            )}
          </div>
          <SheetFooter className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={() => setSaltando(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              className="h-11"
              disabled={!motivoSalto || guardandoSalto}
              onClick={() => {
                if (!actual || !motivoSalto) return;
                const texto = motivoSalto === "Otro motivo" ? detalleSalto.trim() : motivoSalto;
                if (!texto) return setErrorSalto("Cuéntale al comité qué pasó.");
                const id = actual.id;
                iniciarSalto(async () => {
                  // Sin señal el motivo no puede guardarse: la lectura se salta igual y el operador sigue.
                  const r = await omitirLectura(id, periodo, texto).catch(() => null);
                  if (r && !r.ok) return setErrorSalto(r.error);
                  setMotivosLocales((m) => ({ ...m, [id]: texto }));
                  setSaltando(false);
                  saltar();
                });
              }}
            >
              Guardar motivo
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      {verRutas && (
        <RutasPanel
          socios={todosLosSocios.map((s) => ({ id: s.id, nombre: s.nombre, numeroCliente: s.numeroCliente, lat: s.ubicacion?.lat ?? null, lng: s.ubicacion?.lng ?? null }))}
          rutas={rutas}
          esAdmin={esAdmin}
          elegida={rutaActiva?.id ?? ""}
          onElegir={(id) => {
            guardarRutaElegida(id);
            limpiar();
            setSaltados([]);
            setUltimo(null);
          }}
          onCerrar={() => setVerRutas(false)}
        />
      )}
    </div>
  );
}
