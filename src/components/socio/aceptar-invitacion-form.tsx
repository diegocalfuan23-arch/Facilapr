"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { signIn } from "@/lib/auth-client";
import { aceptarInvitacion, restablecerClaveConEnlace } from "@/app/socio/[slug]/actions";
import { BotonAcceso, CampoClaveSocio, ErrorAcceso, sacudir } from "@/components/socio/acceso/piezas";

/** El socio elige su clave con el enlace que le mandó su comité y entra a su cuenta. */
export function AceptarInvitacionForm({
  slug,
  codigo,
  base,
  modo = "invitacion",
}: {
  slug: string;
  codigo: string;
  /** Invitación nueva, o enlace para cambiar la clave de una cuenta que ya existe. */
  modo?: "invitacion" | "restablecer";
  /** Prefijo del portal (ver lib/portal-socio.ts): el panel es la base misma. */
  base: string;
}) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [clave, setClave] = useState("");
  const [repetida, setRepetida] = useState("");
  const [errores, setErrores] = useState<{ clave?: string | null; repetida?: string | null }>({});
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fallar(texto: string) {
    setEnviando(false);
    setError(texto);
    sacudir(formulario.current);
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const faltas = {
      clave: !clave ? "Elige una clave." : clave.length < 8 ? "Mínimo 8 caracteres." : null,
      repetida: clave.length >= 8 && clave !== repetida ? "Las claves no coinciden." : null,
    };
    setErrores(faltas);
    if (faltas.clave || faltas.repetida) return sacudir(formulario.current);

    setEnviando(true);
    try {
      const r = modo === "restablecer" ? await restablecerClaveConEnlace(slug, codigo, clave) : await aceptarInvitacion(slug, codigo, clave);
      if (!r.ok) return fallar(r.error);
      const { error: errorLogin } = await signIn.email({ email: r.email, password: clave });
      // Si no pudo entrar sola, la cuenta quedó creada igual: basta con entrar a mano.
      router.push(errorLogin ? `${base}/entrar` : base);
    } catch {
      fallar("No pudimos conectarnos. Inténtalo de nuevo.");
    }
  }

  return (
    <form ref={formulario} onSubmit={enviar} noValidate>
      <div className="grid gap-5">
        <CampoClaveSocio
          etiqueta={modo === "restablecer" ? "Elige tu clave nueva" : "Elige tu clave"}
          marcador="Mínimo 8 caracteres"
          nueva
          valor={clave}
          onCambio={(v) => {
            setClave(v);
            setErrores({});
          }}
          onSugerida={setRepetida}
          error={errores.clave}
        />
        <CampoClaveSocio
          id="confirmacion"
          etiqueta="Repite tu clave"
          marcador="La misma clave"
          valor={repetida}
          onCambio={(v) => {
            setRepetida(v);
            setErrores((x) => ({ ...x, repetida: null }));
          }}
          error={errores.repetida}
        />
      </div>
      <ErrorAcceso>{error}</ErrorAcceso>
      <BotonAcceso enviando={enviando} icono={LockKeyhole}>
        {modo === "restablecer" ? "Guardar y entrar" : "Crear mi cuenta y entrar"}
      </BotonAcceso>
    </form>
  );
}
