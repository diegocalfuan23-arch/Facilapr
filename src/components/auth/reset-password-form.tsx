"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, KeyRound } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button, buttonVariants } from "@/components/ui/button";
import { AvisoAcceso, ClaveAcceso } from "@/components/auth/campos-acceso";

/** Crea la clave nueva con el token del enlace; al terminar muestra «Contraseña actualizada». */
export function ResetPasswordForm({ token }: { token: string }) {
  const [clave, setClave] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorConfirmar, setErrorConfirmar] = useState<string | undefined>();
  const [errorClave, setErrorClave] = useState<string | undefined>();
  const [intentos, setIntentos] = useState(0);
  const [listo, setListo] = useState(false);

  const coinciden = confirmacion.length > 0 && confirmacion === clave;

  const fallar = () => setIntentos((n) => n + 1);

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setErrorClave(undefined);
    setErrorConfirmar(undefined);

    if (clave.length < 8) {
      setErrorClave("La contraseña necesita al menos 8 caracteres.");
      return fallar();
    }
    if (clave !== confirmacion) {
      setErrorConfirmar("Las contraseñas no coinciden.");
      return fallar();
    }

    setEnviando(true);
    const { error: errorReset } = await authClient.resetPassword({ newPassword: clave, token });
    setEnviando(false);

    if (errorReset) {
      setError("Este enlace ya venció o no es válido. Pide uno nuevo.");
      return fallar();
    }
    setListo(true);
  }

  if (listo) {
    return (
      <div role="status" className="rv">
        <span className="grid size-14 place-items-center rounded-[18px] bg-[#e3f7ec] text-[#0b7a46]">
          <Check className="size-7" strokeWidth={3} aria-hidden />
        </span>
        <h1 className="mt-6">Contraseña actualizada</h1>
        <p className="s">Ya puedes entrar al panel de tu comité con tu contraseña nueva.</p>
        <Link href="/login" className={buttonVariants({ variant: "cta", className: "mt-8 h-[54px] w-full gap-2.5 rounded-full px-[26px] text-[17px] font-bold no-underline" })}>
            Entrar al panel
            <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden />
          </Link>
      </div>
    );
  }

  return (
    <>
      <h1 className="rv" style={{ "--d": 0 } as React.CSSProperties}>
        Crea tu contraseña nueva
      </h1>
      <p className="s rv" style={{ "--d": 1 } as React.CSSProperties}>
        Usa una que no hayas usado antes en el comité.
      </p>
      <form onSubmit={enviar} noValidate className={`mt-[34px] grid gap-[18px] ${intentos ? (intentos % 2 ? "shake" : "shake2") : ""}`}>
        <ClaveAcceso
          id="password"
          name="password"
          label="Contraseña nueva"
          value={clave}
          onChange={setClave}
          onSugerida={setConfirmacion}
          error={errorClave}
        />
        <div className="grid gap-2">
          <ClaveAcceso
            id="confirmacion"
            name="confirmacion"
            label="Repite la contraseña"
            placeholder="Escríbela otra vez"
            value={confirmacion}
            onChange={setConfirmacion}
            sugerir={false}
            medidor={false}
            error={errorConfirmar}
          />
          <p
            className={`m-0 flex items-center gap-1.5 text-[13px] font-semibold transition-opacity ${confirmacion ? "opacity-100" : "opacity-0"} ${coinciden ? "text-[#1f9d5c]" : "text-[#a19eba]"}`}
            aria-live="polite"
          >
            {coinciden ? <Check className="size-4" strokeWidth={2.8} aria-hidden /> : <KeyRound className="size-4" aria-hidden />}
            {coinciden ? "Las contraseñas coinciden" : "Todavía no coinciden"}
          </p>
        </div>

        {error && (
          <AvisoAcceso>
            {error}{" "}
            <Link href="/olvide-clave" className="font-bold no-underline hover:underline">
              Pedir otro
            </Link>
          </AvisoAcceso>
        )}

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
              Guardando…
            </>
          ) : (
            <>
              Guardar contraseña
              <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden />
            </>
          )}
        </Button>
      </form>
    </>
  );
}
