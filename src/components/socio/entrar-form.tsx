"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { signIn } from "@/lib/auth-client";
import { correoParaLogin } from "@/app/socio/[slug]/actions";
import { BotonAcceso, CampoClaveSocio, CampoRut, ErrorAcceso, errorDeRut, OtraPantalla, sacudir, Titulo } from "@/components/socio/acceso/piezas";

const SIN_CONEXION = "No pudimos conectarnos. Inténtalo de nuevo.";

export function EntrarSocioForm({ slug, base }: { slug: string; base: string }) {
  const router = useRouter();
  const formulario = useRef<HTMLFormElement>(null);
  const [rut, setRut] = useState("");
  const [clave, setClave] = useState("");
  const [errores, setErrores] = useState<{ rut?: string | null; clave?: string | null }>({});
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
    const faltas = { rut: errorDeRut(rut), clave: clave ? null : "Escribe tu clave." };
    setErrores(faltas);
    if (faltas.rut || faltas.clave) return sacudir(formulario.current);

    setEnviando(true);
    try {
      // El RUT no es lo que Better Auth espera como identificador: se traduce
      // primero al correo sintético del socio en este comité.
      const resuelto = await correoParaLogin(slug, rut);
      if (!resuelto.ok) return fallar(resuelto.error);

      const { error: errorLogin } = await signIn.email({ email: resuelto.email, password: clave });
      if (errorLogin) return fallar("RUT o clave incorrectos, o tu solicitud todavía no ha sido aprobada.");
      router.push(base);
    } catch {
      fallar(SIN_CONEXION);
    }
  }

  return (
    <>
      <Titulo titulo="Entra a tu cuenta" texto="Usa tu RUT y tu clave." />
      <form ref={formulario} onSubmit={enviar} noValidate>
        <div className="grid gap-5">
          <CampoRut
            valor={rut}
            onCambio={(v) => {
              setRut(v);
              setErrores((x) => ({ ...x, rut: null }));
            }}
            error={errores.rut}
          />
          <div>
            <CampoClaveSocio
              etiqueta="Clave"
              marcador="Tu clave"
              actual
              valor={clave}
              onCambio={(v) => {
                setClave(v);
                setErrores((x) => ({ ...x, clave: null }));
              }}
              error={errores.clave}
            />
            <p className="mt-2 text-right">
              <Link href={`${base}/no-puedo-entrar`} prefetch className="text-[13.5px] font-semibold text-[#3A0CE3] underline-offset-4 hover:underline">
                ¿Olvidaste tu clave?
              </Link>
            </p>
          </div>
        </div>
        <ErrorAcceso>{error}</ErrorAcceso>
        <BotonAcceso enviando={enviando} icono={LockKeyhole}>
          Entrar
        </BotonAcceso>
      </form>
      <OtraPantalla texto="¿Primera vez aquí?" href={`${base}/solicitar`} enlace="Crea tu acceso" />
    </>
  );
}
