import type { Metadata } from "next";
import Link from "next/link";
import { KeyRound, ArrowRight } from "lucide-react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { AccesoShell } from "@/components/auth/acceso-shell";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Crear nueva contraseña — Facilapr",
  description: "Crea una contraseña nueva para tu cuenta de Facilapr.",
};

type Props = {
  searchParams: Promise<{ token?: string; error?: string }>;
};

export default async function ResetPasswordPage({ searchParams }: Props) {
  const { token, error } = await searchParams;

  if (!token || error) {
    return (
      <AccesoShell volver={{ href: "/login", texto: "Volver al acceso" }}>
        <div role="status" className="rv">
          <span className="grid size-14 place-items-center rounded-[18px] bg-[#fff1d6] text-[#8a5a00]">
            <KeyRound className="size-7" aria-hidden />
          </span>
          <h1 className="mt-6">Este enlace no es válido</h1>
          <p className="s">Puede que esté incompleto, que ya se haya usado o que haya vencido. Pide uno nuevo, tarda menos de un minuto.</p>
          <Link href="/olvide-clave" className={buttonVariants({ variant: "cta", className: "mt-8 h-[54px] w-full gap-2.5 rounded-full px-[26px] text-[17px] font-bold no-underline" })}>
              Pedir un enlace nuevo
              <ArrowRight className="size-[18px]" strokeWidth={2.4} aria-hidden />
            </Link>
        </div>
      </AccesoShell>
    );
  }

  return (
    <AccesoShell volver={{ href: "/login", texto: "Volver al acceso" }}>
      <ResetPasswordForm token={token} />
    </AccesoShell>
  );
}
