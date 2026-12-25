"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CircleAlert, Clock3, Eye, EyeOff, IdCard, Loader2, Lock, Sparkles, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { generarClave } from "@/lib/clave";
import { rutValido } from "@/lib/formato";
import { cn } from "@/lib/utils";

/** Piezas de los formularios de acceso del socio: campos grandes, botón índigo, avisos y la confirmación con sus pasos. */

const CAJA =
  "flex h-[52px] w-full items-center rounded-[14px] border border-[#e6e4f1] bg-[#fafaff] text-[#a19eba] shadow-[0_1px_2px_rgb(29_15_134/0.04)] transition-[border-color,background-color,box-shadow] duration-150 hover:border-[#d3cfea] has-[input:focus-visible]:border-[#3A0CE3]/70 has-[input:focus-visible]:bg-white has-[input:focus-visible]:text-[#3A0CE3] has-[input:focus-visible]:shadow-[0_0_0_4px_rgb(54_7_243/0.10)] has-[input[aria-invalid=true]]:border-[#e0606f] has-[input[aria-invalid=true]]:bg-white has-[input[aria-invalid=true]]:text-[#d0475a] has-[input[aria-invalid=true]]:shadow-[0_0_0_4px_rgb(200_16_46/0.08)]";
const ENTRADA = "h-full min-w-0 flex-1 bg-transparent px-3 text-base text-[#1f1d33] outline-none placeholder:text-[#aeabc6]";
const ETIQUETA = "text-[14px] font-semibold text-[#2a2745]";

export function sacudir(el: HTMLElement | null) {
  if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate([{ transform: "none" }, { transform: "translateX(-7px)" }, { transform: "translateX(7px)" }, { transform: "translateX(-7px)" }, { transform: "translateX(7px)" }, { transform: "none" }], { duration: 450 });
}

/** Mientras se escribe: 123456789 → 12.345.678-9. */
function conFormato(valor: string) {
  const r = valor.replace(/[^0-9kK]/g, "").toUpperCase().slice(0, 9);
  if (r.length < 2) return r;
  return `${r.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${r.slice(-1)}`;
}

/**
 * Qué falta en el RUT, o null si se puede enviar. El dígito verificador no bloquea: en el padrón de un comité puede haber
 * un RUT mal anotado, y ese socio también tiene que poder entrar.
 */
export function errorDeRut(rut: string) {
  if (!rut) return "Escribe tu RUT.";
  return /^\d{6,8}-[\dK]$/.test(rut.replace(/\./g, "")) ? null : "El RUT está incompleto.";
}

export function Titulo({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="mb-7">
      <h1 className="text-[28px] leading-tight font-bold tracking-[-0.025em]">{titulo}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-[#6f6b8f]">{texto}</p>
    </div>
  );
}

function ErrorCampo({ id, children }: { id: string; children?: string | null }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="flex items-start gap-1.5 text-[13px] leading-snug font-medium text-[#c0283f] animate-in fade-in-0 slide-in-from-top-1 duration-200">
      <CircleAlert className="mt-px size-3.5 flex-none" strokeWidth={2.4} />
      {children}
    </p>
  );
}

export function CampoRut({ valor, onCambio, error }: { valor: string; onCambio: (v: string) => void; error?: string | null }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor="rut" className={ETIQUETA}>
        RUT
      </label>
      <div className={CAJA}>
        <IdCard aria-hidden className="ml-[15px] size-[18px] flex-none" />
        <input
          id="rut"
          name="rut"
          autoComplete="username"
          autoCapitalize="characters"
          placeholder="12.345.678-9"
          value={valor}
          onChange={(e) => onCambio(conFormato(e.target.value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "rut-error" : undefined}
          className={ENTRADA}
        />
        <span
          aria-hidden
          className={cn(
            "mr-3.5 grid size-5 flex-none place-items-center rounded-full bg-[#1f9d5c] text-white shadow-[0_0_0_3px_rgb(31_157_92/0.14)] transition-transform duration-300 ease-[cubic-bezier(.3,1.6,.5,1)]",
            rutValido(valor) ? "scale-100" : "scale-0"
          )}
        >
          <Check className="size-3" strokeWidth={3} />
        </span>
      </div>
      <ErrorCampo id="rut-error">{error}</ErrorCampo>
    </div>
  );
}

const NIVELES = [
  { texto: "Muy corta", color: "#c8102e" },
  { texto: "Débil", color: "#c8102e" },
  { texto: "Aceptable", color: "#d48a00" },
  { texto: "Buena", color: "#1f9d5c" },
  { texto: "Muy segura", color: "#0b7a46" },
];

function fuerza(p: string) {
  if (p.length < 8) return 0;
  let n = 1;
  if (p.length >= 12) n++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) n++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) n++;
  return Math.min(n, 4);
}

/** La clave, con ver/ocultar. Con `nueva`, además se puede sugerir una y se mide qué tan segura es. */
export function CampoClaveSocio({
  id = "clave",
  etiqueta,
  valor,
  onCambio,
  onSugerida,
  error,
  nueva = false,
  actual = false,
  marcador,
}: {
  id?: string;
  etiqueta: string;
  valor: string;
  onCambio: (v: string) => void;
  /** Para rellenar también el campo «Repite tu clave». */
  onSugerida?: (v: string) => void;
  error?: string | null;
  nueva?: boolean;
  /** Es la clave que ya tiene (para que el navegador la complete), no una que elige. */
  actual?: boolean;
  marcador: string;
}) {
  const [ver, setVer] = useState(false);
  const nivel = fuerza(valor);
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className={ETIQUETA}>
          {etiqueta}
        </label>
        {nueva ? (
          <button
            type="button"
            onClick={() => {
              const clave = generarClave();
              onCambio(clave);
              onSugerida?.(clave);
              setVer(true);
            }}
            className="-mr-1.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[13px] font-semibold text-[#3A0CE3] hover:bg-[#f3f1fd]"
          >
            <Sparkles className="size-3.5" />
            Sugerir
          </button>
        ) : null}
      </div>
      <div className={CAJA}>
        <Lock aria-hidden className="ml-[15px] size-[18px] flex-none" />
        <input
          id={id}
          name={id}
          type={ver ? "text" : "password"}
          autoComplete={actual ? "current-password" : "new-password"}
          placeholder={marcador}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={cn(ENTRADA, "font-medium tracking-[0.02em]")}
        />
        <button
          type="button"
          onClick={() => setVer((v) => !v)}
          aria-label={ver ? "Ocultar clave" : "Mostrar clave"}
          aria-pressed={ver}
          className="mr-1.5 grid size-10 flex-none place-items-center rounded-[10px] text-[#8a87a6] transition-colors hover:bg-[#f0eefc] hover:text-[#3A0CE3]"
        >
          {ver ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
      </div>
      {nueva ? (
        <div className="flex items-center gap-3" aria-live="polite">
          <div aria-hidden className="grid flex-1 grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((i) => (
              <span key={i} className="h-1 rounded-full bg-[#ebe9f5] transition-colors duration-300" style={valor && i <= Math.max(1, nivel) ? { background: NIVELES[nivel].color } : undefined} />
            ))}
          </div>
          <span className="w-[84px] text-right text-[12.5px] font-semibold whitespace-nowrap" style={{ color: valor ? NIVELES[nivel].color : "#a19eba" }}>
            {valor ? NIVELES[nivel].texto : "Seguridad"}
          </span>
        </div>
      ) : null}
      <ErrorCampo id={`${id}-error`}>{error}</ErrorCampo>
    </div>
  );
}

export function BotonAcceso({ enviando, icono: Icono, children }: { enviando: boolean; icono: LucideIcon; children: React.ReactNode }) {
  return (
    <Button type="submit" variant="cta" disabled={enviando} className="mt-7 h-[52px] w-full gap-2 rounded-[14px] text-base font-semibold tracking-[-0.01em] [&_svg]:size-[18px]!">
      {enviando ? <Loader2 className="animate-spin" /> : <Icono />}
      {children}
    </Button>
  );
}

/** Lo que respondió el servidor cuando no se pudo. */
export function ErrorAcceso({ children }: { children?: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#fff0f2] px-3.5 py-3 text-[13.5px] leading-snug font-medium text-[#b3122e]">
      <CircleAlert className="mt-px size-[18px] flex-none" />
      {children}
    </p>
  );
}

export function NotaAcceso({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#f7f6fd] px-3.5 py-3 text-[13px] leading-snug text-[#6f6b8f]">
      <Clock3 aria-hidden className="size-[18px] flex-none text-[#9a97b8]" />
      {children}
    </p>
  );
}

export function OtraPantalla({ texto, href, enlace }: { texto: string; href: string; enlace: string }) {
  return (
    <p className="mt-7 text-center text-[14.5px] text-[#6f6b8f]">
      {texto}{" "}
      <Link href={href} prefetch className="font-semibold text-[#3A0CE3] underline-offset-4 hover:underline">
        {enlace}
      </Link>
    </p>
  );
}

/** Ya se envió: qué pasó y qué viene. El primer paso es el que ya está hecho. */
export function Enviado({ icono: Icono, titulo, texto, pasos, volver }: { icono: LucideIcon; titulo: string; texto: string; pasos: { t: string; s: string; icono: LucideIcon }[]; volver: string }) {
  return (
    <div role="status" className="animate-in fade-in slide-in-from-bottom-2 duration-500">
      <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-[#e3f9ee] text-[#0b7a46]">
        <Icono className="size-6" />
      </span>
      <h1 className="mt-5 text-[28px] leading-tight font-bold tracking-[-0.025em]">{titulo}</h1>
      <p className="mt-2 text-[15px] leading-relaxed text-[#6f6b8f]">{texto}</p>

      <ol className="mt-7 rounded-2xl border border-[#efedf8] bg-[#faf9ff] p-5">
        {pasos.map((p, i) => (
          <li key={p.t} className="relative flex gap-3.5 pb-5 last:pb-0">
            {i < pasos.length - 1 ? <span aria-hidden className="absolute top-9 bottom-1 left-[17px] w-px bg-[#e6e2f6]" /> : null}
            <span aria-hidden className={cn("grid size-9 flex-none place-items-center rounded-full", i === 0 ? "bg-[#1f9d5c] text-white shadow-[0_0_0_4px_rgb(31_157_92/0.14)]" : "bg-white text-[#9a97b5] ring-1 ring-[#e6e2f6]")}>
              <p.icono className="size-4" strokeWidth={i === 0 ? 3 : 2} />
            </span>
            <span className="min-w-0 pt-1">
              <span className={cn("block text-[14.5px] font-semibold", i === 0 ? "text-[#1f1d33]" : "text-[#5f5a85]")}>{p.t}</span>
              <span className="block text-[13px] text-[#8f8bab]">{p.s}</span>
            </span>
          </li>
        ))}
      </ol>

      <Link href={volver} prefetch className="mt-6 flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] border border-[#e6e4f1] bg-white text-base font-semibold text-[#2a2745] transition-colors hover:border-[#cfcbe6] hover:bg-[#faf9ff]">
        <ArrowLeft className="size-[18px]" />
        Volver a entrar
      </Link>
    </div>
  );
}
