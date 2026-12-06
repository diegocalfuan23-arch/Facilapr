import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { aprDeInvitacion } from "@/lib/invitaciones";
import { InvitacionForm } from "@/components/auth/invitacion-form";

export const metadata: Metadata = {
  title: "Unirme a mi comité — Facilapr",
};

export default async function InvitacionPage({
  params,
}: {
  params: Promise<{ codigo: string }>;
}) {
  const { codigo } = await params;
  const apr = await aprDeInvitacion(codigo);

  if (!apr) {
    return (
      <div className="w-full max-w-[440px] text-center">
        <h1 className="text-[1.4rem] font-semibold tracking-tight">
          Invitación no válida
        </h1>
        <p className="mt-2 text-[0.95rem] text-muted-foreground">
          Este enlace ya se usó o venció. Pide al administrador de tu comité
          que te envíe uno nuevo desde el panel.
        </p>
      </div>
    );
  }

  const cargo = apr.rol === "TESORERO" ? "tesorero" : apr.rol === "REVISOR" ? "revisor de cuentas" : apr.rol === "SECRETARIO" ? "secretario" : "operador";
  const texto =
    apr.rol === "TESORERO"
      ? "Crea tu cuenta para llevar las finanzas del comité: pagos, caja, compras e inventario."
      : apr.rol === "SECRETARIO"
        ? "Crea tu cuenta para llevar el calendario, las conversaciones con los socios, los pagos, las boletas y las lecturas."
        : apr.rol === "REVISOR"
        ? "Crea tu cuenta para revisar las finanzas del comité: pagos, caja, compras y rendiciones. Solo lectura."
        : "Crea tu cuenta para cargar lecturas de terreno. El administrador del comité revisa y aprueba cada lectura antes de que se cobre.";

  return (
    <div className="w-full max-w-[440px]">
      <h1 className="text-[1.4rem] font-semibold tracking-tight">
        Únete como {cargo} de {apr.nombre}
      </h1>
      <p className="mt-2 text-[0.95rem] text-muted-foreground">{texto}</p>

      <InvitacionForm codigo={codigo} apr={apr} cargo={cargo} />
    </div>
  );
}
