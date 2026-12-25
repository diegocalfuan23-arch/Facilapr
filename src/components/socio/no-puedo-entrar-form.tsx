"use client";

import { useRef, useState } from "react";
import { BellRing, Check, Clock3, KeyRound } from "lucide-react";
import { avisarNoPuedoEntrar } from "@/app/socio/[slug]/actions";
import { BotonAcceso, CampoRut, Enviado, ErrorAcceso, errorDeRut, NotaAcceso, OtraPantalla, sacudir, Titulo } from "@/components/socio/acceso/piezas";

/** El socio que no puede entrar escribe su RUT y su comité recibe el aviso. */
export function NoPuedoEntrarForm({ slug, base, comite }: { slug: string; base: string; comite: string }) {
  const formulario = useRef<HTMLFormElement>(null);
  const [rut, setRut] = useState("");
  const [errorRut, setErrorRut] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const falta = errorDeRut(rut);
    setErrorRut(falta);
    if (falta) return sacudir(formulario.current);

    setEnviando(true);
    const r = await avisarNoPuedoEntrar(slug, rut).catch(() => ({ ok: false }));
    setEnviando(false);
    if (r.ok) return setEnviado(true);
    setError("No pudimos enviar el aviso. Inténtalo de nuevo.");
    sacudir(formulario.current);
  }

  if (enviado) {
    return (
      <Enviado
        icono={BellRing}
        titulo="Le avisamos al comité"
        texto={`${comite} revisará tu aviso.`}
        volver={`${base}/entrar`}
        pasos={[
          { t: "Aviso enviado", s: `RUT ${rut}`, icono: Check },
          { t: "El comité lo revisa", s: "Confirma que eres socio", icono: Clock3 },
          { t: "Recibes un enlace", s: "Por WhatsApp, para elegir tu clave", icono: KeyRound },
        ]}
      />
    );
  }

  return (
    <>
      <Titulo titulo="¿No puedes entrar?" texto="Escribe tu RUT y le avisamos al comité." />
      <form ref={formulario} onSubmit={enviar} noValidate>
        <CampoRut
          valor={rut}
          onCambio={(v) => {
            setRut(v);
            setErrorRut(null);
          }}
          error={errorRut}
        />
        <ErrorAcceso>{error}</ErrorAcceso>
        <BotonAcceso enviando={enviando} icono={BellRing}>
          Avisar al comité
        </BotonAcceso>
        <NotaAcceso>El comité te manda un enlace para elegir una clave nueva.</NotaAcceso>
      </form>
      <OtraPantalla texto="¿Te acordaste?" href={`${base}/entrar`} enlace="Entra aquí" />
    </>
  );
}
