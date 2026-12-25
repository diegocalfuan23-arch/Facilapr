"use client";

import { useRef, useState } from "react";
import { Check, CircleCheck, Clock3, Send } from "lucide-react";
import { solicitarAcceso } from "@/app/socio/[slug]/actions";
import { BotonAcceso, CampoClaveSocio, CampoRut, Enviado, ErrorAcceso, errorDeRut, NotaAcceso, OtraPantalla, sacudir, Titulo } from "@/components/socio/acceso/piezas";

/** El socio pide su acceso: queda en espera hasta que el comité lo apruebe. */
export function SolicitarAccesoForm({ slug, base, comite }: { slug: string; base: string; comite: string }) {
  const formulario = useRef<HTMLFormElement>(null);
  const [rut, setRut] = useState("");
  const [clave, setClave] = useState("");
  const [errores, setErrores] = useState<{ rut?: string | null; clave?: string | null }>({});
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const faltas = { rut: errorDeRut(rut), clave: !clave ? "Crea una clave." : clave.length < 8 ? "Mínimo 8 caracteres." : null };
    setErrores(faltas);
    if (faltas.rut || faltas.clave) return sacudir(formulario.current);

    setEnviando(true);
    const datos = new FormData();
    datos.set("rut", rut);
    datos.set("clave", clave);
    const r = await solicitarAcceso(slug, null, datos).catch(() => ({ ok: false as const, error: "No pudimos conectarnos. Inténtalo de nuevo." }));
    setEnviando(false);
    if (r.ok) return setEnviada(true);
    setError(r.error);
    sacudir(formulario.current);
  }

  if (enviada) {
    return (
      <Enviado
        icono={Send}
        titulo="Solicitud enviada"
        texto={`${comite} revisará tus datos.`}
        volver={`${base}/entrar`}
        pasos={[
          { t: "Solicitud enviada", s: `RUT ${rut}`, icono: Check },
          { t: "El comité la revisa", s: "Confirma que eres socio", icono: Clock3 },
          { t: "Entras con tu RUT y clave", s: "Apenas la apruebe", icono: CircleCheck },
        ]}
      />
    );
  }

  return (
    <>
      <Titulo titulo="Crea tu acceso" texto="Usa el RUT con que estás inscrito en el comité." />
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
          <CampoClaveSocio
            etiqueta="Crea una clave"
            marcador="Mínimo 8 caracteres"
            nueva
            valor={clave}
            onCambio={(v) => {
              setClave(v);
              setErrores((x) => ({ ...x, clave: null }));
            }}
            error={errores.clave}
          />
        </div>
        <ErrorAcceso>{error}</ErrorAcceso>
        <BotonAcceso enviando={enviando} icono={Send}>
          Solicitar acceso
        </BotonAcceso>
        <NotaAcceso>El comité revisa tu solicitud antes de activarla.</NotaAcceso>
      </form>
      <OtraPantalla texto="¿Ya tienes acceso?" href={`${base}/entrar`} enlace="Entra aquí" />
    </>
  );
}
