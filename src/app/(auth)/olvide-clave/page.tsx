import type { Metadata } from "next";
import { OlvideClaveForm } from "@/components/auth/olvide-clave-form";
import { AccesoShell } from "@/components/auth/acceso-shell";

export const metadata: Metadata = {
  title: "Recuperar contraseña — Facilapr",
  description: "Recupera el acceso a la cuenta de tu comité en Facilapr.",
};

export default function OlvideClavePage() {
  return (
    <AccesoShell volver={{ href: "/login", texto: "Volver al acceso" }}>
      <OlvideClaveForm />
    </AccesoShell>
  );
}
