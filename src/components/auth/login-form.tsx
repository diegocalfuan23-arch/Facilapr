"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "@/lib/auth-client";

const linea = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const candado = (
  <>
    <rect x="4" y="10" width="16" height="11" rx="3" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </>
);
const CORREO = /^\S+@\S+\.\S+$/;

/** El formulario del acceso; los estilos están en app/login/acceso.css. */
export function LoginForm({ desactivada = false }: { desactivada?: boolean }) {
  const router = useRouter();
  const [correo, setCorreo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(desactivada ? "Tu acceso fue desactivado por la directiva del comité. Si crees que es un error, habla con ellos." : null);
  const [intentos, setIntentos] = useState(0);
  const [mostrar, setMostrar] = useState(false);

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

    const { error: errorLogin } = await signIn.email({ email: correo.trim(), password: clave, rememberMe: datos.get("recordar") === "on" });
    if (errorLogin) return fallar("El correo o la contraseña no coinciden. Revísalos e intenta de nuevo.");
    router.push("/panel");
  }

  return (
    // La clave cambia en cada intento fallido para que el sacudón se repita.
    <div className="rv" style={{ "--d": 2 } as React.CSSProperties}>
      <form onSubmit={enviar} noValidate className={intentos ? (intentos % 2 ? "shake" : "shake2") : undefined}>
        <label>
          Correo del comité
          <span className="fld">
            <svg className="ic" {...linea}>
              <rect x="3" y="5" width="18" height="14" rx="3" />
              <path d="m4 7 8 6 8-6" />
            </svg>
            <input name="email" type="email" autoComplete="username" inputMode="email" placeholder="comite@correo.cl" value={correo} onChange={(e) => setCorreo(e.target.value)} />
            <span className={CORREO.test(correo.trim()) ? "ok on" : "ok"} aria-hidden="true">
              <svg {...linea} strokeWidth={3.2}>
                <path d="m5 12 5 5 9-10" />
              </svg>
            </span>
          </span>
        </label>
        <label>
          <span className="lr">
            Contraseña
            <Link href="/olvide-clave">¿La olvidaste?</Link>
          </span>
          <span className="fld">
            <svg className="ic" {...linea}>
              {candado}
            </svg>
            <input name="password" type={mostrar ? "text" : "password"} autoComplete="current-password" placeholder="Tu contraseña" />
            <button className="eye" type="button" aria-label={mostrar ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setMostrar((v) => !v)}>
              <svg {...linea}>
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          </span>
        </label>
        <label className="rem">
          <input name="recordar" type="checkbox" defaultChecked /> Mantener la sesión en este equipo
        </label>
        {error && (
          <p className="err on" role="alert">
            {error}
          </p>
        )}
        <button
          className={enviando ? "btn lg lb go load" : "btn lg lb go"}
          type="submit"
          disabled={enviando}
          aria-busy={enviando}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
            e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
          }}
        >
          <span className="spin" aria-hidden="true" />
          <span className="lbl">Entrar al panel</span>
          <svg {...linea} strokeWidth={2.4}>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
        <p className="sec">
          <svg {...linea} strokeWidth={2.2}>
            {candado}
          </svg>
          Cada comité entra solo a sus propios datos
        </p>
      </form>
    </div>
  );
}
