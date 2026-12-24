"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Bot, Check, CheckCheck, ChevronDown, ChevronUp, CircleAlert, Copy, CreditCard, Globe, Hand, Info, Loader2, MessageCircle, Paperclip, Pencil, Phone, RefreshCw, Search, SendHorizontal, Sparkles, StickyNote, Trash2, X, Zap } from "lucide-react";
import { avisarPorWhatsapp, editarMensajeDirectiva, eliminarMensajeDirectiva, enviarAdjuntoDirectiva, enviarMensajeDirectiva, marcarLeidoDirectiva, pausarIaConversacion, consultarConversaciones, consultarMotivoIa, consultarNotas, crearNota, eliminarNota, leerResumen, resolverConversacion, resumirConversacion } from "@/app/panel/conversaciones/actions";
import type { NotaConv, ResumenConv } from "@/lib/conversaciones-extra";
import { fichaDelSocio, type FichaSocio } from "@/app/panel/conversaciones/ficha-actions";
import { escucharChat, escucharComite } from "@/lib/chat/cliente";
import type { MensajeChat } from "@/lib/chat-socio";
import { formatearRut, formatearTelefono, iniciales } from "@/lib/formato";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { INTERVALO_RAPIDO } from "@/lib/avisos-datos";
import type { ConversacionResumen } from "@/lib/conversaciones-comun";
import { enlaceWhatsApp } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IndicadorEscribiendo } from "@/components/chat/burbuja";
import { AdjuntoMensaje, ArchivoPorEnviar, archivoElegido, textoDelMensaje } from "@/components/chat/adjunto";
import { ADJUNTO_ACEPTA } from "@/lib/adjuntos-comun";
import { IaChatDialog, estadoIa, type IaChatAjustes } from "@/components/panel/ia-chat-dialog";
import { useEscribiendo } from "@/components/chat/use-escribiendo";

export type { ConversacionResumen };

const SOMBRA = "shadow-[0_1px_2px_rgb(29_15_134/0.04)]";
const TARJETA = "rounded-[20px] border border-[#ebe9f5] bg-white";
const GRIS = "text-[#5B5970]";
const norm = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Resalta las coincidencias de la búsqueda dentro de un texto. */
function Resaltado({ texto, q }: { texto: string; q: string }) {
  if (!q) return <>{texto}</>;
  const n = norm(texto);
  const k = norm(q);
  const partes: ReactNode[] = [];
  let i = 0;
  let j = n.indexOf(k);
  while (j !== -1) {
    partes.push(texto.slice(i, j));
    partes.push(
      <mark key={j} className="rounded-[3px] bg-[#ffe39a] text-inherit [box-shadow:0_0_0_1.5px_#ffe39a]">
        {texto.slice(j, j + k.length)}
      </mark>
    );
    i = j + k.length;
    j = n.indexOf(k, i);
  }
  partes.push(texto.slice(i));
  return <>{partes}</>;
}
const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");
const TONOS = ["bg-[#ECE8FD] text-[#2A07A8]", "bg-[#E3F3FD] text-[#0B5E94]", "bg-[#E6F6EF] text-[#075A3C]", "bg-[#FFF3E0] text-[#8A4B00]"];
const tono = (id: string) => TONOS[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % TONOS.length];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesDe = (periodo: string) => MESES[Number(periodo.slice(5, 7)) - 1] ?? periodo;
const corto = (periodo: string) => mesDe(periodo).charAt(0).toUpperCase() + mesDe(periodo).slice(1, 3);
const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0] ?? nombre;
const diaMes = (iso: string) => `${iso.slice(8, 10)}-${iso.slice(5, 7)}`;

const DIA = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" });
const HORA = new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago" });

/** El día de un instante, como en la lista de WhatsApp: la hora si es de hoy, «Ayer» o el día y el mes. */
function cuando(f: Date) {
  const d = DIA.format(f);
  if (d === hoyEnChile()) return HORA.format(f);
  if (d === DIA.format(new Date(Date.now() - 86_400_000))) return "Ayer";
  return diaMes(d);
}

/** El separador de día dentro del chat: «Hoy», «Ayer» o el día y el mes. */
function etiquetaDia(d: string) {
  if (d === hoyEnChile()) return "Hoy";
  if (d === DIA.format(new Date(Date.now() - 86_400_000))) return "Ayer";
  return diaMes(d);
}

/** RUT · N.º de cliente · tipo, solo con lo que haya. */
function datosDelSocio(c: ConversacionResumen) {
  return [c.rut ? formatearRut(c.rut) : null, c.numeroCliente ? `N° ${c.numeroCliente}` : null, c.tipo === "USUARIO" ? "Usuario" : null].filter(Boolean).join(" · ");
}

/** Hay algo nuevo que mostrar: mensajes nuevos o mensajes que pasaron a leídos. */
function cambio(a: MensajeChat[], b: MensajeChat[]) {
  const marcas = (l: MensajeChat[]) => l.filter((m) => m.leido).length * 1000 + l.filter((m) => m.editado).length;
  return a.length !== b.length || marcas(a) !== marcas(b);
}

/** Agrega un mensaje solo si no está ya (el eco en vivo y la respuesta del envío pueden coincidir). */
function agregarSinRepetir(lista: MensajeChat[], m: MensajeChat) {
  return lista.some((x) => x.id === m.id) ? lista : [...lista, m];
}

function Avatar({ nombre, id, grande, ia, canal }: { nombre: string; id: string; grande?: boolean; ia?: boolean; canal?: "PORTAL" | "WHATSAPP" | null }) {
  return (
    <span aria-hidden className={cn("relative flex shrink-0 items-center justify-center rounded-full font-bold", grande ? "size-14 text-base" : "size-10 text-xs", tono(id))}>
      {iniciales(nombre)}
      {ia ? (
        <span className="absolute -top-0.5 -right-0.5 flex size-[18px] items-center justify-center rounded-full bg-[#6B46F5] text-white ring-2 ring-white">
          <Sparkles className="size-2.5" />
        </span>
      ) : null}
      {canal ? (
        <span className="absolute -right-0.5 -bottom-0.5 grid size-[18px] place-items-center rounded-full bg-white">
          {canal === "WHATSAPP" ? <MessageCircle className="size-3 text-[#1f9d5c]" strokeWidth={2.4} /> : <Globe className="size-3 text-[#6f6b8f]" strokeWidth={2.4} />}
        </span>
      ) : null}
    </span>
  );
}

/** Lo que se le sugiere escribir a quien atiende, según lo que debe el socio. */
function sugerenciaPara(c: ConversacionResumen, f: FichaSocio | null | undefined) {
  const p = primerNombre(c.nombre);
  if (c.deuda > 0 && f?.boleta && f.boleta.estado !== "Pagada") return `Hola ${p}, tu saldo es de ${clp(c.deuda)} y tu boleta vence el ${diaMes(f.boleta.vence)}. ¿Te envío el link de pago?`;
  if (c.deuda > 0) return `Hola ${p}, tu saldo pendiente es de ${clp(c.deuda)}. ¿Te envío el link de pago?`;
  return `Hola ${p}, ¿en qué te podemos ayudar?`;
}

/** El mensaje con el enlace para pagar: lleva a la cuenta en línea del socio, donde ve sus boletas y paga. */
function textoLinkPago(c: ConversacionResumen, f: FichaSocio | null | undefined) {
  const p = primerNombre(c.nombre);
  const saldo = c.deuda > 0 ? `tu saldo de ${clp(c.deuda)}` : "tus boletas";
  return f?.portal ? `Hola ${p}, puedes ver y pagar ${saldo} en línea desde tu cuenta: ${f.portal}` : `Hola ${p}, ${c.deuda > 0 ? `tu saldo es de ${clp(c.deuda)}` : "estás al día"}. ¿Te enviamos los datos para pagar?`;
}

export function ConversacionesPanel({
  conversaciones: iniciales,
  contactos,
  ia,
}: {
  conversaciones: ConversacionResumen[];
  /** Socios con WhatsApp para escribirles, hayan escrito o no. */
  contactos: ConversacionResumen[];
  ia: IaChatAjustes;
}) {
  const cliente = useQueryClient();
  // Parte con lo que trajo el servidor y se actualiza sola: cada pocos segundos y al volver a la pestaña.
  const { data: conversaciones } = useQuery({ queryKey: ["conversaciones"], queryFn: () => consultarConversaciones(), initialData: iniciales, refetchInterval: INTERVALO_RAPIDO / 2 });
  const [seleccionado, setSeleccionado] = useState<string | null>(iniciales[0]?.socioId ?? null);
  // En pantallas angostas se ve una cosa a la vez: la lista o el chat abierto.
  const [verChat, setVerChat] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<"todas" | "leer" | "atencion">("todas");
  const [fichas, setFichas] = useState<Record<string, FichaSocio | null>>({});
  const [fichaAbierta, setFichaAbierta] = useState(false);
  // En pantallas anchas la ficha puede ir fija a un costado; parte cerrada para darle todo el ancho al chat.
  const [fichaVisible, setFichaVisible] = useState(false);
  const [resumenes, setResumenes] = useState<Record<string, ResumenConv | null>>({});
  const [resumiendo, setResumiendo] = useState<string | null>(null);
  const [ajustesIa, setAjustesIa] = useState(ia);
  const [configurando, setConfigurando] = useState(false);
  // Un texto que la ficha le pide al chat que ponga en la caja de escribir (el número cambia en cada pedido).
  const [insertar, setInsertar] = useState<{ n: number; texto: string } | null>(null);

  const iaActiva = ajustesIa.disponible && ajustesIa.modo !== "APAGADO";
  const estado = estadoIa(ajustesIa);
  // Un socio que aún no escribió no está en la lista de conversaciones: su pausa se recuerda aquí hasta que tenga una.
  const [pausasLocales, setPausasLocales] = useState<Record<string, boolean>>({});
  const pausadaDe = (id: string) => conversaciones.find((c) => c.socioId === id)?.iaPausada ?? pausasLocales[id] ?? contactos.find((c) => c.socioId === id)?.iaPausada ?? false;
  const conIa = (id: string) => iaActiva && !pausadaDe(id);
  // La conversación abierta se está leyendo: no cuenta como pendiente aunque la lista aún no se haya actualizado.
  const noLeidosDe = (c: ConversacionResumen) => (c.socioId === seleccionado ? 0 : c.sinLeer);
  const refrescarLista = () => void cliente.invalidateQueries({ queryKey: ["conversaciones"] });

  // En vivo: cada mensaje que llega a cualquier conversación del comité vuelve a pedir la lista al instante.
  useEffect(() => escucharComite(() => void cliente.invalidateQueries({ queryKey: ["conversaciones"] })), [cliente]);

  // La ficha del socio elegido se vuelve a pedir cada vez que se abre su chat.
  useEffect(() => {
    if (!seleccionado) return;
    let vivo = true;
    fichaDelSocio(seleccionado)
      .then((f) => vivo && setFichas((prev) => ({ ...prev, [seleccionado]: f })))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [seleccionado]);

  // El último resumen guardado de la conversación abierta (leerlo no gasta IA).
  useEffect(() => {
    if (!seleccionado) return;
    let vivo = true;
    leerResumen(seleccionado)
      .then((r) => vivo && setResumenes((prev) => ({ ...prev, [seleccionado]: r })))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [seleccionado]);

  const resumir = (id: string) => {
    setResumiendo(id);
    void resumirConversacion(id)
      .then((r) => {
        if (r.ok) setResumenes((prev) => ({ ...prev, [id]: r.resumen }));
        else toast.error(r.error);
      })
      .catch(() => toast.error("No pudimos resumirla. Inténtalo de nuevo."))
      .finally(() => setResumiendo(null));
  };

  const resolver = (id: string) => {
    // Se ve resuelta al instante; si falla, vuelve como estaba.
    void cliente.cancelQueries({ queryKey: ["conversaciones"] });
    cliente.setQueryData<ConversacionResumen[]>(["conversaciones"], (prev) => prev?.map((c) => (c.socioId === id ? { ...c, necesitaHumano: false, resuelta: true } : c)));
    void resolverConversacion(id).then((ok) => {
      if (!ok) toast.error("No pudimos marcarla como resuelta.");
      refrescarLista();
    });
  };

  // Escape cierra la hoja de la ficha.
  useEffect(() => {
    if (!fichaAbierta) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFichaAbierta(false);
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [fichaAbierta]);

  // Primero las conversaciones; después, los socios con WhatsApp que aún no tienen mensajes.
  const conMensajes = new Set(conversaciones.map((c) => c.socioId));
  const todas = [...conversaciones, ...contactos.filter((c) => !conMensajes.has(c.socioId))];

  if (todas.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Conversaciones</h1>
          <BotonAsistente estado={estado} onClick={() => setConfigurando(true)} />
        </div>
        <p className="mt-8 rounded-2xl border border-dashed border-border px-4 py-14 text-center text-[0.9rem] text-muted-foreground">Ningún socio tiene WhatsApp registrado. Agrégalo en Socios.</p>
        {configurando && <IaChatDialog ajustes={ajustesIa} onGuardado={setAjustesIa} onCerrar={() => setConfigurando(false)} />}
      </div>
    );
  }

  const q = busqueda.trim().toLowerCase();
  const sinLeer = conversaciones.filter((c) => noLeidosDe(c) > 0).length;
  const paraTi = conversaciones.filter((c) => c.necesitaHumano || !conIa(c.socioId)).length;
  const lista = todas.filter((c) => {
    if (filtro === "leer" && !(noLeidosDe(c) > 0)) return false;
    if (filtro === "atencion" && !(conMensajes.has(c.socioId) && (c.necesitaHumano || !conIa(c.socioId)))) return false;
    return !q || `${c.nombre} ${c.numeroCliente ?? ""} ${c.rut ?? ""}`.toLowerCase().includes(q);
  });
  const socio = todas.find((c) => c.socioId === seleccionado);

  // El botón de información: en pantalla ancha muestra u oculta la ficha del costado; en las angostas la abre como hoja.
  const alternarFicha = () => {
    if (window.matchMedia("(min-width: 1280px)").matches) setFichaVisible((v) => !v);
    else setFichaAbierta(true);
  };

  const pedirLinkPago = () => {
    if (!socio) return;
    setInsertar({ n: (insertar?.n ?? 0) + 1, texto: textoLinkPago(socio, fichas[socio.socioId]) });
    setFichaAbierta(false);
    setVerChat(true);
  };

  return (
    <div className="flex h-[calc(100dvh-9rem)] flex-col lg:h-[calc(100vh-5rem)]">
      <div className={cn("mb-3 items-center justify-between gap-3", verChat ? "hidden lg:flex" : "flex")}>
        <div>
          <h1 className="text-[24px] leading-tight font-bold tracking-[-0.02em] text-[#1f1d33]">Conversaciones</h1>
        </div>
        <BotonAsistente estado={estado} onClick={() => setConfigurando(true)} />
      </div>

      <div
        className={cn(
          "grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[290px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]",
          fichaVisible && "xl:grid-cols-[320px_minmax(0,1fr)_300px]",
          verChat && "max-lg:fixed max-lg:inset-0 max-lg:z-30 max-lg:gap-0 max-lg:bg-white"
        )}
      >
        {/* Lista */}
        <section aria-label="Conversaciones" data-tour="conv-lista" className={cn("min-h-0 flex-col", TARJETA, SOMBRA, verChat ? "hidden lg:flex" : "flex")}>
          <div className="flex flex-col gap-3 p-4 pb-3">
            <div className="relative">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              {busqueda && (
                <button type="button" onClick={() => setBusqueda("")} aria-label="Limpiar búsqueda" className="absolute top-1/2 right-2 grid size-6 -translate-y-1/2 place-items-center rounded-full hover:bg-[#efedf8]">
                  <X className="size-3.5" />
                </button>
              )}
              <Input aria-label="Buscar conversación" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre, N° o RUT" className="h-10 rounded-full border-[#e6e4f1] bg-[#fafaff] pr-9 pl-9 shadow-none" />
            </div>
            <div role="tablist" aria-label="Filtro" className="grid h-10 grid-cols-3 gap-0.5 rounded-full bg-[#f4f3fa] p-1">
              {(
                [
                  ["todas", "Todas", todas.length],
                  ["leer", "Sin leer", sinLeer],
                  ["atencion", "Para ti", paraTi],
                ] as const
              ).map(([k, t, n]) => (
                <button key={k} type="button" role="tab" aria-selected={filtro === k} onClick={() => setFiltro(k)} title={k === "atencion" ? "La IA las pasó al comité o las atiendes tú" : undefined} className={cn("flex h-8 items-center justify-center gap-1.5 rounded-full text-[12.5px] font-semibold", filtro === k ? "bg-white text-[#1f1d33] shadow-[0_1px_3px_rgb(29_15_134/0.12)]" : "text-[#7d7a9c] hover:text-[#2a2745]")}>
                  {t}
                  <span className={cn("grid h-[18px] min-w-[18px] place-items-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums", filtro === k ? "bg-[#f1eefe] text-[#3A0CE3]" : "bg-[#e9e7f3] text-[#8f8bab]")}>{n}</span>
                </button>
              ))}
            </div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
            {lista.map((c) => {
              const activo = c.socioId === seleccionado;
              const noLeidos = noLeidosDe(c);
              return (
                <li key={c.socioId}>
                  <button
                    type="button"
                    onClick={() => {
                      setSeleccionado(c.socioId);
                      setVerChat(true);
                    }}
                    aria-current={activo ? "true" : undefined}
                    className={cn("flex w-full items-center gap-3 rounded-[14px] px-2.5 py-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#3A0CE3]/30", activo ? "bg-[#f4f2ff]" : "hover:bg-[#f8f7fc]")}
                  >
                    <Avatar nombre={c.nombre} id={c.socioId} ia={conMensajes.has(c.socioId) && conIa(c.socioId)} canal={c.canal} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className={cn("min-w-0 flex-1 truncate text-sm", noLeidos ? "font-bold" : "font-semibold")}>{c.nombre}</span>
                        {c.ultimaFecha && <span className={cn("shrink-0 text-[11.5px] tabular-nums", noLeidos ? "font-semibold text-[#3A0CE3]" : "text-[#a19eba]")}>{cuando(new Date(c.ultimaFecha))}</span>}
                      </span>
                      <span className="mt-0.5 flex items-center gap-2">
                        <span className={cn("min-w-0 flex-1 truncate text-[13px]", noLeidos ? "text-[#45415f]" : "text-[#8f8bab]")}>{c.ultimoMensaje || c.telefono}</span>
                        {c.necesitaHumano && <CircleAlert className="size-3.5 shrink-0 text-[#e5484d]" aria-label="Necesita una persona" />}
                        {noLeidos > 0 && <span className="grid h-[18px] min-w-[18px] shrink-0 place-items-center rounded-full bg-[#3A0CE3] px-1 text-[10.5px] font-bold text-white">{noLeidos}</span>}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            {lista.length === 0 && <li className={cn("px-6 py-12 text-center text-sm", GRIS)}>No hay conversaciones con ese filtro.</li>}
          </ul>
        </section>

        {/* Chat */}
        <section aria-label={socio ? `Chat con ${socio.nombre}` : "Chat"} className={cn("min-h-0 min-w-0 flex-col overflow-hidden bg-[#fbfbfe] lg:rounded-[20px] lg:border lg:border-[#ebe9f5]", SOMBRA, verChat ? "flex" : "hidden lg:flex")}>
          {socio ? (
            <ChatConSocio
              key={socio.socioId}
              socio={socio}
              ficha={fichas[socio.socioId]}
              iaActiva={iaActiva}
              iaPausada={pausadaDe(socio.socioId)}
              onIaPausada={(pausada) => {
                // Se cambia al instante en la misma lista que se actualiza sola. Una actualización que venía en camino traería el
                // valor viejo y desharía el cambio: se descarta.
                setPausasLocales((p) => ({ ...p, [socio.socioId]: pausada }));
                void cliente.cancelQueries({ queryKey: ["conversaciones"] });
                cliente.setQueryData<ConversacionResumen[]>(["conversaciones"], (prev) => prev?.map((c) => (c.socioId === socio.socioId ? { ...c, iaPausada: pausada } : c)));
              }}
              onVolver={() => setVerChat(false)}
              onFicha={alternarFicha}
              fichaVisible={fichaVisible}
              onActividad={refrescarLista}
              onResolver={() => resolver(socio.socioId)}
              insertar={insertar}
            />
          ) : (
            <div className="flex flex-1 items-center justify-center px-4 text-center text-[0.9rem] text-muted-foreground">Selecciona un socio para enviar un mensaje</div>
          )}
        </section>

        {/* Ficha */}
        {fichaVisible && (
          <aside className={cn("hidden min-h-0 overflow-hidden xl:block", TARJETA, SOMBRA)}>
            {socio && <Ficha socio={socio} ficha={fichas[socio.socioId]} resumen={resumenes[socio.socioId]} resumiendo={resumiendo === socio.socioId} onResumir={() => resumir(socio.socioId)} onLinkPago={pedirLinkPago} onCerrar={() => setFichaVisible(false)} />}
          </aside>
        )}
      </div>

      {fichaAbierta && socio && (
        <div className="fixed inset-0 z-40 xl:hidden" role="dialog" aria-modal="true" aria-label="Ficha del socio">
          <button type="button" aria-label="Cerrar" onClick={() => setFichaAbierta(false)} className="absolute inset-0 bg-[#15132B]/40" />
          <div className="absolute inset-x-0 bottom-0 h-[85vh] overflow-hidden rounded-t-2xl bg-white lg:inset-y-0 lg:right-0 lg:left-auto lg:h-full lg:w-[340px] lg:rounded-none">
            <Ficha socio={socio} ficha={fichas[socio.socioId]} resumen={resumenes[socio.socioId]} resumiendo={resumiendo === socio.socioId} onResumir={() => resumir(socio.socioId)} onLinkPago={pedirLinkPago} onCerrar={() => setFichaAbierta(false)} />
          </div>
        </div>
      )}

      {configurando && <IaChatDialog ajustes={ajustesIa} onGuardado={setAjustesIa} onCerrar={() => setConfigurando(false)} />}
    </div>
  );
}

/** El botón de la cabecera: dice si el asistente está activo y abre sus ajustes. */
function BotonAsistente({ estado, onClick }: { estado: { activa: boolean; texto: string }; onClick: () => void }) {
  return (
    <Button variant="outline" onClick={onClick} className="h-10 shrink-0 rounded-full border-[#e6e4f1] bg-white px-4 text-[13.5px] font-semibold text-[#2a2745]">
      <Sparkles className="size-4 text-[#6B46F5]" />
      <span className="hidden sm:inline">Asistente IA</span>
      <span className={cn("rounded-full px-1.5 py-px text-[11px] font-semibold", estado.activa ? "bg-[#E6F6EF] text-[#075A3C]" : "bg-[#F1F0F6] text-[#5B5970]")}>{estado.texto}</span>
    </Button>
  );
}

/** Un mensaje: a la izquierda lo del socio; a la derecha lo de la IA (lila) y lo de la directiva (morado). */
function Burbuja({ m, primero, acciones, registrarPago, avisar, q, foco, atenuar }: { m: MensajeChat; primero: boolean; acciones?: ReactNode; registrarPago?: string; avisar?: { enviar: () => void; enviando: boolean }; q: string; foco: boolean; atenuar: boolean }) {
  const mio = m.remitente !== "SOCIO";
  const ia = m.remitente === "IA";
  const f = new Date(m.createdAt);
  return (
    <li className={cn("group flex", mio ? "justify-end" : "justify-start", primero ? "mt-4" : "mt-1")}>
      <div className={cn("flex max-w-[85%] flex-col sm:max-w-[min(78%,560px)]", mio ? "items-end" : "items-start")}>
        {primero && mio ? (
          <span className="mb-1 inline-flex items-center gap-1 px-1 text-[11.5px] font-medium text-[#a19eba]">
            {ia ? (
              <>
                <Sparkles className="size-3 text-[#3A0CE3]" aria-hidden />
                Respondió la IA
              </>
            ) : (
              "Tú · Administración"
            )}
          </span>
        ) : null}
        <div className="flex items-start gap-1">
          {acciones ? <span className="mt-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 max-sm:opacity-100">{acciones}</span> : null}
          <div
            data-msg={m.id}
            className={cn(
              "rounded-[18px] px-4 py-2.5 text-[14.5px] leading-relaxed transition-[opacity,box-shadow]",
              mio ? (ia ? "rounded-br-md border border-[#e3ddfd] bg-white text-[#2a2745]" : "rounded-br-md bg-[#efeaff] text-[#231a5c]") : "rounded-bl-md bg-white text-[#2a2745] shadow-[0_0_0_1px_#efedf8]",
              foco && "ring-2 ring-[#f0c040] ring-offset-2 ring-offset-[#fbfbfe]",
              atenuar && "opacity-40"
            )}
          >
            {m.adjunto && <AdjuntoMensaje adjunto={m.adjunto} oscuro={false} />}
            {textoDelMensaje(m) && (
              <p className="break-words whitespace-pre-line">
                <Resaltado texto={textoDelMensaje(m)} q={q} />
              </p>
            )}
            <span className={cn("mt-1 flex items-center justify-end gap-1 text-[11px] tabular-nums", mio ? "text-[#8f88c0]" : "text-[#b0adc6]")}>
              {m.canal === "WHATSAPP" ? "WhatsApp · " : ""}
              {m.editado ? "editado · " : ""}
              {HORA.format(f)}
              {m.remitente === "DIRECTIVA" ? m.leido ? <CheckCheck className="size-3.5 text-[#4f8ef7]" aria-label="Leído" /> : <Check className="size-3.5" aria-label="Enviado" /> : null}
            </span>
          </div>
        </div>
        {registrarPago && m.remitente === "SOCIO" && m.adjunto ? (
          <Link href={registrarPago} className="mt-1 inline-flex items-center gap-1 px-1 text-[12px] font-semibold text-[#2A07A8] hover:underline">
            <CreditCard className="size-3.5" aria-hidden />
            Registrar pago
          </Link>
        ) : null}
        {m.entrega ? (
          <span className="mt-1 max-w-full px-1 text-[11px] font-medium text-[#A32020]">
            {m.entrega === "FUERA_DE_VENTANA" ? "No salió por WhatsApp: pasaron más de 24 h desde su último mensaje." : "No se pudo entregar por WhatsApp."}
          </span>
        ) : null}
        {avisar && m.entrega === "FUERA_DE_VENTANA" ? (
          <button type="button" onClick={avisar.enviar} disabled={avisar.enviando} className="mt-1 inline-flex items-center gap-1 px-1 text-[12px] font-semibold text-[#2A07A8] hover:underline disabled:opacity-50">
            {avisar.enviando ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Phone className="size-3.5" aria-hidden />}
            Enviar plantilla
          </button>
        ) : null}
      </div>
    </li>
  );
}

function ChatConSocio({
  socio,
  ficha,
  iaActiva,
  iaPausada,
  onIaPausada,
  onVolver,
  onFicha,
  fichaVisible,
  onActividad,
  onResolver,
  insertar,
}: {
  socio: ConversacionResumen;
  ficha: FichaSocio | null | undefined;
  /** El comité tiene la IA encendida: solo entonces se ofrece pausarla por conversación. */
  iaActiva: boolean;
  iaPausada: boolean;
  onIaPausada: (pausada: boolean) => void;
  /** Solo en pantallas angostas: volver a la lista. */
  onVolver: () => void;
  /** Muestra u oculta la ficha del socio (a un costado en pantalla ancha, como hoja en las angostas). */
  onFicha: () => void;
  /** La ficha del socio está a la vista a un costado (para marcar el botón de información). */
  fichaVisible: boolean;
  /** Pasó algo en este chat (llegó o se envió un mensaje): la lista de conversaciones se pone al día. */
  onActividad: () => void;
  /** El equipo da por resuelta la conversación que esperaba a una persona. */
  onResolver: () => void;
  /** Un texto que la ficha pide poner en la caja de escribir. */
  insertar: { n: number; texto: string } | null;
}) {
  const socioId = socio.socioId;
  const nombre = socio.nombre;
  const conIa = iaActiva && !iaPausada;

  function alternarIa(activa: boolean) {
    onIaPausada(!activa);
    void pausarIaConversacion(socioId, !activa).then((ok) => {
      if (!ok) {
        onIaPausada(activa);
        toast.error("No pudimos cambiarlo. Inténtalo de nuevo.");
      }
      onActividad();
    });
  }
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [cargando, setCargando] = useState(true);
  const [entrada, setEntrada] = useState("");
  const [enviando, iniciarEnvio] = useTransition();
  const [editando, setEditando] = useState<MensajeChat | null>(null);
  const [eliminando, setEliminando] = useState<MensajeChat | null>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const finRef = useRef<HTMLDivElement>(null);
  const cajaMensajes = useRef<HTMLDivElement>(null);
  const [buscando, setBuscando] = useState(false);
  const [qm, setQm] = useState("");
  const [pos, setPos] = useState(0);
  const [sugerenciaVista, setSugerenciaVista] = useState(true);
  const [notas, setNotas] = useState<NotaConv[]>([]);
  const [modoNota, setModoNota] = useState(false);
  const campoArchivo = useRef<HTMLInputElement>(null);
  const cajaRef = useRef<HTMLTextAreaElement>(null);
  // Se guarda en una referencia para que cambiar la función no vuelva a abrir la conexión en vivo.
  const actividad = useRef(onActividad);
  useEffect(() => {
    actividad.current = onActividad;
  });
  const { otroEscribe, alEscribirElOtro, conectar, alTeclear, alDejarDeEscribir } = useEscribiendo();

  // Si el último mensaje es del socio y la IA no lo contesta a los pocos segundos, se avisa por qué.
  const ultimoDelSocio = mensajes.at(-1)?.remitente === "SOCIO" ? mensajes.at(-1)?.id : undefined;
  const [motivoIa, setMotivoIa] = useState<{ id: string; texto: string } | null>(null);
  useEffect(() => {
    if (!iaActiva || !ultimoDelSocio) return;
    let vigente = true;
    const espera = window.setTimeout(() => {
      void consultarMotivoIa(socioId)
        .then((texto) => {
          if (vigente) setMotivoIa({ id: ultimoDelSocio, texto: texto ?? "" });
        })
        .catch(() => undefined);
    }, 12_000);
    return () => {
      vigente = false;
      window.clearTimeout(espera);
    };
  }, [iaActiva, iaPausada, ultimoDelSocio, socioId]);
  const avisoIa = ultimoDelSocio && motivoIa?.id === ultimoDelSocio && motivoIa.texto ? motivoIa.texto : null;

  // Lo que la ficha pide poner en la caja de escribir (por ejemplo, el enlace de pago).
  const [insertarVisto, setInsertarVisto] = useState(insertar?.n ?? 0);
  if (insertar && insertar.n !== insertarVisto) {
    setInsertarVisto(insertar.n);
    setEntrada(insertar.texto);
  }

  // El chat se vuelve a montar al cambiar de socio (lleva su id como clave), así que `cargando` parte en verdadero.
  useEffect(() => {
    fetch(`/api/panel/conversaciones/${socioId}/mensajes`)
      .then((r) => (r.ok ? r.json() : []))
      // Si el servidor responde un error (p. ej. el plan ya no incluye el chat),
      // se muestra vacío en vez de romper la pantalla.
      .then((data: unknown) => setMensajes(Array.isArray(data) ? (data as MensajeChat[]) : []))
      .catch(() => setMensajes([]))
      .finally(() => setCargando(false));

    marcarLeidoDirectiva(socioId);
    consultarNotas(socioId)
      .then(setNotas)
      .catch(() => undefined);

    const detener = escucharChat<MensajeChat>(
      socioId,
      (mensaje) => {
        setMensajes((prev) => agregarSinRepetir(prev, mensaje));
        actividad.current();
        if (mensaje.remitente === "SOCIO") {
          alEscribirElOtro(false);
          marcarLeidoDirectiva(socioId);
        }
      },
      { de: "DIRECTIVA", alEscribir: alEscribirElOtro }
    );
    conectar(detener.avisarEscribiendo);

    // Respaldo: si por algo la conexión en vivo no avisa, el historial se
    // revisa cada pocos segundos mientras la pestaña está a la vista.
    const revisar = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      fetch(`/api/panel/conversaciones/${socioId}/mensajes`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: unknown) => {
          if (Array.isArray(data)) {
            setMensajes((prev) => (cambio(prev, data as MensajeChat[]) ? (data as MensajeChat[]) : prev));
          }
        })
        .catch(() => undefined);
      consultarNotas(socioId)
        .then((n) => setNotas((prev) => (prev.length === n.length ? prev : n)))
        .catch(() => undefined);
    }, 5_000);

    return () => {
      conectar(null);
      detener();
      window.clearInterval(revisar);
    };
  }, [socioId, alEscribirElOtro, conectar]);

  useEffect(() => {
    if (!buscando) finRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensajes, otroEscribe, buscando]);

  // Búsqueda dentro de la conversación: lleva al mensaje encontrado.
  const consulta = buscando ? qm.trim() : "";
  const hallados = consulta ? mensajes.filter((m) => norm(textoDelMensaje(m) ?? "").includes(norm(consulta))).map((m) => m.id) : [];
  const enfocado = hallados.length ? hallados[Math.min(pos, hallados.length - 1)] : null;
  useEffect(() => {
    if (!enfocado) return;
    cajaMensajes.current?.querySelector(`[data-msg="${enfocado}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [enfocado]);
  const mover = (d: number) => {
    if (hallados.length) setPos((p) => (p + d + hallados.length) % hallados.length);
  };
  const cerrarBusqueda = () => {
    setBuscando(false);
    setQm("");
    setPos(0);
  };

  // La caja de escribir crece con el texto (hasta unas 6 líneas): un mensaje largo, como el enlace de pago, se ve completo.
  useEffect(() => {
    const el = cajaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [entrada]);

  const sinChat = !socio.ultimoMensaje && mensajes.length === 0;

  function enviar() {
    const texto = entrada.trim();
    const adjunto = editando || modoNota ? null : archivo;
    if ((!texto && !adjunto) || enviando) return;
    if (modoNota) {
      if (!texto) return;
      setEntrada("");
      iniciarEnvio(async () => {
        const r = await crearNota(socioId, texto).catch(() => ({ ok: false as const, error: "No pudimos guardar la nota." }));
        if (r.ok) setNotas((prev) => [...prev, r.nota]);
        else {
          toast.error(r.error);
          setEntrada(texto);
        }
      });
      return;
    }
    if (adjunto) {
      alDejarDeEscribir();
      iniciarEnvio(async () => {
        const datos = new FormData();
        datos.set("socioId", socioId);
        datos.set("archivo", adjunto);
        datos.set("texto", texto);
        // Si falla, el archivo y el texto quedan puestos para reintentar.
        const r = await enviarAdjuntoDirectiva(datos).catch(() => ({ ok: false as const, error: "No se pudo enviar el archivo." }));
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        setArchivo(null);
        setEntrada("");
        setMensajes((prev) => agregarSinRepetir(prev, r.mensaje));
        actividad.current();
        if (r.mensaje.entrega === "FUERA_DE_VENTANA") toast.warning("No salió por WhatsApp: pasaron más de 24 h desde su último mensaje.");
        else if (r.mensaje.entrega === "FALLIDA") toast.warning("No se pudo entregar por WhatsApp.");
      });
      return;
    }
    // A quien nunca ha escrito, Meta no deja enviarle texto libre desde la API: se abre WhatsApp con el mensaje.
    if (sinChat && !editando) {
      if (!socio.telefono) return;
      window.open(enlaceWhatsApp(socio.telefono, texto), "_blank", "noopener,noreferrer");
      setEntrada("");
      alDejarDeEscribir();
      return;
    }
    setEntrada("");
    alDejarDeEscribir();
    if (editando) {
      const id = editando.id;
      setEditando(null);
      iniciarEnvio(async () => {
        const r = await editarMensajeDirectiva(id, texto);
        if (r.ok) {
          setMensajes((prev) => prev.map((m) => (m.id === id ? { ...m, contenido: texto, editado: true } : m)));
        } else {
          toast.error(r.error);
        }
      });
      return;
    }
    iniciarEnvio(async () => {
      const r = await enviarMensajeDirectiva(socioId, texto);
      // El mensaje propio se ve de inmediato; si luego llega el eco en vivo, no se repite.
      if (r.ok) {
        setMensajes((prev) => agregarSinRepetir(prev, r.mensaje));
        actividad.current();
        if (r.mensaje.entrega === "FUERA_DE_VENTANA") toast.warning("No salió por WhatsApp: pasaron más de 24 h desde su último mensaje.");
        else if (r.mensaje.entrega === "FALLIDA") toast.warning("No se pudo entregar por WhatsApp.");
      }
    });
  }

  // El botón para reabrir la conversación va solo en el último mensaje que no salió por las 24 h.
  const ultimoSinEntregar = [...mensajes].reverse().find((m) => m.entrega === "FUERA_DE_VENTANA")?.id ?? null;
  const [avisando, iniciarAviso] = useTransition();
  function avisarSocio() {
    iniciarAviso(async () => {
      const r = await avisarPorWhatsapp(socioId).catch(() => ({ ok: false as const, error: "No pudimos enviar el aviso." }));
      if (!r.ok) toast.error(r.error);
      else toast.success(r.restantes === null ? "Aviso enviado. Cuando responda, le llega lo que escribas." : `Aviso enviado. Quedan ${r.restantes} mensajes este mes.`);
    });
  }

  function empezarEdicion(m: MensajeChat) {
    setEditando(m);
    setEntrada(m.contenido);
  }

  function cancelarEdicion() {
    setEditando(null);
    setEntrada("");
  }

  function confirmarEliminar() {
    const m = eliminando;
    if (!m) return;
    setEliminando(null);
    iniciarEnvio(async () => {
      const r = await eliminarMensajeDirectiva(m.id);
      if (r.ok) {
        setMensajes((prev) => prev.filter((x) => x.id !== m.id));
        if (editando?.id === m.id) cancelarEdicion();
      } else {
        toast.error(r.error);
      }
    });
  }

  const poner = (texto: string) => {
    setEntrada(texto);
    alTeclear();
  };
  const sugerencia = sugerenciaPara(socio, ficha);
  const p = primerNombre(nombre);
  const plantillas = [
    ["Recordatorio de pago", `Hola ${p}, te recordamos que tienes un saldo pendiente${socio.deuda > 0 ? ` de ${clp(socio.deuda)}` : ""}. Si ya pagaste, avísanos y lo revisamos.`],
    ["Corte programado", `Hola ${p}, te avisamos que habrá un corte de agua programado. Te contamos el día y el horario apenas los confirmemos.`],
    ["Gracias por tu pago", `Hola ${p}, recibimos tu pago. ¡Gracias por estar al día!`],
    ["Datos para factura", `Hola ${p}, con gusto. ¿Me confirmas el RUT y la razón social para emitir la factura?`],
  ] as const;
  const opciones: (readonly [string, string])[] = [...(ficha?.boleta ? ([["Boleta del mes", `Hola ${p}, tu boleta de ${mesDe(ficha.boleta.periodo)} es de ${clp(ficha.boleta.monto)} y vence el ${diaMes(ficha.boleta.vence)}.`]] as const) : []), ...plantillas];

  // El chat por días, con una línea cuando la IA pasa la conversación a una persona.
  type Fila = { tipo: "dia"; clave: string; etiqueta: string } | { tipo: "msg"; m: MensajeChat; primero: boolean } | { tipo: "pase"; clave: string; texto: string } | { tipo: "nota"; n: NotaConv };
  const filas: Fila[] = [];
  let diaPrevio = "";
  let remitentePrevio = "";
  // Mensajes y notas internas, en el orden en que pasaron.
  const lineaDeTiempo = [...mensajes.map((m) => ({ at: +new Date(m.createdAt), m, n: null as NotaConv | null })), ...notas.map((n) => ({ at: +new Date(n.createdAt), m: null as MensajeChat | null, n }))].sort((a, b) => a.at - b.at);
  for (const { m, n, at } of lineaDeTiempo) {
    const f = new Date(at);
    const d = DIA.format(f);
    if (d !== diaPrevio) {
      filas.push({ tipo: "dia", clave: `d-${d}`, etiqueta: etiquetaDia(d) });
      diaPrevio = d;
      remitentePrevio = "";
    }
    if (!m) {
      filas.push({ tipo: "nota", n: n! });
      remitentePrevio = "";
      continue;
    }
    filas.push({ tipo: "msg", m, primero: remitentePrevio !== m.remitente });
    remitentePrevio = m.remitente;
    if (m.remitente === "IA" && m.requiereHumano) {
      filas.push({ tipo: "pase", clave: `p-${m.id}`, texto: `La IA pasó la conversación a un administrador · ${HORA.format(f)}` });
      remitentePrevio = "";
    }
  }

  return (
    <>
      <div className="flex h-16 flex-none items-center gap-3 border-b border-[#f0eef8] bg-white px-4 sm:px-5">
        <Button variant="ghost" size="icon" aria-label="Volver a las conversaciones" onClick={onVolver} className="-ml-1 size-9 shrink-0 rounded-full lg:hidden">
          <ArrowLeft />
        </Button>
        <span className="hidden sm:flex">
          <Avatar nombre={nombre} id={socioId} canal={socio.canal} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-[#1f1d33]">{nombre}</p>
          {otroEscribe ? (
            <p className="mt-0.5 text-[12.5px] font-medium text-[#0A7A52]">escribiendo…</p>
          ) : (
            <p className="mt-0.5 flex items-center gap-2 truncate text-[12.5px] text-[#8f8bab]">
              {socio.numeroCliente ? `N° ${socio.numeroCliente}` : null}
              {socio.deuda > 0 ? (
                <span className="rounded-full bg-[#fff3e0] px-2 py-px text-[11.5px] font-semibold text-[#8A4B00]">Debe {clp(socio.deuda)}</span>
              ) : (
                <span className="rounded-full bg-[#e6f6ef] px-2 py-px text-[11.5px] font-semibold text-[#075A3C]">Al día</span>
              )}
              {socio.resuelta ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f1f0f6] px-2 py-px text-[11.5px] font-semibold text-[#5B5970]">
                  <Check className="size-3" aria-hidden />
                  Resuelta
                </span>
              ) : null}
            </p>
          )}
        </div>
        {iaActiva && (
          <div role="radiogroup" aria-label="Quién responde" title="Quién responde solo en esta conversación" className="hidden h-9 items-center gap-0.5 rounded-full bg-[#f4f3fa] p-0.5 sm:flex">
            {(
              [
                [true, "IA", Sparkles],
                [false, "Yo", Hand],
              ] as const
            ).map(([v, t, I]) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={conIa === v}
                onClick={() => conIa !== v && alternarIa(v)}
                className={cn("inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold", conIa === v ? "bg-white text-[#1f1d33] shadow-[0_1px_3px_rgb(29_15_134/0.12)]" : "text-[#7d7a9c] hover:text-[#2a2745]")}
              >
                <I className="size-3.5" aria-hidden />
                {t}
              </button>
            ))}
          </div>
        )}
        <Button variant="ghost" size="icon" aria-label="Buscar en la conversación" title="Buscar mensajes" aria-pressed={buscando} onClick={() => (buscando ? cerrarBusqueda() : setBuscando(true))} className={cn("size-9 shrink-0 rounded-full text-[#6f6b8f]", buscando && "bg-[#f1eefe] text-[#3A0CE3]")}>
          <Search className="size-[18px]" />
        </Button>
        <Button variant="ghost" size="icon" aria-label="Mostrar u ocultar la ficha del socio" title="Ficha del socio" aria-pressed={fichaVisible} onClick={onFicha} className={cn("size-9 shrink-0 rounded-full text-[#6f6b8f]", fichaVisible && "bg-[#f1eefe] text-[#3A0CE3]")}>
          <Info className="size-[18px]" />
        </Button>
        {socio.necesitaHumano ? (
          <Button type="button" size="sm" onClick={onResolver} className="ml-1 h-9 shrink-0 gap-1.5 rounded-full px-3.5 text-[13px] font-semibold shadow-[0_6px_14px_-8px_rgb(58_12_227/0.8)]">
            <Check className="size-4" />
            <span className="hidden sm:inline">Resolver</span>
          </Button>
        ) : null}
      </div>

      {buscando && (
        <div className="flex-none border-b border-[#f0eef8] bg-white px-4 py-2.5 sm:px-5">
          <div className="relative flex h-10 items-center gap-1 rounded-full border border-[#e6e4f1] bg-[#fafaff] pr-1.5 pl-3.5">
            <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              aria-label="Buscar en esta conversación"
              value={qm}
              onChange={(e) => {
                setQm(e.target.value);
                setPos(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  mover(e.shiftKey ? -1 : 1);
                }
                if (e.key === "Escape") cerrarBusqueda();
              }}
              placeholder="Buscar en esta conversación"
              className="min-w-0 flex-1 bg-transparent px-1.5 text-[14px] outline-none placeholder:text-[#9A98AB]"
            />
            {consulta && <span className="shrink-0 px-1.5 text-[12.5px] font-medium text-[#8f8bab] tabular-nums">{hallados.length ? `${Math.min(pos, hallados.length - 1) + 1} de ${hallados.length}` : "Sin resultados"}</span>}
            <Button type="button" variant="ghost" size="icon" onClick={() => mover(-1)} disabled={!hallados.length} aria-label="Anterior" className="size-7 rounded-full">
              <ChevronUp className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={() => mover(1)} disabled={!hallados.length} aria-label="Siguiente" className="size-7 rounded-full">
              <ChevronDown className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" onClick={cerrarBusqueda} aria-label="Cerrar búsqueda" className="size-7 rounded-full">
              <X className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {iaActiva && (
        <div className={cn("flex items-center gap-2 border-b px-4 py-2 text-xs sm:hidden", conIa ? "border-[#E8E2FD] bg-[#F7F5FF] text-[#3B2A9A]" : "border-[#F6E3C4] bg-[#FFF8EC] text-[#7A4A00]")}>
          {conIa ? <Bot className="size-4 shrink-0" aria-hidden /> : <Hand className="size-4 shrink-0" aria-hidden />}
          <span className="min-w-0 flex-1">{conIa ? "Responde la IA" : "Respondes tú"}</span>
          <Switch size="sm" checked={conIa} onCheckedChange={alternarIa} aria-label="Respuestas automáticas de la IA" />
        </div>
      )}

      <div ref={cajaMensajes} className="min-h-0 flex-1 overflow-y-auto bg-[#fbfbfe] px-4 py-6 sm:px-8">
        {cargando ? (
          <div className="flex h-full items-center justify-center text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : mensajes.length === 0 && notas.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-[#8A8799]">
            <MessageCircle className="size-6" />
            <span className="text-[0.85rem]">Sin mensajes todavía</span>
          </div>
        ) : (
          <ul className="mx-auto max-w-[820px]">
            {filas.map((f) =>
              f.tipo === "dia" ? (
                <li key={f.clave} className="my-3 flex justify-center">
                  <span className="rounded-full bg-white px-3 py-1 text-[11.5px] font-medium text-[#8f8bab] shadow-[0_0_0_1px_#efedf8]">{f.etiqueta}</span>
                </li>
              ) : f.tipo === "nota" ? (
                <li key={f.n.id} className="group mt-4 flex justify-end">
                  <div className="w-full max-w-[min(78%,560px)] rounded-[16px] border border-[#f1dfb5] bg-[#fffaee] px-4 py-3">
                    <p className="mb-1 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#a8700a]">
                      <StickyNote className="size-3.5" aria-hidden />
                      Nota interna · {f.n.autor} · {HORA.format(new Date(f.n.createdAt))}
                      {f.n.mia ? (
                        <button
                          type="button"
                          aria-label="Eliminar nota"
                          onClick={() => {
                            const id = f.n.id;
                            setNotas((prev) => prev.filter((x) => x.id !== id));
                            void eliminarNota(socioId, id).then((ok) => !ok && toast.error("No pudimos eliminar la nota."));
                          }}
                          className="ml-auto rounded-full p-1 text-[#a8700a] opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-100"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      ) : null}
                    </p>
                    <p className="text-[14px] leading-relaxed whitespace-pre-line text-[#4a3d1c]">{f.n.texto}</p>
                  </div>
                </li>
              ) : f.tipo === "pase" ? (
                <li key={f.clave} className="my-3 flex justify-center">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1f2] px-3 py-1 text-[12px] font-medium text-[#c0283f]">
                    <CircleAlert className="size-3.5" aria-hidden />
                    {f.texto}
                  </span>
                </li>
              ) : (
                <Burbuja
                  key={f.m.id}
                  m={f.m}
                  primero={f.primero}
                  q={consulta}
                  foco={f.m.id === enfocado}
                  atenuar={!!consulta && !hallados.includes(f.m.id)}
                  registrarPago={`/panel/pagos?registrar=${encodeURIComponent(socioId)}`}
                  avisar={f.m.id === ultimoSinEntregar ? { enviar: avisarSocio, enviando: avisando } : undefined}
                  acciones={
                    f.m.remitente === "DIRECTIVA" ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <button type="button" aria-label="Opciones del mensaje" className="flex size-6 items-center justify-center rounded-full bg-white text-[#5B5970] shadow-sm hover:text-[#15132B]">
                              <ChevronDown className="size-4" />
                            </button>
                          }
                        />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => empezarEdicion(f.m)}>
                            <Pencil />
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setEliminando(f.m)}>
                            <Trash2 />
                            Eliminar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : undefined
                  }
                />
              )
            )}
          </ul>
        )}
        {otroEscribe && (
          <div className="mt-3">
            <IndicadorEscribiendo />
          </div>
        )}
        <div ref={finRef} />
      </div>

      <div className="flex-none border-t border-[#f0eef8] bg-white px-4 pt-2.5 pb-3.5 sm:px-5">
        {avisoIa && (
          <div className="mb-2.5 flex items-start gap-2 rounded-xl bg-[#FFF6E8] px-3 py-2 text-[13px] text-[#6B4300]">
            <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>{avisoIa}</span>
          </div>
        )}
        {editando && (
          <div className="mb-2.5 flex items-center gap-2 rounded-xl bg-[#F4F3F9] px-3 py-2 text-[13px] text-[#3F3C55]">
            <Pencil className="size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 truncate">Editando: {editando.contenido}</span>
            <button type="button" onClick={cancelarEdicion} aria-label="Cancelar edición" className="rounded-full p-1 hover:bg-black/5">
              <X className="size-4" />
            </button>
          </div>
        )}
        {sinChat && !modoNota && <p className={cn("mb-2 text-xs", GRIS)}>El mensaje se abre en WhatsApp.</p>}
        {archivo && !editando && (
          <div className="mb-2">
            <ArchivoPorEnviar archivo={archivo} onQuitar={() => setArchivo(null)} />
          </div>
        )}
        {!conIa && sugerenciaVista && !entrada && !editando && !modoNota ? (
          <div className="mb-2 flex items-center gap-2.5 rounded-full bg-[#f7f5ff] py-1 pr-1 pl-3.5">
            <Sparkles className="size-4 flex-none text-[#3A0CE3]" aria-hidden />
            <p className="min-w-0 flex-1 truncate text-[13.5px] text-[#45415f]" title={sugerencia}>
              {sugerencia}
            </p>
            <Button type="button" size="sm" variant="ghost" onClick={() => poner(sugerencia)} className="h-7 rounded-full px-3 text-[12.5px] font-semibold text-[#3A0CE3] hover:bg-white">
              Usar
            </Button>
            <button type="button" onClick={() => setSugerenciaVista(false)} aria-label="Descartar sugerencia" className="grid size-7 place-items-center rounded-full text-[#a19eba] hover:bg-white hover:text-[#45415f]">
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
          className={cn("rounded-[16px] border transition-[border-color,box-shadow] focus-within:shadow-[0_0_0_4px_rgb(58_12_227/0.08)]", modoNota ? "border-[#f1d9a6] bg-[#fffbf2] focus-within:border-[#e2b75a]" : "border-[#e6e4f1] bg-white focus-within:border-[#3A0CE3]/50")}
        >
          <input
            ref={campoArchivo}
            type="file"
            accept={ADJUNTO_ACEPTA}
            hidden
            onChange={(e) => {
              const elegido = archivoElegido(e.currentTarget);
              if (elegido) setArchivo(elegido);
            }}
          />
          <textarea
            ref={cajaRef}
            aria-label="Mensaje"
            rows={1}
            value={entrada}
            maxLength={1000}
            onChange={(e) => {
              setEntrada(e.target.value);
              if (e.target.value.trim()) alTeclear();
              else alDejarDeEscribir();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                enviar();
              }
            }}
            placeholder={editando ? "Corrige tu mensaje" : modoNota ? "Nota interna, el socio no la ve…" : `Escribe a ${p}…`}
            className="block max-h-40 min-h-9 w-full resize-none overflow-y-auto bg-transparent px-4 pt-3 pb-1 text-[14.5px] text-[#1f1d33] [overflow-wrap:anywhere] outline-none placeholder:text-[#aeabc6]"
          />
          <div className="flex items-center gap-0.5 px-2 pb-2">
            <Button type="button" variant="ghost" size="icon" aria-label="Adjuntar" title="Adjuntar" disabled={sinChat || !!editando || enviando || modoNota} onClick={() => campoArchivo.current?.click()} className="size-9 shrink-0 rounded-full text-[#8a87a6] hover:text-[#3A0CE3]">
              <Paperclip className="size-[18px]" />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Enviar link de pago" title="Link de pago" onClick={() => poner(textoLinkPago(socio, ficha))} className="size-9 shrink-0 rounded-full text-[#8a87a6] hover:text-[#3A0CE3]">
              <CreditCard className="size-[18px]" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button type="button" variant="ghost" size="icon" aria-label="Plantillas" title="Respuestas rápidas" className="size-9 shrink-0 rounded-full text-[#8a87a6] hover:text-[#3A0CE3]">
                    <Zap className="size-[18px]" />
                  </Button>
                }
              />
              <DropdownMenuContent align="start" side="top">
                {opciones.map(([t, texto]) => (
                  <DropdownMenuItem key={t} onClick={() => poner(texto)}>
                    {t}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button type="button" variant="ghost" size="icon" aria-label={modoNota ? "Volver a mensaje" : "Nota interna"} title={modoNota ? "Volver a mensaje" : "Nota interna"} aria-pressed={modoNota} disabled={!!editando} onClick={() => setModoNota((v) => !v)} className={cn("size-9 shrink-0 rounded-full text-[#8a87a6] hover:text-[#3A0CE3]", modoNota && "bg-[#fdf1d8] text-[#a8700a] hover:bg-[#fdf1d8] hover:text-[#a8700a]")}>
              <StickyNote className="size-[18px]" />
            </Button>
            <Button type="submit" size="icon" aria-label={modoNota ? "Guardar nota" : "Enviar"} disabled={enviando || (!entrada.trim() && (!archivo || !!editando))} className={cn("ml-2 size-9 shrink-0 rounded-full shadow-[0_6px_14px_-8px_rgb(58_12_227/0.8)] disabled:opacity-35", modoNota && "bg-[#c98a12] hover:bg-[#b57a0c]")}>
              {enviando && archivo ? <Loader2 className="size-4 animate-spin" /> : <SendHorizontal className="size-4" />}
            </Button>
          </div>
        </form>
      </div>

      <Dialog open={!!eliminando} onOpenChange={(v) => !v && setEliminando(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>¿Eliminar este mensaje?</DialogTitle>
            <DialogDescription>Desaparece también de la conversación del socio. No se puede deshacer.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEliminando(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={confirmarEliminar}>
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** La ficha del socio al lado de su conversación: lo que debe, su última boleta, su consumo y lo último que le pasó. */
function ResumenIa({ resumen, resumiendo, onResumir }: { resumen: ResumenConv | null | undefined; resumiendo: boolean; onResumir: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    if (!resumen) return;
    try {
      await navigator.clipboard.writeText(resumen.resumen);
    } catch {}
    setCopiado(true);
    window.setTimeout(() => setCopiado(false), 1500);
  };
  return (
    <section aria-label="Resumen de la IA" className="relative overflow-hidden rounded-[16px] border border-[#ebe7fb] bg-white shadow-[0_1px_2px_rgb(29_15_134/0.04)]">
      <span aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-[linear-gradient(90deg,#22078F_0%,#3A0CE3_38%,#2B5BF5_78%,#3B82F6_100%)]" />
      <header className="flex items-center gap-2.5 px-4 pt-4">
        <span className="grid size-7 flex-none place-items-center rounded-[9px] bg-[linear-gradient(90deg,#22078F_0%,#3A0CE3_38%,#2B5BF5_78%,#3B82F6_100%)] text-white">
          <Sparkles className="size-3.5" />
        </span>
        <p className="text-[13.5px] font-semibold text-[#1f1d33]">Resumen IA</p>
        <div className="ml-auto flex items-center">
          {resumen ? (
            <Button type="button" variant="ghost" size="icon" onClick={copiar} aria-label="Copiar resumen" title={copiado ? "Copiado" : "Copiar"} className="size-7 rounded-full text-[#a19eba] hover:text-[#3A0CE3]">
              {copiado ? <Check className="size-3.5 text-[#1b8a55]" /> : <Copy className="size-3.5" />}
            </Button>
          ) : null}
          {resumen ? (
            <Button type="button" variant="ghost" size="icon" onClick={onResumir} disabled={resumiendo} aria-label="Actualizar resumen" title="Actualizar" className="size-7 rounded-full text-[#a19eba] hover:text-[#3A0CE3]">
              <RefreshCw className={cn("size-3.5", resumiendo && "animate-spin")} />
            </Button>
          ) : null}
        </div>
      </header>
      {resumen ? (
        <>
          <p className={cn("px-4 pt-2.5 pb-4 text-[13.5px] leading-[1.65] text-[#45415f] transition-opacity", resumiendo && "opacity-40")}>{resumen.resumen}</p>
          {resumen.temas.length > 0 ? (
            <div className="flex items-center justify-between gap-3 border-t border-[#f2f0fa] bg-[#fbfaff] px-4 py-3 text-[12.5px]">
              <span className="text-[#8f8bab]">Tema</span>
              <span className="flex flex-wrap justify-end gap-1">
                {resumen.temas.map((t) => (
                  <span key={t} className="rounded-full border border-[#e6e4f1] bg-white px-2 py-0.5 text-[11.5px] font-medium text-[#5f5a85]">
                    {t}
                  </span>
                ))}
              </span>
            </div>
          ) : null}
        </>
      ) : (
        <div className="px-4 pt-3 pb-4">
          <Button type="button" variant="outline" size="sm" onClick={onResumir} disabled={resumiendo} className="h-9 w-full rounded-full border-[#e6e4f1] text-[13px] font-semibold text-[#2a2745]">
            {resumiendo ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5 text-[#3A0CE3]" />}
            Resumir conversación
          </Button>
        </div>
      )}
    </section>
  );
}

function Ficha({ socio, ficha, resumen, resumiendo, onResumir, onLinkPago, onCerrar }: { socio: ConversacionResumen; ficha: FichaSocio | null | undefined; resumen: ResumenConv | null | undefined; resumiendo: boolean; onResumir: () => void; onLinkPago: () => void; onCerrar?: () => void }) {
  const consumo = ficha?.consumo ?? [];
  const max = Math.max(1, ...consumo.map((c) => c.m3));
  const COLOR = { morado: "bg-[#6B46F5]", azul: "bg-[#0B8BD3]", verde: "bg-[#2FB386]" } as const;
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 flex-none items-center justify-between border-b border-[#f0eef8] px-5">
        <p className="text-[15px] font-semibold text-[#1f1d33]">Ficha del socio</p>
        {onCerrar ? (
          <Button variant="ghost" size="icon" aria-label="Cerrar" onClick={onCerrar} className="size-8 rounded-full text-[#a19eba]">
            <X />
          </Button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 divide-y divide-[#f0eef8] overflow-y-auto">
        <section className="flex flex-col items-center px-5 py-5 text-center">
          <Avatar nombre={socio.nombre} id={socio.socioId} grande />
          <p className="mt-2 font-semibold">{socio.nombre}</p>
          <p className={cn("text-xs", GRIS)}>{datosDelSocio(socio) || "Sin RUT ni número de cliente"}</p>
          {socio.telefono ? (
            <p className={cn("mt-0.5 inline-flex items-center gap-1 text-xs", GRIS)}>
              <Phone className="size-3" aria-hidden />
              {formatearTelefono(socio.telefono)}
            </p>
          ) : null}
          <Link href="/panel/socios" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-3 h-9 rounded-full border-[#e6e4f1] px-4 text-[13px] font-semibold text-[#2a2745]")}>
            Ver ficha completa
          </Link>
        </section>

        <section className="px-5 py-4">
          <ResumenIa resumen={resumen} resumiendo={resumiendo} onResumir={onResumir} />
        </section>

        <section className="px-5 py-4">
          <div className={cn("rounded-[16px] px-4 py-3.5", socio.deuda ? "bg-[#FDF3F3]" : "bg-[#F3FBF7]")}>
            <p className={cn("text-xs", socio.deuda ? "text-[#A32020]" : "text-[#0A7A52]")}>{socio.deuda ? "Saldo pendiente" : "Al día"}</p>
            <p className="mt-0.5 text-[22px] font-semibold tabular-nums">{clp(socio.deuda)}</p>
            {socio.deuda ? (
              <Button size="sm" onClick={onLinkPago} className="mt-2.5 h-9 w-full rounded-full text-[13px] font-semibold shadow-[0_6px_14px_-8px_rgb(58_12_227/0.8)]">
                <CreditCard className="size-3.5" />
                Enviar link de pago
              </Button>
            ) : null}
          </div>
          {ficha === undefined ? (
            <p className={cn("mt-3 flex items-center gap-2 text-[13px]", GRIS)}>
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              Cargando la ficha…
            </p>
          ) : ficha?.boleta ? (
            <dl className="mt-3 flex flex-col gap-2 text-[13px]">
              <div className="flex justify-between">
                <dt className={GRIS}>Última boleta</dt>
                <dd className="font-medium capitalize">
                  {mesDe(ficha.boleta.periodo)} {ficha.boleta.periodo.slice(0, 4)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className={GRIS}>Monto</dt>
                <dd className="font-medium tabular-nums">{clp(ficha.boleta.monto)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className={GRIS}>Vence</dt>
                <dd className="font-medium tabular-nums">{diaMes(ficha.boleta.vence)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className={GRIS}>Estado</dt>
                <dd className={cn("font-semibold", ficha.boleta.estado === "Pagada" ? "text-[#075A3C]" : ficha.boleta.estado === "Vencida" ? "text-[#A32020]" : "text-[#8A4B00]")}>{ficha.boleta.estado}</dd>
              </div>
            </dl>
          ) : (
            <p className={cn("mt-3 text-[13px]", GRIS)}>Todavía no tiene boletas.</p>
          )}
        </section>

        {consumo.length > 0 && (
          <section className="px-5 py-4">
            <div className="flex items-baseline justify-between">
              <p className="text-[12px] font-semibold text-[#a09cb8]">Consumo</p>
              <p className={cn("text-xs", GRIS)}>últimos {consumo.length} meses</p>
            </div>
            <div className="mt-3 flex h-16 items-end gap-1.5" role="img" aria-label={`Consumo: ${consumo.map((c) => c.m3).join(", ")} m³`}>
              {consumo.map((c, i) => (
                <span key={c.periodo} className={cn("flex-1 rounded-t", i === consumo.length - 1 ? "bg-[#0B8BD3]" : "bg-[#CDE9FA]")} style={{ height: `${Math.max((c.m3 / max) * 100, 4)}%` }} />
              ))}
            </div>
            <div className={cn("mt-1 flex justify-between text-[10px]", GRIS)}>
              <span>{corto(consumo[0].periodo)}</span>
              <span>
                {corto(consumo[consumo.length - 1].periodo)} · {consumo[consumo.length - 1].m3} m³
              </span>
            </div>
          </section>
        )}

        {ficha && ficha.actividad.length > 0 && (
          <section className="px-5 py-4">
            <p className="text-[12px] font-semibold text-[#a09cb8]">Actividad reciente</p>
            <ol className="relative mt-3 flex flex-col gap-3.5 before:absolute before:top-1 before:bottom-1 before:left-[5px] before:w-px before:bg-[#ECEAF4]">
              {ficha.actividad.map((a) => (
                <li key={a.titulo} className="relative flex gap-3">
                  <span aria-hidden className={cn("relative mt-1 size-[11px] shrink-0 rounded-full ring-[3px] ring-white", COLOR[a.color])} />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium">{a.titulo}</span>
                    <span className={cn("block text-xs", GRIS)}>{a.detalle}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        )}

      </div>
    </div>
  );
}
