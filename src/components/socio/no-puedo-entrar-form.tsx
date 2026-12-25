"use client";

import { useRef, useState } from "react";
import { BellRing, Check, Clock3, KeyRound } from "lucide-react";
import { avisarNoPuedoEntrar } from "@/app/socio/[slug]/actions";
import { BotonAcceso, CampoRut, Enviado, ErrorAcceso, errorDeRut, NotaAcceso, OtraPantalla, sacudir, Titulo } from "@/components/socio/acceso/piezas";
import type { MotivoAcceso } from "@/lib/solicitudes-comun";
import { cn } from "@/lib/utils";

const OPCIONES: { id: MotivoAcceso; texto: string }[] = [
  { id: "clave", texto: "Olvidé mi clave" },
  { id: "rut", texto: "No me reconoce" },
  { id: "otro", texto: "Otro" },
];

/** El socio que no puede entrar escribe su RUT y su comité recibe el aviso. */
export function NoPuedoEntrarForm({ slug, base, comite }: { slug: string; base: string; comite: string }) {
  const formulario = useRef<HTMLFormElement>(null);
  const [rut, setRut] = useState("");
  const [motivo, setMotivo] = useState<MotivoAcceso>("clave");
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
    const r = await avisarNoPuedoEntrar(slug, rut, motivo).catch(() => ({ ok: false }));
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
          motivo === "clave" ? { t: "Recibes un enlace", s: "Por WhatsApp, para elegir tu clave", icono: KeyRound } : { t: "Te ayuda a entrar", s: "Al teléfono que tiene anotado", icono: KeyRound },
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
        <div className="mt-5 grid gap-1.5">
          <p id="motivo" className="text-[14px] font-semibold text-[#2a2745]">
            ¿Qué pasó?
          </p>
          <div role="radiogroup" aria-labelledby="motivo" className="flex gap-0.5 rounded-xl bg-[#f3f1fb] p-1">
            {OPCIONES.map((o) => (
              <label
                key={o.id}
                className={cn(
                  "relative flex h-9 flex-1 cursor-pointer items-center justify-center rounded-lg px-1 text-[13px] font-medium whitespace-nowrap transition-[color,box-shadow] has-focus-visible:ring-[3px] has-focus-visible:ring-[#3A0CE3]/20",
                  motivo === o.id ? "bg-white font-semibold text-[#1d0f86] shadow-[0_1px_3px_rgb(29_15_134/0.14)]" : "text-[#6f6b8f] hover:text-[#1d0f86]"
                )}
              >
                <input type="radio" name="motivo" value={o.id} checked={motivo === o.id} onChange={() => setMotivo(o.id)} className="sr-only" />
                {o.texto}
              </label>
            ))}
          </div>
        </div>
        <ErrorAcceso>{error}</ErrorAcceso>
        <BotonAcceso enviando={enviando} icono={BellRing}>
          Avisar al comité
        </BotonAcceso>
        <NotaAcceso>{motivo === "clave" ? "El comité te manda un enlace para elegir una clave nueva." : "El comité revisa tus datos y te contacta."}</NotaAcceso>
      </form>
      <OtraPantalla texto="¿Te acordaste?" href={`${base}/entrar`} enlace="Entra aquí" />
    </>
  );
}
