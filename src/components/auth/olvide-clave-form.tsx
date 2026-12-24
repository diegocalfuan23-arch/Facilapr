"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Mail } from "lucide-react";
import { solicitarRecuperacion } from "@/app/(auth)/olvide-clave/actions";
import { Button } from "@/components/ui/button";
import { AvisoAcceso, CampoAcceso } from "@/components/auth/campos-acceso";

const CORREO = /^\S+@\S+\.\S+$/;
const ESPERA = 60;

const flecha = <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden />;

/** Pide el correo y, al enviarlo, pasa a «Revisa tu correo» con reenvío tras una espera. */
export function OlvideClaveForm() {
  const [correo, setCorreo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [intentos, setIntentos] = useState(0);
  // El correo al que se mandó el enlace; null mientras no se haya mandado ninguno.
  const [enviadoA, setEnviadoA] = useState<string | null>(null);
  const [espera, setEspera] = useState(0);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  async function enviar(destino: string) {
    setError(null);
    if (!CORREO.test(destino)) {
      setError("Escribe el correo con el que registraste tu comité.");
      setIntentos((n) => n + 1);
      return;
    }
    setEnviando(true);
    const r = await solicitarRecuperacion(destino);
    setEnviando(false);
    if (r.ok) {
      setEnviadoA(destino);
      setEspera(ESPERA);
    } else {
      setError(r.error);
      setIntentos((n) => n + 1);
    }
  }

  if (enviadoA) {
    return (
      <div role="status" className="rv">
        <span className="grid size-14 place-items-center rounded-[18px] bg-[#efecff] text-(--brand)">
          <Mail className="size-7" aria-hidden />
        </span>
        <h1 className="mt-6">Revisa tu correo</h1>
        <p className="s">
          Te enviamos un enlace para crear una contraseña nueva a <strong className="break-all text-(--ink)">{enviadoA}</strong>. El enlace vale 1 hora. Si no lo ves, revisa también spam.
        </p>
        {error && (
          <div className="mt-5">
            <AvisoAcceso>{error}</AvisoAcceso>
          </div>
        )}
        <div className="mt-8 grid gap-3">
          <Button
            type="button"
            variant="cta"
            disabled={enviando || espera > 0}
            onClick={() => enviar(enviadoA)}
            className="h-[54px] w-full gap-2.5 rounded-full px-[26px] text-[17px] font-bold"
          >
            {enviando ? "Enviando…" : espera > 0 ? `Reenviar en ${espera} s` : "Reenviar el enlace"}
          </Button>
          <button
            type="button"
            onClick={() => {
              setEnviadoA(null);
              setCorreo("");
              setError(null);
            }}
            className="cursor-pointer text-[15px] font-semibold text-(--brand) hover:underline"
          >
            Usar otro correo
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <h1 className="rv" style={{ "--d": 0 } as React.CSSProperties}>
        ¿Olvidaste tu contraseña?
      </h1>
      <p className="s rv" style={{ "--d": 1 } as React.CSSProperties}>
        Escribe el correo de tu comité y te enviamos un enlace para crear una nueva.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          enviar(correo.trim());
        }}
        noValidate
        className={`mt-[34px] grid gap-[18px] ${intentos ? (intentos % 2 ? "shake" : "shake2") : ""}`}
      >
        <CampoAcceso
          id="email"
          name="email"
          type="email"
          label="Correo del comité"
          icono="correo"
          placeholder="tesoreria@apr-ejemplo.cl"
          value={correo}
          onChange={setCorreo}
          ok={CORREO.test(correo.trim())}
          autoComplete="email"
          inputMode="email"
          autoFocus
        />
        {error && <AvisoAcceso>{error}</AvisoAcceso>}
        <Button
          type="submit"
          variant="cta"
          disabled={enviando}
          aria-busy={enviando}
          className="mt-1.5 h-[54px] w-full gap-2.5 rounded-full px-[26px] text-[17px] font-bold"
        >
          {enviando ? (
            <>
              <span className="size-[18px] animate-spin rounded-full border-[2.5px] border-white/35 border-t-white" aria-hidden="true" />
              Enviando…
            </>
          ) : (
            <>
              Enviar enlace
              {flecha}
            </>
          )}
        </Button>
      </form>
    </>
  );
}
