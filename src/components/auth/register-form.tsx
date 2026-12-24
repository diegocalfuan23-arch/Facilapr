"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { signUp } from "@/lib/auth-client";
import { normalizarRut, rutValido } from "@/lib/formato";
import { CARGOS } from "@/lib/cargos";
import { origenGuardado } from "@/lib/origen";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AvisoAcceso, CampoAcceso, ClaveAcceso, Pasos } from "@/components/auth/campos-acceso";

const CORREO = /^\S+@\S+\.\S+$/;

/** Agrupa mientras se escribe: 765432109 → 76.543.210-9 */
function formatearMientrasEscribe(valor: string) {
  const limpio = valor.replace(/[^\dkK]/g, "").toUpperCase().slice(0, 9);
  if (limpio.length < 2) return limpio;
  const cuerpo = limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${cuerpo}-${limpio.slice(-1)}`;
}

type Errores = Partial<Record<"apr" | "rutComite" | "comuna" | "responsable" | "cargo" | "email" | "telefono" | "password", string>>;

/** Registro en dos pasos: primero el comité, luego quién lo administra y la clave. */
export function RegisterForm() {
  const router = useRouter();
  const [paso, setPaso] = useState(1);
  const [apr, setApr] = useState("");
  const [rut, setRut] = useState("");
  const [comuna, setComuna] = useState("");
  const [responsable, setResponsable] = useState("");
  const [cargo, setCargo] = useState("");
  const [email, setEmail] = useState("");
  const [telefono, setTelefono] = useState("");
  const [clave, setClave] = useState("");
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [intentos, setIntentos] = useState(0);

  const fallar = (e: Errores, general: string | null = null) => {
    setErrores(e);
    setErrorGeneral(general);
    setIntentos((n) => n + 1);
  };

  function validarPaso1(): Errores {
    const e: Errores = {};
    if (!apr.trim()) e.apr = "Escribe el nombre del APR o SSR.";
    if (!normalizarRut(rut)) e.rutComite = "Escribe el RUT del comité.";
    if (!comuna.trim()) e.comuna = "Escribe la comuna.";
    return e;
  }

  function validarPaso2(): Errores {
    const e: Errores = {};
    if (!responsable.trim()) e.responsable = "Escribe tu nombre y apellido.";
    if (!cargo) e.cargo = "Elige tu cargo en el comité.";
    if (!CORREO.test(email.trim())) e.email = "Escribe un correo válido.";
    // El WhatsApp sirve para ayudarles a empezar: se pide un número real (al menos 8 dígitos).
    if (telefono.replace(/\D/g, "").length < 8) e.telefono = "Escribe un WhatsApp o teléfono, con al menos 8 dígitos.";
    if (clave.length < 8) e.password = "La contraseña necesita al menos 8 caracteres.";
    return e;
  }

  function siguiente() {
    const e = validarPaso1();
    if (Object.keys(e).length) return fallar(e);
    setErrores({});
    setErrorGeneral(null);
    setPaso(2);
  }

  async function enviar(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (paso === 1) return siguiente();

    const e = validarPaso2();
    if (Object.keys(e).length) return fallar(e);
    setErrores({});
    setErrorGeneral(null);
    setEnviando(true);

    const { error } = await signUp.email({
      email: email.trim(),
      password: clave,
      name: responsable.trim(),
      apr: apr.trim(),
      rutComite: rut,
      comuna: comuna.trim(),
      cargo,
      telefono: telefono.trim(),
      origen: origenGuardado(),
    });

    if (error) {
      setEnviando(false);
      return fallar({}, error.message ?? "No pudimos crear la cuenta. Revisa los datos e inténtalo otra vez.");
    }

    router.push("/panel");
  }

  return (
    <form onSubmit={enviar} noValidate>
      <Pasos
        pasos={["Tu comité", "Responsable"]}
        actual={paso}
        onVolver={(n) => {
          setErrores({});
          setErrorGeneral(null);
          setPaso(n);
        }}
      />

      <div key={paso} className={`mt-7 grid gap-[18px] ${intentos ? (intentos % 2 ? "shake" : "shake2") : ""}`}>
        {paso === 1 ? (
          <>
            <CampoAcceso
              id="apr"
              name="apr"
              label="Nombre del APR o SSR"
              icono="comite"
              placeholder="Ej: APR Pitrelahué"
              value={apr}
              onChange={setApr}
              ok={apr.trim().length > 2}
              error={errores.apr}
              autoFocus
              autoComplete="organization"
            />
            <CampoAcceso
              id="rutComite"
              name="rutComite"
              label="RUT del comité"
              icono="rut"
              placeholder="76.543.210-9"
              value={rut}
              onChange={(v) => setRut(formatearMientrasEscribe(v))}
              ok={rutValido(rut)}
              error={errores.rutComite}
              inputMode="text"
              autoComplete="off"
            />
            <CampoAcceso
              id="comuna"
              name="comuna"
              label="Comuna"
              icono="lugar"
              placeholder="Ej: Freire"
              value={comuna}
              onChange={setComuna}
              ok={comuna.trim().length > 2}
              error={errores.comuna}
              autoComplete="address-level2"
            />
          </>
        ) : (
          <>
            <CampoAcceso
              id="responsable"
              name="responsable"
              label="Nombre del responsable"
              icono="persona"
              placeholder="Nombre y apellido"
              value={responsable}
              onChange={setResponsable}
              ok={responsable.trim().split(/\s+/).length >= 2}
              error={errores.responsable}
              autoFocus
              autoComplete="name"
            />
            <div className="grid gap-2">
              <Label htmlFor="cargo" className="text-[14.5px] font-semibold">
                Cargo en el comité
              </Label>
              <Select items={CARGOS} value={cargo} onValueChange={(v) => setCargo(v ?? "")}>
                <SelectTrigger
                  id="cargo"
                  aria-invalid={errores.cargo ? true : undefined}
                  className="h-[54px] w-full rounded-[14px] border-[1.5px] border-(--line) bg-[#f7f6fd] px-4 text-base text-(--ink) shadow-none focus-visible:border-(--brand) focus-visible:ring-4 focus-visible:ring-[rgba(54,7,243,.12)] aria-invalid:border-[#d0475a] dark:bg-[#f7f6fd]"
                >
                  <SelectValue placeholder="Selecciona un cargo" />
                </SelectTrigger>
                <SelectContent>
                  {CARGOS.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errores.cargo && <p className="m-0 text-[13.5px] font-medium text-[#b3122e]">{errores.cargo}</p>}
            </div>
            <CampoAcceso
              id="email"
              name="email"
              type="email"
              label="Correo del comité"
              icono="correo"
              placeholder="tesoreria@apr-ejemplo.cl"
              value={email}
              onChange={setEmail}
              ok={CORREO.test(email.trim())}
              error={errores.email}
              autoComplete="email"
              inputMode="email"
            />
            <CampoAcceso
              id="telefono"
              name="telefono"
              type="tel"
              label="WhatsApp o teléfono de contacto"
              icono="telefono"
              placeholder="+56 9 1234 5678"
              value={telefono}
              onChange={setTelefono}
              ok={telefono.replace(/\D/g, "").length >= 8}
              error={errores.telefono}
              autoComplete="tel"
              inputMode="tel"
            />
            <ClaveAcceso id="password" name="password" label="Contraseña" value={clave} onChange={setClave} error={errores.password} />
          </>
        )}

        {errorGeneral && <AvisoAcceso>{errorGeneral}</AvisoAcceso>}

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
              Creando cuenta…
            </>
          ) : (
            <>
              {paso === 1 ? "Continuar" : "Crear cuenta del comité"}
              <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden />
            </>
          )}
        </Button>

        {paso === 2 && (
          <p className="m-0 text-center text-[13px] leading-relaxed text-(--mut)">
            Al crear la cuenta aceptas los{" "}
            <Link href="/terminos" className="font-semibold no-underline hover:underline">
              términos de uso
            </Link>{" "}
            y la{" "}
            <Link href="/privacidad" className="font-semibold no-underline hover:underline">
              política de privacidad
            </Link>
            .
          </p>
        )}
      </div>
    </form>
  );
}
