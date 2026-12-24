import type { Metadata } from "next";
import Link from "next/link";
import { RegisterForm } from "@/components/auth/register-form";
import { AccesoShell } from "@/components/auth/acceso-shell";

export const metadata: Metadata = {
  alternates: { canonical: "/registro" },
  title: "Registrar mi APR — Facilapr",
  description:
    "Crea la cuenta de tu APR o SSR en Facilapr y dale a cada socio su propio panel para consultar su deuda.",
};

export default function RegistroPage() {
  return (
    <AccesoShell ancho={470} ayuda="¿Dudas para registrarte? Escríbenos" volver={{ href: "/login", texto: "Volver al acceso" }}>
      <h1 className="rv" style={{ "--d": 0 } as React.CSSProperties}>
        Registra tu comité
      </h1>
      <p className="s rv" style={{ "--d": 1 } as React.CSSProperties}>
        Crea la cuenta de tu APR o SSR y carga tus socios desde el panel.
      </p>

      <RegisterForm />

      <p className="mt-7 text-center text-[15px] text-(--mut)">
        ¿Tu comité ya tiene cuenta?{" "}
        <Link href="/login" className="font-semibold no-underline hover:underline">
          Iniciar sesión
        </Link>
      </p>
    </AccesoShell>
  );
}
