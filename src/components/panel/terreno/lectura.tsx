"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Camera, Check, Delete, Loader2, Lock, MapPin, SkipForward } from "lucide-react";
import { miles, Tecla, type SocioTerreno } from "@/components/panel/terreno/comun";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { comprimir } from "@/components/panel/evidencia-dialog";
import { formatearPeriodo } from "@/lib/boletas";
import { ESTADOS_MEDIDOR } from "@/lib/ordenes";
import { cn } from "@/lib/utils";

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
export function borrarBorrador() {
  try {
    localStorage.removeItem(CLAVE_BORRADOR);
  } catch {
    /* sin almacenamiento */
  }
}

/** Con estos no hay número que anotar: se registra sin lectura. */
const SIN_ACCESO = ["Sin acceso", "Perro suelto"];
const FRASES = ["Medidor tapado", "Vidrio empañado", "Fuga cerca del medidor", "Socio ausente", "Perro suelto", "Tapa rota"];
const MOTIVOS_CAMBIO = ["Dañado", "Detenido", "Robado", "Recambio programado"];
const MAX_OBS = 280;

/**
 * La lectura de un socio, con teclado propio y los botones fijos abajo (en el computador también se puede escribir con
 * el teclado y Enter registra). Se vuelve a montar con cada socio (por su `key`): empieza limpio y recupera su borrador.
 */
export function LecturaLabor({
  socio,
  periodo,
  enLinea,
  cerca,
  metros,
  repetir,
  bloqueado,
  pendiente,
  accion,
  sinUbicacion,
  onMarcarUbicacion,
  onSaltar,
  onSinLectura,
  onToast,
  cabecera,
  tecladoAPedido,
}: {
  socio: SocioTerreno;
  periodo: string;
  enLinea: boolean;
  /** Falso solo cuando el GPS asegura que está a más de 100 m del arranque. */
  cerca: boolean;
  metros: number | null;
  /** La directiva rechazó una lectura anterior de este socio en el mes: hay que volver a leerlo. */
  repetir: boolean;
  /** Este socio ya tiene una lectura por revisar: el servidor no admite otra mientras tanto. */
  bloqueado: boolean;
  pendiente: boolean;
  accion: (formData: FormData) => void;
  /** El arranque no tiene ubicación y todavía no se marcó ni se dejó para después. */
  sinUbicacion: boolean;
  onMarcarUbicacion: () => void;
  onSaltar: () => void;
  /** No se pudo leer (o solo dejó una observación): queda anotado para la oficina. */
  onSinLectura: (motivo: string) => void;
  onToast: (m: string) => void;
  cabecera: React.ReactNode;
  /** En el computador el teclado de la pantalla se abre al tocar el número; en el teléfono está siempre. */
  tecladoAPedido: boolean;
}) {
  const borrador = useMemo(() => leerBorrador(socio.id, periodo), [socio.id, periodo]);
  const [valor, setValor] = useState(borrador?.valor ?? "");
  const [obs, setObs] = useState(borrador?.obs ?? "");
  const [estadoMed, setEstadoMed] = useState("Normal");
  const [confirmar, setConfirmar] = useState(false);
  // Si en terreno se cambió el medidor, la lectura llega con ese cambio ya anotado.
  const hecho = socio.anterior ? socio.cambioPendiente : null;
  const [cambio, setCambio] = useState(Boolean(hecho));
  const [finalViejo, setFinalViejo] = useState(hecho ? String(hecho.lecturaFinal) : "");
  const [numNuevo, setNumNuevo] = useState(hecho?.medidorNuevo ?? "");
  const [foto, setFoto] = useState<{ mime: string; base64: string } | null>(null);
  const [preparando, setPreparando] = useState(false);
  const camara = useRef<HTMLInputElement>(null);
  const [inicialNuevo, setInicialNuevo] = useState("0");
  const [motivoCambio, setMotivoCambio] = useState<string | null>(null);
  const [hoja, setHoja] = useState<"obs" | "medidor" | null>(null);
  const [teclado, setTeclado] = useState(false);
  const zonaNumero = useRef<HTMLDivElement>(null);
  // Al abrir el teclado queda menos alto: se corre la ficha para que no se esconda lo que se está anotando.
  useEffect(() => {
    if (teclado) zonaNumero.current?.scrollIntoView({ block: "nearest" });
  }, [teclado]);
  const formulario = useRef<HTMLFormElement>(null);

  const anterior = socio.anterior;
  const sinAcceso = SIN_ACCESO.includes(estadoMed);
  const v = valor === "" || sinAcceso ? null : Number(valor);
  const fin = finalViejo === "" ? null : Number(finalViejo);
  // Con medidor nuevo (parte en 0): lo que consumió el viejo hasta retirarlo + lo que lleva el nuevo.
  const ini = Number(inicialNuevo || 0);
  const consumo = v !== null && anterior ? (cambio ? (fin !== null ? fin - anterior.valor : 0) + (v - ini) : v - anterior.valor) : null;
  // El servidor suma «lo que marcó el viejo − la anterior + lo que lleva el nuevo»: con un nuevo que no parte en 0 se le
  // manda la lectura final menos esa lectura inicial, y lo real queda anotado en la observación.
  const finalParaServidor = fin === null ? null : fin - ini;
  const finalMalo = fin === null || numNuevo.trim() === "" || (!!anterior && (fin < anterior.valor || fin - ini < anterior.valor));
  const textoCambio = cambio ? `Cambio de medidor: N.º ${numNuevo.trim()}${motivoCambio ? ` (${motivoCambio.toLowerCase()})` : ""}, el antiguo cerró en ${fin ?? "—"}, el nuevo parte en ${ini}` : "";
  const obsEnviada = [obs, textoCambio].filter(Boolean).join(" · ").slice(0, 300);
  const menor = !cambio && consumo !== null && consumo < 0;
  const alto = !menor && consumo !== null && socio.promedio != null && socio.promedio > 0 && consumo > socio.promedio * 2;
  const tono = menor ? "bad" : alto ? "warn" : consumo !== null ? "ok" : null;
  const lecturaOk = v !== null && !bloqueado && !(cambio && finalMalo);
  const soloObs = valor === "" && !!obs.trim() && !sinAcceso;
  const puede = sinAcceso || lecturaOk || soloObs;

  function cambiar(nuevoValor: string, nuevaObs: string) {
    setValor(nuevoValor);
    setObs(nuevaObs);
    setConfirmar(false);
    guardarBorrador({ socioId: socio.id, periodo, valor: nuevoValor, obs: nuevaObs || null });
  }
  const tecla = (n: string) => valor.length < 7 && cambiar((valor + n).replace(/^0+(?=\d)/, ""), obs);

  const lejos = () => onToast(`Estás a ${miles(metros ?? 0)} m. Acércate al medidor para registrar`);

  async function alElegirFoto(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setPreparando(true);
    try {
      setFoto(await comprimir(archivo));
      onToast("Foto del medidor lista. Se envía al registrar");
    } catch {
      onToast("No pudimos leer esa foto. Intenta con otra.");
    } finally {
      setPreparando(false);
    }
  }

  function alEnviar(e: React.FormEvent<HTMLFormElement>) {
    const frenar = (hacer?: () => void) => {
      e.preventDefault();
      hacer?.();
    };
    if (!puede) return frenar();
    if (!cerca) return frenar(lejos);
    if (sinAcceso) return frenar(() => onSinLectura([estadoMed, obs.trim()].filter(Boolean).join(": ")));
    if (soloObs) return frenar(() => onSinLectura(obs.trim()));
    // Un arranque sin ubicación pide marcarla antes de registrar la lectura.
    if (sinUbicacion) return frenar(onMarcarUbicacion);
    // Una lectura dudosa (menor o muy alta) pide tocar una segunda vez antes de enviarla.
    if ((menor || alto) && !confirmar) return frenar(() => setConfirmar(true));
  }

  // En el computador se puede escribir el número sin tocar el teclado de la pantalla.
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (hoja || sinAcceso || e.ctrlKey || e.metaKey || e.altKey) return;
      const donde = e.target as HTMLElement;
      if (donde.closest("input, textarea, [role=dialog]")) return;
      if (/^\d$/.test(e.key)) tecla(e.key);
      else if (e.key === "Backspace") cambiar(valor.slice(0, -1), obs);
      else if (e.key === "Escape") cambiar("", obs);
      else if (e.key === "Enter" && !donde.closest("button, a")) formulario.current?.requestSubmit();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  });

  const largo = Math.max(5, valor.length);
  const baja = tecladoAPedido ? "h-10 text-xl" : undefined;

  return (
    <form ref={formulario} action={accion} onSubmit={alEnviar} className="flex min-h-0 flex-1 flex-col">
      <input type="hidden" name="socioId" value={socio.id} />
      <input type="hidden" name="periodo" value={periodo} />
      <input type="hidden" name="valor" value={valor} />
      <input type="hidden" name="observacion" value={obsEnviada} />
      {estadoMed !== "Normal" && <input type="hidden" name="estadoMedidor" value={estadoMed} />}
      {foto && <input type="hidden" name="fotoMime" value={foto.mime} />}
      {foto && <input type="hidden" name="fotoBase64" value={foto.base64} />}
      <input ref={camara} type="file" accept="image/*" capture="environment" className="hidden" onChange={alElegirFoto} />
      {cambio && <input type="hidden" name="medidorCambiado" value="1" />}
      {cambio && <input type="hidden" name="lecturaFinalAnterior" value={String(finalParaServidor ?? "")} />}
      {/* Sin lectura anterior: puede ser el punto de partida del medidor. La directiva la aprueba sin cobrar nada. */}
      {!anterior && !cambio && <input type="hidden" name="comoInicial" value="on" />}

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 [scrollbar-width:none] [@media(max-height:800px)]:gap-1.5 [@media(max-height:800px)]:p-2 lg:pt-4 lg:mx-auto lg:w-full lg:max-w-[640px]">
        {cabecera}
        <section data-tour="ter-medidor" className="rounded-2xl bg-white p-3.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-muted-foreground">Lectura, m³</p>
            <div className="flex flex-wrap justify-end gap-1.5">
              <Button type="button" variant="outline" size="sm" disabled={!cerca || preparando} className={cn("h-7 rounded-full text-xs", foto && "border-[#1faa63] text-[#0b7a46]")} onClick={() => camara.current?.click()}>
                {preparando ? <Loader2 className="animate-spin" /> : !cerca ? <Lock /> : foto ? <Check /> : <Camera />} Foto
              </Button>
              {anterior && (
                <Button type="button" variant="outline" size="sm" className={cn("h-7 rounded-full text-xs", cambio && "border-[#1faa63] text-[#0b7a46]")} onClick={() => setHoja("medidor")}>
                  {cambio && <Check />}
                  Cambió medidor
                </Button>
              )}
              <Button type="button" variant="outline" size="sm" className={cn("h-7 rounded-full text-xs", obs && "border-primary text-primary")} onClick={() => setHoja("obs")}>
                Observación
              </Button>
            </div>
          </div>

          {/* Lo anterior va arriba del número: al abrir el teclado se ven juntos. */}
          <div ref={zonaNumero}>
            <div className="mt-2.5 grid grid-cols-3 border-y border-border py-2 text-center text-xs">
              <div>
                <p className="text-muted-foreground">{cambio ? "Inicial nuevo" : "Anterior"}</p>
                <p className="text-base font-bold">{cambio ? ini : anterior ? miles(anterior.valor) : "—"}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Consumo</p>
                <p className={cn("flex items-center justify-center gap-1 text-base font-bold", tono === "ok" && "text-[#0b7a46]", tono === "warn" && "text-[#a86a00]", tono === "bad" && "text-[#b3122e]")}>
                  {consumo === null || consumo < 0 ? "—" : `${miles(consumo)} m³`}
                  {tono === "ok" && <Check className="size-4" strokeWidth={3} aria-hidden />}
                  {(tono === "warn" || tono === "bad") && <AlertTriangle className="size-4" aria-hidden />}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Promedio</p>
                <p className="text-base font-bold">{socio.promedio != null ? `${miles(socio.promedio)} m³` : "—"}</p>
              </div>
            </div>
            <div className={cn("mt-3 flex justify-center", sinAcceso && "opacity-40")} role="status" aria-label={`Lectura ${valor || "sin escribir"}`}>
              <button
                type="button"
                disabled={!tecladoAPedido || sinAcceso}
                aria-expanded={tecladoAPedido ? teclado : undefined}
                aria-label={teclado ? "Ocultar teclado" : "Mostrar teclado"}
                onClick={() => setTeclado((t) => !t)}
                className="flex gap-1.5 rounded-2xl bg-[#ECE8FD]/70 p-1.5 ring-1 ring-[#e2ddfb] enabled:cursor-pointer enabled:hover:ring-primary"
              >
                {Array.from({ length: largo }, (_, i) => {
                  const c = valor.padStart(largo, " ")[i];
                  const ultimo = i === largo - 1 && valor.length > 0;
                  return (
                    <span
                      key={i}
                      aria-hidden
                      className={cn(
                        "grid h-[clamp(38px,5.4dvh,46px)] place-items-center rounded-xl text-2xl font-extrabold tabular-nums",
                        largo > 5 ? "w-8" : "w-10",
                        c === " " ? "bg-white/70 text-[#cfc9f3]" : ultimo ? "bg-primary text-white" : "bg-white"
                      )}
                    >
                      {c === " " ? "0" : c}
                    </span>
                  );
                })}
              </button>
            </div>
          </div>

          {bloqueado && <p className="mt-1.5 text-center text-xs font-medium text-[#b3122e]">Ya tiene una lectura por revisar en {formatearPeriodo(periodo)}.</p>}
          {tono === "bad" && <p className="mt-1.5 text-center text-xs font-medium text-[#b3122e]">Es menor que la lectura anterior. Revisa el número.</p>}
          {tono === "warn" && <p className="mt-1.5 text-center text-xs font-medium text-[#8a5a00]">Consumo alto: más del doble de su promedio.{foto ? "" : " Toma una foto."}</p>}
          {!anterior && !repetir && <p className="mt-1.5 text-center text-xs font-medium text-muted-foreground">Primera lectura de este socio.</p>}

          <div className="mt-2.5 border-t border-border pt-2.5">
            <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Estado del medidor</p>
            <div className="-mx-3.5 flex gap-1.5 overflow-x-auto px-3.5 pb-0.5 [scrollbar-width:none]">
              {ESTADOS_MEDIDOR.map((o) => (
                <button
                  key={o}
                  type="button"
                  aria-pressed={estadoMed === o}
                  onClick={() => {
                    setEstadoMed(o);
                    setConfirmar(false);
                  }}
                  className={cn("flex-none rounded-full border px-3 py-1 text-xs font-semibold", estadoMed === o ? "border-primary bg-[#ECE8FD] text-primary" : "border-border text-muted-foreground")}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>

          {obs.trim() && (
            <button type="button" onClick={() => setHoja("obs")} className="mt-2.5 flex w-full items-start gap-2 rounded-xl bg-[#ECE8FD]/60 px-3 py-2 text-left text-xs">
              <span className="font-semibold text-primary">Observación:</span>
              <span className="min-w-0 flex-1 truncate">{obs}</span>
              <span className="font-semibold text-primary">Editar</span>
            </button>
          )}
        </section>
      </div>

      <div className="rounded-t-[28px] bg-white px-3 pt-2.5 pb-2 shadow-[0_-14px_34px_-26px_rgb(29_15_134/.55)] lg:mb-4 lg:rounded-[28px] lg:p-3 lg:mx-auto lg:w-full lg:max-w-[640px]">
        <p className={cn("mb-2 hidden text-center text-xs text-muted-foreground", !teclado && "lg:block")}>Escribe con tu teclado o toca el número. Enter registra, Esc borra.</p>
        {!sinAcceso && (!tecladoAPedido || teclado) && (
          <div className="grid grid-cols-3 gap-1.5 [@media(max-height:800px)]:gap-1">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
              <Tecla key={n} className={baja} onClick={() => tecla(n)}>
                {n}
              </Tecla>
            ))}
            <Tecla onClick={() => cambiar("", obs)} aria-label="Borrar todo" className={cn("bg-transparent text-base font-semibold text-muted-foreground", baja)}>
              Borrar
            </Tecla>
            <Tecla className={baja} onClick={() => tecla("0")}>0</Tecla>
            <Tecla onClick={() => cambiar(valor.slice(0, -1), obs)} aria-label="Borrar último dígito" className={cn("bg-transparent text-muted-foreground", baja)}>
              <Delete className="size-6" strokeWidth={1.8} />
            </Tecla>
          </div>
        )}
        <div className="mt-2 flex gap-2" data-tour="ter-botones">
          <Button type="button" variant="ghost" className="h-[clamp(42px,6dvh,48px)] rounded-xl px-4 text-muted-foreground" onClick={onSaltar}>
            <SkipForward /> Saltar
          </Button>
          <Button type="submit" className={cn("h-[clamp(42px,6dvh,48px)] flex-1 rounded-xl text-[15px] font-bold", confirmar && "bg-[#b45309] hover:bg-[#b45309]/90")} disabled={!puede || pendiente}>
            {!cerca ? (
              <>
                <Lock /> Acércate al medidor
              </>
            ) : sinAcceso ? (
              "Registrar sin lectura"
            ) : sinUbicacion && lecturaOk ? (
              <>
                <MapPin /> Marca ubicación primero
              </>
            ) : confirmar ? (
              "Guardar igual"
            ) : v !== null ? (
              `${enLinea ? "Registrar" : "Guardar"} ${miles(v)} m³`
            ) : soloObs ? (
              "Enviar sin lectura"
            ) : (
              "Registrar"
            )}
          </Button>
        </div>
      </div>

      <Sheet open={hoja !== null} onOpenChange={(abierta) => !abierta && setHoja(null)}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-[430px] gap-0 overflow-y-auto rounded-t-3xl p-0" onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && e.preventDefault()}>
          {hoja === "obs" ? (
            <>
              <SheetHeader className="px-5 pt-5">
                <SheetTitle className="text-lg">Observación</SheetTitle>
                <SheetDescription>Llega a la oficina junto con la lectura de {socio.nombre.split(" ")[0]}.</SheetDescription>
              </SheetHeader>
              <div className="grid gap-3 p-5">
                <div className="flex flex-wrap gap-1.5">
                  {FRASES.map((t) => (
                    <button key={t} type="button" onClick={() => cambiar(valor, (obs.trim() ? `${obs.trim()}. ${t}` : t).slice(0, MAX_OBS))} className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                      + {t}
                    </button>
                  ))}
                </div>
                <Textarea autoFocus aria-label="Observación" value={obs} onChange={(e) => cambiar(valor, e.target.value.slice(0, MAX_OBS))} placeholder="Escribe lo que la oficina deba saber" className="min-h-24 text-sm" />
                <p className="-mt-2 text-right text-[11px] text-muted-foreground">
                  {obs.length}/{MAX_OBS}
                </p>
                <Button type="button" className="h-12 rounded-xl" onClick={() => setHoja(null)}>
                  {obs.trim() ? "Guardar observación" : "Cerrar"}
                </Button>
              </div>
            </>
          ) : (
            <>
              <SheetHeader className="px-5 pt-5">
                <SheetTitle className="text-lg">Cambio de medidor</SheetTitle>
                <SheetDescription>El consumo del mes suma el medidor antiguo y el nuevo.</SheetDescription>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-5 pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="medidor-viejo">Medidor antiguo</Label>
                    <Input id="medidor-viejo" readOnly value={socio.medidor ? `N.º ${socio.medidor}` : "Sin número"} className="h-11" />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="medidor-final">Lectura final</Label>
                    <Input id="medidor-final" inputMode="numeric" autoFocus value={finalViejo} placeholder={`Ej.: ${miles((anterior?.valor ?? 0) + 12)}`} className="h-11" onChange={(e) => { setCambio(true); setConfirmar(false); setFinalViejo(e.target.value.replace(/\D/g, "").slice(0, 7)); }} />
                  </div>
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
                  <div className="flex flex-wrap gap-1.5">
                    {MOTIVOS_CAMBIO.map((m) => (
                      <button key={m} type="button" aria-pressed={motivoCambio === m} onClick={() => setMotivoCambio(motivoCambio === m ? null : m)} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", motivoCambio === m ? "border-primary bg-[#ECE8FD] text-primary" : "border-border text-muted-foreground")}>
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <SheetFooter className="grid grid-cols-2 gap-2 p-5">
                <Button type="button" variant="outline" className="h-12 rounded-xl" onClick={() => { setCambio(false); setFinalViejo(""); setNumNuevo(""); setInicialNuevo("0"); setMotivoCambio(null); setHoja(null); }}>
                  Quitar
                </Button>
                <Button type="button" className="h-12 rounded-xl" disabled={finalMalo} onClick={() => { setCambio(true); setHoja(null); }}>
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
