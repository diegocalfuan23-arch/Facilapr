import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireFinanzas } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { mesValido } from "@/lib/finanzas";
import { datosConciliacion } from "@/lib/conciliacion";
import { ConciliacionVista } from "@/components/panel/conciliacion-vista";

export const metadata: Metadata = {
  title: "Conciliación bancaria",
};

export default async function ConciliacionPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { user, apr } = await requireFinanzas({ lectura: true });
  // Un plan que no incluye este módulo no lo tiene: no se muestra ni por la dirección directa.
  if (!puede(apr.plan as Plan, "finanzas")) redirect("/panel");

  const mes = mesValido((await searchParams).mes);
  const datos = await datosConciliacion(apr.id, mes);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[28px] leading-tight font-semibold tracking-tight">Conciliación bancaria</h1>
      <ConciliacionVista key={mes} datos={datos} soloLectura={user.rol === "REVISOR"} />
    </div>
  );
}
