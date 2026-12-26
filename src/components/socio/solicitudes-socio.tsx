"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, CircleAlert, ClipboardList, Eye, Gauge, ImagePlus, Loader2, MessageSquareWarning, Plus, Power, Scissors, Send, UserMinus, Wrench, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { enviarMensajeSocio } from "@/app/socio/[slug]/chat-actions";
import { crearSolicitudSocio } from "@/app/socio/[slug]/solicitudes-actions";
import { comprimir } from "@/components/panel/evidencia-dialog";
import { abrirChat } from "@/components/socio/chat-comite";
import { BORDE, Encabezado, Pastilla, SUAVE, TARJETA, TENUE, type Tono } from "@/components/socio/piezas";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { MAX_FOTO_BASE64, type TipoOrden } from "@/lib/ordenes";
import { cn } from "@/lib/utils";

export type EstadoSocio = "Recibida" | "En terreno" | "Resuelta" | "Rechazada" | "Cancelada";
export type OrdenSocio = {
  id: string;
  tipo: TipoOrden;
  detalle: string | null;
  estado: EstadoSocio;
  /** «23 dic». */
  fecha: string;
  /** El arranque, si la persona tiene más de uno. */
  arranque: string | null;
  eventos: { quien: "Tú" | "Comité" | "Operador"; texto: string; fecha: string | null }[];
};

export type ArranqueSocio = {
  id: string;
  nombre: string;
  direccion: string | null;
  /** Falso si el arranque está dado de baja. */
  activo: boolean;
};

const TIPOS: Record<TipoOrden, { texto: string; icono: LucideIcon; tono: string }> = {
  RECLAMO: { texto: "Reclamo", icono: MessageSquareWarning, tono: "bg-[#fff4e0] text-[#9a5b00]" },
  REPARACION: { texto: "Reparación", icono: Wrench, tono: "bg-[#e8f0fd] text-[#1f56a8]" },
  REPOSICION: { texto: "Reponer el servicio", icono: Power, tono: "bg-[#e5f7ee] text-[#0b7a46]" },
  REANUDACION: { texto: "Reanudar el servicio", icono: Power, tono: "bg-[#e5f7ee] text-[#0b7a46]" },
  BAJA: { texto: "Dar de baja", icono: UserMinus, tono: "bg-[#f3f2f7] text-[#55526f]" },
  CORTE: { texto: "Corte del servicio", icono: Scissors, tono: "bg-[#fdecef] text-[#b3122e]" },
  REVISION: { texto: "Revisión", icono: Eye, tono: "bg-[#e8f0fd] text-[#1f56a8]" },
  CAMBIO_MEDIDOR: { texto: "Cambio de medidor", icono: Gauge, tono: "bg-[#e8f0fd] text-[#1f56a8]" },
};

/** Lo que el socio puede pedir. Con `obligatorio`, hay que contar qué pasó. */
const OPCIONES: { tipo: TipoOrden; ayuda: string; placeholder: string; obligatorio?: boolean }[] = [
  { tipo: "RECLAMO", ayuda: "Un cobro, una boleta o el servicio.", placeholder: "Qué no está bien", obligatorio: true },
  { tipo: "REPARACION", ayuda: "Fuga, medidor dañado o sin agua.", placeholder: "Qué pasa y dónde", obligatorio: true },
  { tipo: "REPOSICION", ayuda: "Si te cortaron y ya pagaste.", placeholder: "Cuándo y cómo pagaste" },
  { tipo: "REANUDACION", ayuda: "Volver a tener agua en este arranque.", placeholder: "Desde cuándo lo necesitas" },
  { tipo: "BAJA", ayuda: "Dejar de tener este arranque.", placeholder: "Motivo de la baja" },
];

const TONO_ESTADO: Record<EstadoSocio, Tono> = { Recibida: "muted", "En terreno": "warning", Resuelta: "success", Rechazada: "danger", Cancelada: "muted" };
const enCurso = (o: OrdenSocio) => o.estado === "Recibida" || o.estado === "En terreno";

function IconoTipo({ tipo, className }: { tipo: TipoOrden; className?: string }) {
  const T = TIPOS[tipo];
  return (
    <span aria-hidden className={cn("grid size-9 flex-none place-items-center rounded-lg", T.tono, className)}>
      <T.icono className="size-[17px]" />
    </span>
  );
}

/** Reclamos, reparaciones, reposición y baja del servicio, con su estado y lo que respondió el comité. */
export function SolicitudesSocio({ slug, arranques, ordenes, conChat }: { slug: string; arranques: ArranqueSocio[]; ordenes: OrdenSocio[]; conChat: boolean }) {
  const [nueva, setNueva] = useState(false);
  const [cerradas, setCerradas] = useState(false);
  const [elegida, setElegida] = useState<string | null>(null);
  const [abierta, setAbierta] = useState(false);
  const lista = ordenes.filter((o) => enCurso(o) !== cerradas);
  const orden = ordenes.find((o) => o.id === elegida);

  return (
    <>
      <Encabezado titulo="Órdenes">
        <Button aria-label="Nueva orden" onClick={() => setNueva(true)} className="h-9 rounded-lg px-3.5 font-semibold max-sm:size-9 max-sm:px-0">
          <Plus className="size-4" />
          <span className="max-sm:hidden">Nueva orden</span>
        </Button>
      </Encabezado>

      <div className={TARJETA}>
        <div role="group" aria-label="Vista" className={cn("flex gap-1 border-b px-3", BORDE)}>
          {[false, true].map((v) => (
            <button
              key={String(v)}
              type="button"
              aria-pressed={cerradas === v}
              onClick={() => setCerradas(v)}
              className={cn("-mb-px flex h-11 items-center gap-1.5 border-b-2 px-2.5 text-[13.5px] font-semibold outline-none transition-colors focus-visible:bg-[#f6f5fe]", cerradas === v ? "border-primary text-primary" : "border-transparent text-[#6f6b8f] hover:text-[#2a2745]")}
            >
              {v ? "Cerradas" : "En curso"}
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#f1effa] px-1.5 text-[11px] font-bold text-[#55526f] tabular-nums">{ordenes.filter((o) => enCurso(o) !== v).length}</span>
            </button>
          ))}
        </div>

        {lista.length > 0 ? (
          <ul className="divide-y divide-[#f0eff5]">
            {lista.map((o) => {
              const ultimo = o.eventos.at(-1);
              return (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setElegida(o.id);
                      setAbierta(true);
                    }}
                    className="flex w-full items-center gap-3.5 px-5 py-4 text-left outline-none transition-colors hover:bg-[#fbfbfd] focus-visible:bg-[#f8f7fd]"
                  >
                    <IconoTipo tipo={o.tipo} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="truncate text-[14px] font-semibold">{TIPOS[o.tipo].texto}</span>
                        {o.arranque && <span className={cn("truncate text-[12px]", SUAVE)}>{o.arranque}</span>}
                      </span>
                      <span className={cn("block truncate text-[12.5px]", TENUE)}>{o.detalle ?? "Sin detalle"}</span>
                    </span>
                    {ultimo && (
                      <span className={cn("hidden w-[230px] flex-none truncate text-[12.5px] md:block", TENUE)}>
                        <span className="font-semibold text-[#17152b]">{ultimo.quien}:</span> {ultimo.texto}
                      </span>
                    )}
                    <span className="flex flex-none flex-col items-end gap-1 sm:w-[104px]">
                      <Pastilla tono={TONO_ESTADO[o.estado]}>{o.estado}</Pastilla>
                      <span className={cn("text-[11.5px]", SUAVE)}>{o.fecha}</span>
                    </span>
                    <ChevronRight className={cn("size-4 flex-none max-sm:hidden", SUAVE)} />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <span className="grid size-11 place-items-center rounded-full bg-[#f3f2f7] text-[#8c89a3]">
              <ClipboardList className="size-5" />
            </span>
            <p className="mt-3 text-[14px] font-semibold">{cerradas ? "Sin órdenes cerradas" : "No tienes órdenes en curso"}</p>
            {!cerradas && (
              <Button variant="outline" onClick={() => setNueva(true)} className={cn("mt-4 h-9 rounded-lg px-3.5", BORDE)}>
                <Plus className="size-4" />
                Nueva orden
              </Button>
            )}
          </div>
        )}
      </div>

      <Sheet open={abierta && Boolean(orden)} onOpenChange={setAbierta}>
        <SheetContent className="gap-0 bg-white p-0 text-[#17152b] data-[side=right]:w-full data-[side=right]:sm:max-w-[420px]">{orden && <Detalle key={orden.id} o={orden} slug={slug} conChat={conChat} alEnviar={() => setAbierta(false)} />}</SheetContent>
      </Sheet>
      <Dialog open={nueva} onOpenChange={setNueva}>
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[16px] bg-white p-0 text-[#17152b] sm:max-w-[480px]">
          <NuevaOrden
            slug={slug}
            arranques={arranques}
            alCerrar={() => setNueva(false)}
            alCrear={() => {
              setNueva(false);
              setCerradas(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function Detalle({ o, slug, conChat, alEnviar }: { o: OrdenSocio; slug: string; conChat: boolean; alEnviar: () => void }) {
  const [texto, setTexto] = useState("");
  const [enviando, iniciar] = useTransition();

  // Lo que se escribe aquí va al chat con el comité, diciendo de qué orden se trata: ahí mismo llega la respuesta.
  function enviar() {
    const mensaje = texto.trim();
    if (!mensaje || enviando) return;
    iniciar(async () => {
      const r = await enviarMensajeSocio(slug, `Orden de ${TIPOS[o.tipo].texto.toLowerCase()} del ${o.fecha}: ${mensaje}`).catch(() => ({ ok: false as const, error: "No pudimos enviar el mensaje. Inténtalo de nuevo." }));
      if (!r.ok) return void toast.error(r.error);
      setTexto("");
      alEnviar();
      abrirChat(r.mensaje);
    });
  }

  return (
    <>
      <SheetHeader className={cn("gap-0 border-b px-5 pt-5 pb-4", BORDE)}>
        <div className="flex items-center gap-3 pr-10">
          <IconoTipo tipo={o.tipo} className="size-10" />
          <div className="min-w-0">
            <SheetTitle className="text-[16px] font-bold text-[#17152b]">{TIPOS[o.tipo].texto}</SheetTitle>
            <SheetDescription className={cn("truncate text-[12.5px]", SUAVE)}>{[o.arranque, o.fecha].filter(Boolean).join(" · ")}</SheetDescription>
          </div>
        </div>
        <Pastilla tono={TONO_ESTADO[o.estado]} className="mt-3">
          {o.estado}
        </Pastilla>
      </SheetHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        {o.detalle && (
          <>
            <p className={cn("text-[12px] font-semibold", SUAVE)}>Detalle</p>
            <p className="mt-1 mb-6 text-[14px] leading-relaxed break-words whitespace-pre-line">{o.detalle}</p>
          </>
        )}
        <p className={cn("text-[12px] font-semibold", SUAVE)}>Seguimiento</p>
        <ol className="mt-3">
          {o.eventos.map((e, i) => {
            const ultimo = i === o.eventos.length - 1;
            return (
              <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
                {!ultimo && <span aria-hidden className="absolute top-5 bottom-0 left-[9px] w-px bg-[#e8e7ef]" />}
                <span aria-hidden className={cn("relative mt-0.5 grid size-[19px] flex-none place-items-center rounded-full ring-4 ring-white", ultimo ? "bg-primary" : "bg-[#e8e7ef]")}>
                  <span className={cn("size-1.5 rounded-full", ultimo ? "bg-white" : "bg-[#9a97ad]")} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px]">
                    <span className="font-semibold">{e.quien}</span>
                    {e.fecha && <span className={cn("ml-2", SUAVE)}>{e.fecha}</span>}
                  </p>
                  <p className={cn("mt-1 text-[13.5px] leading-snug break-words whitespace-pre-line", e.quien === "Comité" ? cn("w-fit rounded-xl rounded-tl-sm border bg-[#fafafc] px-3 py-2", BORDE) : TENUE)}>{e.texto}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {!enCurso(o) ? (
        <p className={cn("border-t px-3 py-5 text-center text-[12.5px]", BORDE, SUAVE)}>Orden cerrada</p>
      ) : conChat ? (
        <form
          className={cn("flex items-center gap-2 border-t p-3", BORDE)}
          onSubmit={(e) => {
            e.preventDefault();
            enviar();
          }}
        >
          <input
            value={texto}
            maxLength={900}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escribe al comité"
            aria-label="Mensaje al comité"
            className="h-10 min-w-0 flex-1 rounded-lg border border-[#e4e2f2] bg-white px-3 text-[13.5px] outline-none transition-[border-color,box-shadow] placeholder:text-[#aeabc6] focus:border-primary/70 focus:shadow-[0_0_0_4px_rgb(54_7_243/0.10)] max-sm:text-[16px]"
          />
          <Button type="submit" size="icon" aria-label="Enviar" disabled={enviando || !texto.trim()} className="size-10 rounded-lg">
            {enviando ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </form>
      ) : null}
    </>
  );
}

/** Se monta al abrir el diálogo, así que siempre parte en blanco. */
function NuevaOrden({ slug, arranques, alCerrar, alCrear }: { slug: string; arranques: ArranqueSocio[]; alCerrar: () => void; alCrear: () => void }) {
  const router = useRouter();
  const [arranqueId, setArranqueId] = useState(arranques[0]?.id ?? "");
  const [tipo, setTipo] = useState<TipoOrden>("RECLAMO");
  const [detalle, setDetalle] = useState("");
  const [foto, setFoto] = useState<{ nombre: string; mime: string; base64: string } | null>(null);
  const [cargandoFoto, setCargandoFoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const campo = useRef<HTMLInputElement>(null);

  const arranque = arranques.find((a) => a.id === arranqueId);
  // La reposición se ofrece siempre: un corte anterior a Facilapr no figura en el sistema.
  const opciones = OPCIONES.filter((o) => (o.tipo === "REANUDACION" ? arranque && !arranque.activo : o.tipo === "BAJA" ? arranque?.activo : true));
  const opcion = OPCIONES.find((o) => o.tipo === tipo)!;

  async function elegirFoto(archivo: File | undefined) {
    if (!archivo) return;
    setCargandoFoto(true);
    setError(null);
    try {
      const { mime, base64 } = await comprimir(archivo);
      if (base64.length > MAX_FOTO_BASE64) setError("La foto es muy pesada. Prueba con otra.");
      else setFoto({ nombre: archivo.name, mime, base64 });
    } catch {
      setError("No pudimos leer esa foto. Prueba con otra.");
    }
    setCargandoFoto(false);
  }

  function enviar() {
    setError(null);
    iniciar(async () => {
      const r = await crearSolicitudSocio(slug, arranqueId, tipo, detalle, foto && { mime: foto.mime, base64: foto.base64 }).catch(() => ({ ok: false as const, error: "No pudimos enviar la orden. Inténtalo de nuevo." }));
      if (!r.ok) return setError(r.error);
      toast.success("Orden enviada", { description: "El comité te responde aquí." });
      router.refresh();
      alCrear();
    });
  }

  return (
    <>
      <DialogHeader className="flex-none gap-1 px-6 pt-6 pb-4 text-left">
        <DialogTitle className="text-[18px] font-bold">Nueva orden</DialogTitle>
        <DialogDescription className={cn("text-[13.5px]", TENUE)}>El comité te responde aquí.</DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5">
        {arranques.length > 1 && (
          <div role="group" aria-label="Arranque" className="mb-5">
            <p className="mb-2 text-[13px] font-semibold">Arranque</p>
            <div className="flex flex-wrap gap-2">
              {arranques.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={a.id === arranqueId}
                  onClick={() => {
                    setArranqueId(a.id);
                    setTipo("RECLAMO");
                  }}
                  className={cn("rounded-lg border px-3 py-2 text-left text-[13px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-primary/40", a.id === arranqueId ? "border-primary bg-[#f7f5ff] text-primary" : cn("bg-white hover:bg-[#fbfbfd]", BORDE))}
                >
                  {[a.nombre, a.direccion].filter(Boolean).join(" · ")}
                </button>
              ))}
            </div>
          </div>
        )}

        <p className="mb-2 text-[13px] font-semibold">¿Qué necesitas?</p>
        <RadioGroup value={tipo} onValueChange={(v) => setTipo(v as TipoOrden)} aria-label="Tipo de orden" className="gap-2">
          {opciones.map((o) => (
            <Label key={o.tipo} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border bg-white px-3.5 py-3 font-normal transition-colors hover:bg-[#fbfbfd]", tipo === o.tipo ? "border-primary bg-[#f7f5ff] ring-1 ring-primary hover:bg-[#f7f5ff]" : BORDE)}>
              <IconoTipo tipo={o.tipo} />
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] leading-snug font-semibold">{TIPOS[o.tipo].texto}</span>
                <span className={cn("block text-[12.5px] leading-normal", TENUE)}>{o.ayuda}</span>
              </span>
              <RadioGroupItem value={o.tipo} className="border-[#cfcde0]" />
            </Label>
          ))}
        </RadioGroup>

        {tipo === "BAJA" && (
          <p className="mt-3 flex gap-2 rounded-lg bg-[#fff6e6] px-3 py-2.5 text-[12.5px] text-[#7a4f00]">
            <CircleAlert className="mt-px size-4 flex-none" />
            La baja no borra lo que debas hasta hoy.
          </p>
        )}

        <Label htmlFor="detalle-orden" className="mt-5 mb-2 block text-[13px] font-semibold">
          Detalle
        </Label>
        <Textarea id="detalle-orden" value={detalle} maxLength={500} onChange={(e) => setDetalle(e.target.value)} placeholder={opcion.placeholder} className={cn("min-h-[88px] resize-none rounded-xl bg-white text-[14px] max-sm:text-[16px]", BORDE)} />

        <input
          ref={campo}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void elegirFoto(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {foto ? (
          <div className={cn("mt-2 flex items-center gap-2 rounded-lg border bg-[#fafafc] px-3 py-2 text-[12.5px]", BORDE)}>
            <ImagePlus className={cn("size-4", SUAVE)} />
            <span className="min-w-0 flex-1 truncate">{foto.nombre}</span>
            <button type="button" aria-label="Quitar foto" onClick={() => setFoto(null)} className={cn("grid size-6 place-items-center rounded-md outline-none hover:bg-[#efeef5] focus-visible:bg-[#efeef5]", SUAVE)}>
              <X className="size-3.5" />
            </button>
          </div>
        ) : (
          <Button type="button" variant="ghost" disabled={cargandoFoto} onClick={() => campo.current?.click()} className="mt-1 -ml-2 h-8 rounded-lg px-2 text-[13px] font-semibold text-primary hover:text-primary">
            {cargandoFoto ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
            {tipo === "REPOSICION" ? "Adjuntar foto del comprobante" : "Adjuntar foto"}
          </Button>
        )}

        {error && (
          <p role="alert" className="mt-2 text-[13px] text-[#b3122e]">
            {error}
          </p>
        )}
      </div>

      <div className={cn("flex flex-none justify-end gap-2 border-t bg-[#fafafc] px-6 py-4", BORDE)}>
        <Button variant="outline" onClick={alCerrar} className={cn("h-10 rounded-lg bg-white px-4", BORDE)}>
          Cancelar
        </Button>
        <Button disabled={enviando || cargandoFoto || !arranqueId || (opcion.obligatorio && detalle.trim().length < 5)} onClick={enviar} className="h-10 rounded-lg px-5 font-semibold">
          {enviando && <Loader2 className="animate-spin" />}
          Enviar orden
        </Button>
      </div>
    </>
  );
}
