"use client";

import { useRef, useState } from "react";
import { Camera, Check, ClipboardList, Droplet, Hammer, Loader2, Lock, Plug, Power, Search, Wrench, type LucideIcon } from "lucide-react";
import { comprimir } from "@/components/panel/evidencia-dialog";
import type { OpcionSocio } from "@/components/panel/socio-buscador";
import type { UbicacionSocio } from "@/components/panel/ubicacion-socio";
import type { TipoCampo } from "@/lib/ordenes";
import { cn } from "@/lib/utils";

/** `anterior`: la última lectura aprobada del socio (o, si no tiene, la de su última boleta): la base del consumo. */
export type SocioTerreno = OpcionSocio & {
  anterior: { valor: number; periodo: string; origen: "LECTURA" | "BOLETA" } | null;
  /** Su consumo típico (m³ por mes), si tiene lecturas aprobadas con las que calcularlo. */
  promedio?: number | null;
  /** El número que trae su medidor, si se anotó. */
  medidor?: string | null;
  direccion?: string | null;
  /** Dónde queda su casa, si alguien la marcó con el GPS. */
  ubicacion?: UbicacionSocio | null;
  /** Un cambio de medidor hecho en terreno que esta lectura tiene que recoger. */
  cambioPendiente?: { lecturaFinal: number; medidorNuevo: string } | null;
};

export type Tipo = "LECTURA" | TipoCampo | "LABOR";
export type Estado = "pendiente" | "hecha" | "no-realizada" | "saltada";

/** Una labor del día: tomar una lectura, ejecutar una orden o hacer una labor del comité en un arranque. */
export type Tarea = {
  key: string;
  tipo: Tipo;
  socioId: string;
  nombre: string;
  numero: string | null;
  medidor: string | null;
  direccion: string;
  /** Lo que la oficina quiere que sepa antes de hacerla. */
  contexto: string | null;
  urgente: boolean;
  estado: Estado;
  resultado: string | null;
  ubicacion: UbicacionSocio | null;
  orden?: { id: string };
  labor?: { laborId: string; paradaId: string; titulo: string; lugar: string | null; cuando: string };
};

export const TIPOS: Record<Tipo, { label: string; icon: LucideIcon; color: string; bg: string }> = {
  LECTURA: { label: "Lectura", icon: Droplet, color: "#3607f3", bg: "#efebff" },
  CORTE: { label: "Corte", icon: Power, color: "#b3122e", bg: "#fde8eb" },
  REPOSICION: { label: "Reposición", icon: Plug, color: "#0b7a46", bg: "#e7f8ef" },
  REPARACION: { label: "Reparación", icon: Hammer, color: "#b4441a", bg: "#fff0ea" },
  REVISION: { label: "Revisión", icon: Search, color: "#8a5a00", bg: "#fff1d6" },
  CAMBIO_MEDIDOR: { label: "Cambio de medidor", icon: Wrench, color: "#1d0f86", bg: "#e8e6f7" },
  LABOR: { label: "Labor", icon: ClipboardList, color: "#0e6a8a", bg: "#e1f3fa" },
};

export const ORDEN_TIPOS: Tipo[] = ["LECTURA", "CORTE", "REPOSICION", "REPARACION", "REVISION", "CAMBIO_MEDIDOR", "LABOR"];

export const miles = (n: number) => n.toLocaleString("es-CL");
export const porHacer = (t: Tarea) => t.estado === "pendiente" || t.estado === "saltada";
export const horaDe = (ms: number) => new Date(ms).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });

export function TipoBadge({ tipo, urgente }: { tipo: Tipo; urgente?: boolean }) {
  const t = TIPOS[tipo];
  return (
    <span className="flex items-center gap-1.5">
      <span className="flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: t.bg, color: t.color }}>
        <t.icon className="size-3" aria-hidden /> {t.label}
      </span>
      {urgente && <span className="rounded-full bg-[#c8102e] px-2 py-0.5 text-[11px] font-bold text-white">Urgente</span>}
    </span>
  );
}

/** La tarjeta de arriba de la labor actual: qué es, a quién y dónde. `children` es la fila de ubicación. */
export function Cabecera({ tarea, children }: { tarea: Tarea; children: React.ReactNode }) {
  const t = TIPOS[tarea.tipo];
  return (
    <section className="rounded-2xl bg-white p-3.5">
      <div className="flex items-center justify-between gap-2">
        <TipoBadge tipo={tarea.tipo} urgente={tarea.urgente} />
        <span className="truncate text-[11px] text-muted-foreground">
          {tarea.numero ? `N.º ${tarea.numero}` : "Sin número"}
          {tarea.medidor ? ` · Med. ${tarea.medidor}` : ""}
        </span>
      </div>
      <p className="mt-2 truncate text-[17px] leading-tight font-bold">{tarea.nombre}</p>
      <p className="truncate text-xs text-muted-foreground">{tarea.direccion}</p>
      {tarea.contexto && (
        <p className="mt-2 rounded-lg px-2.5 py-1.5 text-xs font-medium" style={{ background: t.bg, color: t.color }}>
          {tarea.contexto}
        </p>
      )}
      {children}
    </section>
  );
}

export function Paso({ n, t, children }: { n: number; t: string; children?: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[24px_minmax(0,1fr)] gap-x-2.5 gap-y-2">
      <span className="grid size-6 place-items-center rounded-full bg-[#ECE8FD] text-xs font-bold text-primary">{n}</span>
      <p className="self-center text-sm font-semibold">{t}</p>
      {children && <div className="col-start-2">{children}</div>}
    </div>
  );
}

export function Chips({ options, value, onChange, multi }: { options: string[]; value: string[]; onChange: (v: string[]) => void; multi?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(multi ? (on ? value.filter((x) => x !== o) : [...value, o]) : [o])}
            className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors", on ? "border-primary bg-[#ECE8FD] text-primary" : "border-border bg-white text-muted-foreground")}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

export type Foto = { mime: string; base64: string; vista: string };

/** La foto de un paso: abre la cámara del teléfono, y solo a menos de 100 m del medidor. */
export function PhotoSlot({ label, cerca, foto, onFoto, onError }: { label: string; cerca: boolean; foto: Foto | null; onFoto: (f: Foto) => void; onError: (m: string) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [procesando, setProcesando] = useState(false);
  const [hora, setHora] = useState("");

  async function alElegir(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    setProcesando(true);
    try {
      onFoto(await comprimir(archivo));
      setHora(horaDe(Date.now()));
    } catch {
      onError("No pudimos leer esa foto. Intenta con otra.");
    } finally {
      setProcesando(false);
    }
  }

  return (
    <>
      <input ref={entrada} type="file" accept="image/*" capture="environment" className="hidden" onChange={alElegir} />
      {foto ? (
        <button type="button" onClick={() => entrada.current?.click()} aria-label={`Cambiar foto: ${label}`} className="relative block h-28 w-full overflow-hidden rounded-xl">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={foto.vista} alt={`Foto: ${label}`} className="size-full object-cover" />
          <span className="absolute inset-x-0 bottom-0 bg-black/45 px-2 py-1 text-left text-[10px] font-medium text-white">
            {label} · {hora} · tocar para cambiar
          </span>
          <span className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-[#1faa63] text-white">
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
        </button>
      ) : (
        <button
          type="button"
          disabled={!cerca || procesando}
          onClick={() => entrada.current?.click()}
          className={cn(
            "flex h-20 w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-xs font-semibold",
            cerca ? "border-primary/40 bg-[#ECE8FD]/40 text-primary" : "border-border bg-muted/40 text-muted-foreground"
          )}
        >
          {procesando ? <Loader2 className="size-5 animate-spin" aria-hidden /> : cerca ? <Camera className="size-5" aria-hidden /> : <Lock className="size-4" aria-hidden />}
          <span>{procesando ? "Preparando la foto…" : `${label} *`}</span>
          {!cerca && <span className="text-[10px] font-medium">Se activa a menos de 100 m</span>}
        </button>
      )}
    </>
  );
}

/** Una tecla del teclado numérico, como la del teléfono. */
export function Tecla({ className, ...props }: React.ComponentProps<"button">) {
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

