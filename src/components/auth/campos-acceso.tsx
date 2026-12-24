"use client";

import { useState } from "react";
import { Check, CircleAlert, Copy, Eye, EyeOff, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { generarClave } from "@/lib/clave";

/**
 * Piezas compartidas de registro, recuperar clave y nueva clave: el mismo campo
 * con ícono, punto verde y borde de foco del login (app/login/acceso.css + login-form).
 */

const linea = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const ICONOS = {
  correo: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  candado: (
    <>
      <rect x="4" y="10" width="16" height="11" rx="3" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),
  comite: (
    <>
      <path d="M12 3s6 6.2 6 10.5a6 6 0 0 1-12 0C6 9.2 12 3 12 3z" />
    </>
  ),
  rut: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M7 10h4M7 14h6M16 10h1" />
    </>
  ),
  lugar: (
    <>
      <path d="M12 21s7-6.1 7-11a7 7 0 0 0-14 0c0 4.9 7 11 7 11z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  persona: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c1.4-3.6 4.2-5 8-5s6.6 1.4 8 5" />
    </>
  ),
  cargo: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="3" />
      <path d="M9 7V5a3 3 0 0 1 6 0v2" />
    </>
  ),
  telefono: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="3" />
      <path d="M11 18h2" />
    </>
  ),
} as const;

export type Icono = keyof typeof ICONOS;

const CAMPO = "group/campo relative";
const ICONO_CLASE =
  "pointer-events-none absolute top-1/2 left-[15px] z-10 -mt-[9.5px] size-[19px] text-[#9a97b8] transition-colors group-focus-within/campo:text-(--brand)";
export const ENTRADA =
  "h-[54px] rounded-[14px] border-[1.5px] border-(--line) bg-[#f7f6fd] pl-[46px] text-base text-(--ink) placeholder:text-[#a3a1bd] focus-visible:border-(--brand) focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-[rgba(54,7,243,.12)] md:text-base aria-invalid:border-[#d0475a] aria-invalid:ring-4 aria-invalid:ring-[rgba(208,71,90,.12)]";
const ETIQUETA = "text-[14.5px] font-semibold";

function Punto({ visible }: { visible: boolean }) {
  return (
    <span
      className={`absolute top-1/2 right-3.5 -mt-[11px] grid size-[22px] place-items-center rounded-full bg-[#1faa63] text-white transition-transform duration-300 ease-[cubic-bezier(.3,1.6,.5,1)] ${visible ? "scale-100" : "scale-0"}`}
      aria-hidden="true"
    >
      <svg className="size-[13px]" {...linea} strokeWidth={3.2}>
        <path d="m5 12 5 5 9-10" />
      </svg>
    </span>
  );
}

function MensajeError({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} className="m-0 flex items-center gap-1.5 text-[13.5px] font-medium text-[#b3122e]">
      <CircleAlert className="size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

/** Campo de texto con ícono a la izquierda y punto verde cuando el valor es bueno. */
export function CampoAcceso({
  id,
  name,
  label,
  icono,
  value,
  onChange,
  ok = false,
  error,
  type = "text",
  list,
  ...resto
}: {
  id: string;
  name: string;
  label: string;
  icono: Icono;
  value: string;
  onChange: (valor: string) => void;
  ok?: boolean;
  error?: string;
  list?: string;
  type?: string;
} & Omit<React.ComponentProps<"input">, "value" | "onChange" | "id" | "name" | "type" | "list">) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id} className={ETIQUETA}>
        {label}
      </Label>
      <div className={CAMPO}>
        <svg className={ICONO_CLASE} {...linea}>
          {ICONOS[icono]}
        </svg>
        <Input
          id={id}
          name={name}
          type={type}
          list={list}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${ENTRADA} pr-12`}
          {...resto}
        />
        <Punto visible={ok && !error} />
      </div>
      {error && <MensajeError id={`${id}-error`}>{error}</MensajeError>}
    </div>
  );
}

/** Qué tan buena es la clave: 0 a 4, solo por largo y variedad (orienta, no bloquea). */
function fuerza(clave: string) {
  if (!clave) return 0;
  let n = 0;
  if (clave.length >= 8) n++;
  if (clave.length >= 12) n++;
  if (/[a-z]/.test(clave) && /[A-Z]/.test(clave)) n++;
  if (/\d/.test(clave) && /[^A-Za-z0-9]|[A-Za-z]/.test(clave)) n++;
  return Math.min(4, Math.max(1, n));
}

const NIVELES = [
  { texto: "", color: "" },
  { texto: "Muy corta", color: "#d0475a" },
  { texto: "Aceptable", color: "#e0962b" },
  { texto: "Buena", color: "#7bb83d" },
  { texto: "Muy segura", color: "#1faa63" },
];

/** Campo de contraseña: ver/ocultar, "Sugerir" una clave segura y medidor de fuerza. */
export function ClaveAcceso({
  id,
  name,
  label,
  value,
  onChange,
  placeholder = "Mínimo 8 caracteres",
  autoComplete = "new-password",
  sugerir = true,
  medidor = true,
  error,
  onSugerida,
}: {
  id: string;
  name: string;
  label: string;
  value: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  autoComplete?: string;
  sugerir?: boolean;
  medidor?: boolean;
  error?: string;
  /** Se llama con la clave generada, para rellenar también el campo de confirmación. */
  onSugerida?: (clave: string) => void;
}) {
  const [mostrar, setMostrar] = useState(false);
  const [sugerida, setSugerida] = useState(false);
  const [copiada, setCopiada] = useState(false);
  const nivel = fuerza(value);

  function proponer() {
    const clave = generarClave();
    onChange(clave);
    onSugerida?.(clave);
    setMostrar(true);
    setSugerida(true);
    setCopiada(false);
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(value);
      setCopiada(true);
      setTimeout(() => setCopiada(false), 2000);
    } catch {
      // Sin permiso para el portapapeles: la clave queda visible para copiarla a mano.
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id} className={ETIQUETA}>
          {label}
        </Label>
        {sugerir && (
          <button type="button" onClick={proponer} className="inline-flex items-center gap-1 text-sm font-semibold text-(--brand) hover:underline">
            <Sparkles className="size-3.5" aria-hidden />
            Sugerir
          </button>
        )}
      </div>
      <div className={CAMPO}>
        <svg className={ICONO_CLASE} {...linea}>
          {ICONOS.candado}
        </svg>
        <Input
          id={id}
          name={name}
          type={mostrar ? "text" : "password"}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setSugerida(false);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${ENTRADA} ${sugerida ? "pr-24" : "pr-14"}`}
        />
        <div className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center">
          {sugerida && (
            <button
              type="button"
              onClick={copiar}
              aria-label="Copiar la contraseña"
              className="grid size-[42px] place-items-center rounded-[10px] text-[#7d7a9c] hover:bg-[#efedfb] hover:text-(--brand)"
            >
              {copiada ? <Check className="size-5 text-[#1faa63]" /> : <Copy className="size-5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMostrar((v) => !v)}
            aria-label={mostrar ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="grid size-[42px] place-items-center rounded-[10px] text-[#7d7a9c] hover:bg-[#efedfb] hover:text-(--brand)"
          >
            {mostrar ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
          </button>
        </div>
      </div>
      {medidor && (
        <div className="flex items-center gap-2.5" aria-live="polite">
          <div className="grid flex-1 grid-cols-4 gap-1.5" aria-hidden="true">
            {[1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="h-1 rounded-full bg-[#ebe9f5] transition-colors duration-300"
                style={i <= nivel ? { backgroundColor: NIVELES[nivel].color } : undefined}
              />
            ))}
          </div>
          <span className="min-w-[72px] text-right text-[13px] font-semibold" style={{ color: NIVELES[nivel].color || "#a19eba" }}>
            {sugerida ? "Guárdala bien" : NIVELES[nivel].texto}
          </span>
        </div>
      )}
      {error && <MensajeError id={`${id}-error`}>{error}</MensajeError>}
    </div>
  );
}

/** Aviso en línea (error, ok o info) con los colores del login. */
export function AvisoAcceso({ tono = "error", children }: { tono?: "error" | "ok"; children: React.ReactNode }) {
  const color = tono === "error" ? "bg-[#fff0f2] text-[#b3122e]" : "bg-[#effaf4] text-[#0b7a46]";
  return (
    <p role={tono === "error" ? "alert" : "status"} className={`m-0 flex items-start gap-2.5 rounded-xl px-3.5 py-[11px] text-[14.5px] font-medium ${color}`}>
      {tono === "error" ? <CircleAlert className="mt-0.5 size-[18px] shrink-0" aria-hidden /> : <Check className="mt-0.5 size-[18px] shrink-0" aria-hidden />}
      <span>{children}</span>
    </p>
  );
}

/** Indicador de pasos: círculo numerado, nombre y una línea que se llena. Los pasos hechos vuelven al hacer clic. */
export function Pasos({ pasos, actual, onVolver }: { pasos: string[]; actual: number; onVolver: (paso: number) => void }) {
  return (
    <ol aria-label={`Paso ${actual} de ${pasos.length}`} className="m-0 mt-[26px] flex list-none items-center gap-3 p-0">
      {pasos.map((nombre, i) => {
        const n = i + 1;
        const hecho = n < actual;
        const activo = n === actual;
        const contenido = (
          <>
            <span
              className={`grid size-6 flex-none place-items-center rounded-full text-[12px] font-bold tabular-nums transition-all duration-300 ${
                activo
                  ? "bg-(--brand) text-white shadow-[0_0_0_4px_rgb(54_7_243/0.12)]"
                  : hecho
                    ? "bg-[#efecff] text-(--brand)"
                    : "bg-white text-[#a19eba] shadow-[inset_0_0_0_1.5px_#e4e2f2]"
              }`}
            >
              {hecho ? <Check className="size-3.5" strokeWidth={3} /> : n}
            </span>
            {nombre}
          </>
        );
        const clase = `flex items-center gap-2 rounded-full text-[13.5px] font-semibold whitespace-nowrap ${activo ? "text-(--ink)" : hecho ? "text-(--brand)" : "text-[#a19eba]"}`;
        return (
          <li key={nombre} className="contents">
            {i > 0 && (
              <span aria-hidden="true" className="relative h-[3px] min-w-6 flex-1 overflow-hidden rounded-full bg-[#ebe9f5]">
                <span className="absolute inset-y-0 left-0 rounded-full bg-(--brand) transition-[width] duration-500" style={{ width: n <= actual ? "100%" : "0%" }} />
              </span>
            )}
            {hecho ? (
              <button type="button" onClick={() => onVolver(n)} className={`${clase} cursor-pointer`}>
                {contenido}
              </button>
            ) : (
              <span aria-current={activo ? "step" : undefined} className={clase}>
                {contenido}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
