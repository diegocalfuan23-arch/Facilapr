"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { ChevronRight, Loader2, MessageCircle, Paperclip, Send, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import {
  enviarAdjuntoSocio,
  enviarMensajeSocio,
  marcarLeidoSocio,
} from "@/app/socio/[slug]/chat-actions";
import { escucharChat } from "@/lib/chat/cliente";
import type { MensajeChat } from "@/lib/chat-socio";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { LogoComite } from "@/components/socio/logo-comite";
import { BORDE, SUAVE, TENUE } from "@/components/socio/piezas";
import { IndicadorEscribiendo } from "@/components/chat/burbuja";
import { useEscribiendo } from "@/components/chat/use-escribiendo";
import { AdjuntoMensaje, ArchivoPorEnviar, archivoElegido, textoDelMensaje } from "@/components/chat/adjunto";
import { ADJUNTO_ACEPTA } from "@/lib/adjuntos-comun";

/**
 * Chat directo con la directiva del comité — canal separado del asistente
 * de IA (AsistenteSocio): acá responde una persona, no un modelo, y puede
 * tardar. Reemplaza al bot de WhatsApp que se eliminó del producto.
 */
/** Hay algo nuevo que mostrar: mensajes nuevos o mensajes que pasaron a leídos. */
function cambio(a: MensajeChat[], b: MensajeChat[]) {
  const marcas = (l: MensajeChat[]) =>
    l.filter((m) => m.leido).length * 1000 + l.filter((m) => m.editado).length;
  return a.length !== b.length || marcas(a) !== marcas(b);
}

/** Agrega un mensaje solo si no está ya (el eco en vivo y la respuesta del envío pueden coincidir). */
function agregarSinRepetir(lista: MensajeChat[], m: MensajeChat) {
  return lista.some((x) => x.id === m.id) ? lista : [...lista, m];
}

const EVENTO_ABRIR = "facilapr:abrir-chat";
/** Abre el chat desde otra parte del portal, con el mensaje que se acaba de mandar. */
export const abrirChat = (mensaje: MensajeChat) => window.dispatchEvent(new CustomEvent<MensajeChat>(EVENTO_ABRIR, { detail: mensaje }));

export function ChatComite({
  socioId,
  slug,
  nombreApr,
  logo,
}: {
  socioId: string;
  slug: string;
  nombreApr: string;
  logo: string | null;
}) {
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState<MensajeChat[]>([]);
  const [cargando, setCargando] = useState(true);
  const [entrada, setEntrada] = useState("");
  const [enviando, iniciarEnvio] = useTransition();
  const [sinLeer, setSinLeer] = useState(0);
  const [archivo, setArchivo] = useState<File | null>(null);
  const finRef = useRef<HTMLDivElement>(null);
  const campoArchivo = useRef<HTMLInputElement>(null);
  const abiertoRef = useRef(abierto);
  const {
    otroEscribe,
    alEscribirElOtro,
    conectar,
    alTeclear,
    alDejarDeEscribir,
  } = useEscribiendo();

  useEffect(() => {
    fetch("/api/socio/chat/mensajes")
      .then((r) => (r.ok ? r.json() : []))
      .then((data: unknown) =>
        setMensajes(Array.isArray(data) ? (data as MensajeChat[]) : []),
      )
      .catch(() => setMensajes([]))
      .finally(() => setCargando(false));

    const detener = escucharChat<MensajeChat>(
      socioId,
      (mensaje) => {
        setMensajes((prev) => agregarSinRepetir(prev, mensaje));
        if (mensaje.remitente !== "SOCIO") {
          alEscribirElOtro(false);
          setSinLeer((n) => (abiertoRef.current ? 0 : n + 1));
          if (abiertoRef.current) marcarLeidoSocio(slug);
        }
      },
      { de: "SOCIO", alEscribir: alEscribirElOtro },
    );
    conectar(detener.avisarEscribiendo);

    // Respaldo: si la conexión en vivo no avisa, se revisa el historial cada
    // pocos segundos mientras la pestaña está a la vista.
    const revisar = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/socio/chat/mensajes")
        .then((r) => (r.ok ? r.json() : null))
        .then((data: unknown) => {
          if (Array.isArray(data)) {
            setMensajes((prev) =>
              cambio(prev, data as MensajeChat[])
                ? (data as MensajeChat[])
                : prev,
            );
          }
        })
        .catch(() => undefined);
    }, 5_000);

    return () => {
      conectar(null);
      detener();
      window.clearInterval(revisar);
    };
  }, [socioId, slug, alEscribirElOtro, conectar]);

  useEffect(() => {
    abiertoRef.current = abierto;
  }, [abierto]);

  useEffect(() => {
    const abrir = (e: Event) => {
      setMensajes((prev) => agregarSinRepetir(prev, (e as CustomEvent<MensajeChat>).detail));
      setAbierto(true);
      setSinLeer(0);
    };
    window.addEventListener(EVENTO_ABRIR, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR, abrir);
  }, []);

  /** Abre o cierra el chat; al abrirlo, lo que había sin leer queda leído. */
  function alternar() {
    const abrir = !abierto;
    setAbierto(abrir);
    abiertoRef.current = abrir;
    if (abrir) {
      setSinLeer(0);
      marcarLeidoSocio(slug);
    }
  }

  useEffect(() => {
    if (abierto) finRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensajes, abierto, otroEscribe]);

  function enviar(atajo?: string) {
    const texto = (atajo ?? entrada).trim();
    // Un atajo se envía solo, sin el archivo que esté puesto.
    const adjunto = atajo ? null : archivo;
    if ((!texto && !adjunto) || enviando) return;
    if (adjunto) {
      alDejarDeEscribir();
      iniciarEnvio(async () => {
        const datos = new FormData();
        datos.set("archivo", adjunto);
        datos.set("texto", texto);
        const r = await enviarAdjuntoSocio(slug, datos).catch(() => ({ ok: false as const, error: "No se pudo enviar el archivo." }));
        if (!r.ok) {
          toast.error(r.error);
          return;
        }
        setArchivo(null);
        setEntrada("");
        setMensajes((prev) => agregarSinRepetir(prev, r.mensaje));
      });
      return;
    }
    setEntrada("");
    alDejarDeEscribir();
    iniciarEnvio(async () => {
      const r = await enviarMensajeSocio(slug, texto);
      // El mensaje propio se ve de inmediato; si luego llega el eco en vivo, no se repite.
      if (r.ok) setMensajes((prev) => agregarSinRepetir(prev, r.mensaje));
    });
  }

  // Con el chat vacío se ofrecen preguntas frecuentes: tocar una la envía tal cual.
  const ATAJOS = ["¿Cuánto debo?", "¿Cuál fue mi consumo?", "¿Hay cortes programados?", "Hablar con la directiva"];

  return (
    <>
      {abierto && (
        <div
          role="dialog"
          aria-label="Chat con el comité"
          className={cn(
            "fixed inset-x-3 bottom-[76px] z-40 flex h-[min(540px,calc(100dvh-100px))] animate-in flex-col overflow-hidden rounded-[14px] border bg-white shadow-[0_20px_50px_-12px_rgb(17_12_46/0.25)] fade-in slide-in-from-bottom-2 sm:inset-x-auto sm:right-6 sm:w-[372px] lg:bottom-[84px]",
            BORDE
          )}
        >
          <div className={cn("flex flex-none items-center gap-3 border-b px-4 py-3", BORDE)}>
            <LogoComite nombre={nombreApr} logo={logo} className="size-9" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{nombreApr}</span>
              <span className={cn("flex items-center gap-1.5 text-[11.5px]", TENUE)}>
                <span aria-hidden className="size-1.5 rounded-full bg-[#1faa63]" />
                {otroEscribe ? "Escribiendo…" : "Responde el comité"}
              </span>
            </span>
            <Button variant="ghost" size="icon" aria-label="Cerrar chat" onClick={alternar} className={cn("size-8 rounded-lg", SUAVE)}>
              <X className="size-4" />
            </Button>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#fafafc] px-4 py-4">
            {cargando ? (
              <div className={cn("grid h-full place-items-center", SUAVE)}>
                <Loader2 className="size-5 animate-spin" />
              </div>
            ) : (
              <>
                {mensajes.length === 0 && (
                  <>
                    <p className={cn("w-fit max-w-[85%] rounded-xl rounded-bl-sm border bg-white px-3.5 py-2.5 text-[13.5px] leading-snug", BORDE)}>Hola, ¿en qué te ayudamos?</p>
                    <div className={cn("overflow-hidden rounded-xl border bg-white", BORDE)}>
                      {ATAJOS.map((a) => (
                        <button key={a} type="button" disabled={enviando} onClick={() => enviar(a)} className="flex w-full items-center justify-between border-b border-[#f0eff5] px-3.5 py-2.5 text-left text-[13px] font-medium outline-none last:border-0 hover:bg-[#f8f7fd] focus-visible:bg-[#f8f7fd] disabled:opacity-60">
                          {a}
                          <ChevronRight className={cn("size-4", SUAVE)} />
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {mensajes.map((m) => {
                  const mio = m.remitente === "SOCIO";
                  const texto = textoDelMensaje(m);
                  return (
                    <div key={m.id} className={cn("flex flex-col", mio ? "items-end" : "items-start")}>
                      <div className={cn("max-w-[85%] rounded-xl px-3.5 py-2.5 text-[13.5px] leading-snug", mio ? "rounded-br-sm bg-primary text-white" : cn("rounded-bl-sm border bg-white", BORDE))}>
                        {m.adjunto && <AdjuntoMensaje adjunto={m.adjunto} oscuro={mio} />}
                        {texto && <p className="break-words whitespace-pre-line">{texto}</p>}
                      </div>
                      <span className={cn("mt-1 flex items-center gap-1 px-1 text-[10.5px]", SUAVE)}>
                        {m.remitente === "IA" && <Sparkles className="size-3" aria-hidden />}
                        {mio ? "" : m.remitente === "IA" ? "Asistente · " : "Comité · "}
                        {m.editado ? "editado · " : ""}
                        {new Date(m.createdAt).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago" })}
                      </span>
                    </div>
                  );
                })}
                {otroEscribe && <IndicadorEscribiendo />}
              </>
            )}
            <div ref={finRef} />
          </div>

          {archivo && (
            <div className={cn("flex-none border-t bg-white px-3 pt-3", BORDE)}>
              <ArchivoPorEnviar archivo={archivo} onQuitar={() => setArchivo(null)} />
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              enviar();
            }}
            className={cn("flex flex-none items-center gap-2 border-t bg-white p-3", BORDE)}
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
            <div className="flex h-10 min-w-0 flex-1 items-center rounded-lg border border-[#e4e2f2] bg-white pl-1.5 transition-[border-color,box-shadow] focus-within:border-primary/70 focus-within:shadow-[0_0_0_4px_rgb(54_7_243/0.10)]">
              <button type="button" aria-label="Adjuntar" disabled={enviando} onClick={() => campoArchivo.current?.click()} className={cn("grid size-7 flex-none place-items-center rounded-md outline-none hover:bg-[#f4f3f8] focus-visible:bg-[#f4f3f8]", SUAVE)}>
                <Paperclip className="size-4" />
              </button>
              <input
                aria-label="Mensaje"
                value={entrada}
                maxLength={1000}
                onChange={(e) => {
                  setEntrada(e.target.value);
                  if (e.target.value.trim()) alTeclear();
                  else alDejarDeEscribir();
                }}
                placeholder="Escribe tu consulta"
                className="h-full min-w-0 flex-1 bg-transparent px-2 text-[13.5px] outline-none placeholder:text-[#aeabc6] max-sm:text-[16px]"
              />
            </div>
            <Button type="submit" size="icon" aria-label="Enviar" disabled={enviando || (!entrada.trim() && !archivo)} className="size-10 rounded-lg">
              {enviando && archivo ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            </Button>
          </form>
        </div>
      )}

      <Button
        onClick={alternar}
        aria-expanded={abierto}
        aria-label={abierto ? "Cerrar chat" : sinLeer > 0 ? `Escribir al comité, ${sinLeer} sin leer` : "Escribir al comité"}
        className={cn("fixed right-4 bottom-[76px] z-30 h-11 gap-2 rounded-full shadow-[0_8px_24px_-8px_rgb(58_12_227/0.5)] sm:right-6 lg:bottom-6", abierto ? "w-11 p-0 max-lg:hidden" : "px-4 max-sm:w-11 max-sm:px-0")}
      >
        {abierto ? <X className="size-5" /> : <MessageCircle className="size-5" />}
        {!abierto && <span className="text-[13.5px] font-semibold max-sm:hidden">Escríbenos</span>}
        {!abierto && sinLeer > 0 && <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#c8102e] px-1 text-[11px] font-bold ring-2 ring-white">{sinLeer}</span>}
      </Button>
    </>
  );
}
