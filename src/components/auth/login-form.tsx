"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const linea = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const candado = (
  <>
    <rect x="4" y="10" width="16" height="11" rx="3" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </>
);
const CORREO = /^\S+@\S+\.\S+$/;
// Campo con ícono a la izquierda: el borde y el fondo cambian al enfocar, como en la maqueta del acceso.
const CAMPO = "group/campo relative";
const ICONO = "pointer-events-none absolute top-1/2 left-[15px] z-10 -mt-[9.5px] size-[19px] text-[#9a97b8] transition-colors group-focus-within/campo:text-(--brand)";
const ENTRADA =
  "h-[54px] rounded-[14px] border-[1.5px] border-(--line) bg-[#f7f6fd] pl-[46px] text-base text-(--ink) placeholder:text-[#a3a1bd] focus-visible:border-(--brand) focus-visible:bg-white focus-visible:ring-4 focus-visible:ring-[rgba(54,7,243,.12)] md:text-base";


/** El formulario del acceso, con los componentes de shadcn; el resto de la pantalla está en app/login/acceso.css. */
export function LoginForm({ desactivada = false }: { desactivada?: boolean }) {
  const router = useRouter();
  const [correo, setCorreo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(desactivada ? "Tu acceso fue desactivado por la directiva del comité. Si crees que es un error, habla con ellos." : null);
  const [intentos, setIntentos] = useState(0);
  const [mostrar, setMostrar] = useState(false);
  const [recordar, setRecordar] = useState(true);

  const fallar = (mensaje: string) => {
    setEnviando(false);
    setError(mensaje);
    setIntentos((n) => n + 1);
  };

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const datos = new FormData(e.currentTarget);
    const clave = String(datos.get("password") ?? "");
    if (!CORREO.test(correo.trim())) return fallar("Escribe el correo con el que registraste tu comité.");
    if (!clave) return fallar("Escribe tu contraseña.");
    setError(null);
    setEnviando(true);

    const { error: errorLogin } = await signIn.email({ email: correo.trim(), password: clave, rememberMe: recordar });
    if (errorLogin) return fallar("El correo o la contraseña no coinciden. Revísalos e intenta de nuevo.");
    router.push("/panel");
  }

  return (
    // La clave cambia en cada intento fallido para que el sacudón se repita.
    <div className="rv" style={{ "--d": 2 } as React.CSSProperties}>
      <form onSubmit={enviar} noValidate className={`mt-[34px] grid gap-[18px] ${intentos ? (intentos % 2 ? "shake" : "shake2") : ""}`}>
        <div className="grid gap-2">
          <Label htmlFor="correo" className="text-[14.5px] font-semibold">
            Correo del comité
          </Label>
          <div className={CAMPO}>
            <svg className={ICONO} {...linea}>
              <rect x="3" y="5" width="18" height="14" rx="3" />
              <path d="m4 7 8 6 8-6" />
            </svg>
            <Input
              id="correo"
              name="email"
              type="email"
              autoComplete="username"
              inputMode="email"
              placeholder="comite@correo.cl"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              className={`${ENTRADA} pr-12`}
            />
            <span
              className={`absolute top-1/2 right-3.5 -mt-[11px] grid size-[22px] place-items-center rounded-full bg-[#1faa63] text-white transition-transform duration-300 ease-[cubic-bezier(.3,1.6,.5,1)] ${CORREO.test(correo.trim()) ? "scale-100" : "scale-0"}`}
              aria-hidden="true"
            >
              <svg className="size-[13px]" {...linea} strokeWidth={3.2}>
                <path d="m5 12 5 5 9-10" />
              </svg>
            </span>
          </div>
        </div>
        <div className="grid gap-2">
          <div className="flex items-baseline justify-between">
            <Label htmlFor="clave" className="text-[14.5px] font-semibold">
              Contraseña
            </Label>
            <Link href="/olvide-clave" className="text-sm font-semibold no-underline hover:underline">
              ¿La olvidaste?
            </Link>
          </div>
          <div className={CAMPO}>
            <svg className={ICONO} {...linea}>
              {candado}
            </svg>
            <Input
              id="clave"
              name="password"
              type={mostrar ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Tu contraseña"
              className={`${ENTRADA} pr-12`}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={mostrar ? "Ocultar contraseña" : "Mostrar contraseña"}
              onClick={() => setMostrar((v) => !v)}
              className="absolute top-1/2 right-1.5 -mt-[21px] size-[42px] rounded-[10px] text-[#7d7a9c] hover:bg-[#efedfb] hover:text-(--brand)"
            >
              <svg className="size-5" {...linea}>
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </Button>
          </div>
        </div>
        <Label htmlFor="recordar" className="cursor-pointer gap-2.5 text-[14.5px] font-medium text-(--mut)">
          <Checkbox id="recordar" checked={recordar} onCheckedChange={(v) => setRecordar(v === true)} className="size-5 rounded-md" />
          Mantener la sesión en este equipo
        </Label>
        {error && (
          <p className="m-0 flex items-center gap-2.5 rounded-xl bg-[#fff0f2] px-3.5 py-[11px] text-[14.5px] font-medium text-[#b3122e]" role="alert">
            {error}
          </p>
        )}
        <Button
          variant="vidrio"
          type="submit"
          disabled={enviando}
          aria-busy={enviando}
          className="mt-1.5 h-[54px] w-full gap-2.5 rounded-full px-[26px] text-[17px] font-bold"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
            e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
          }}
        >
          {enviando ? (
            <span className="size-[18px] animate-spin rounded-full border-[2.5px] border-white/35 border-t-white" aria-hidden="true" />
          ) : (
            <>
              Entrar al panel
              <svg className="size-[19px] transition-transform duration-200 group-hover/button:translate-x-1" {...linea} strokeWidth={2.4}>
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </>
          )}
        </Button>
        <p className="mt-0.5 flex items-center justify-center gap-2 text-[13px] text-(--mut)">
          <svg className="size-3.5 text-[#0b7a46]" {...linea} strokeWidth={2.2}>
            {candado}
          </svg>
          Cada comité entra solo a sus propios datos
        </p>
      </form>
    </div>
  );
}
