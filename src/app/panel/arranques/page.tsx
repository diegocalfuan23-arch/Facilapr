import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { listarPersonasConArranques } from "@/lib/arranques";
import { ArranquesVista } from "@/components/panel/arranques-vista";
import { ConsultasProvider } from "@/components/panel/consultas-provider";

export const metadata: Metadata = {
  title: "Arranques",
};

export default async function ArranquesPage() {
  const { apr } = await requireAdmin();

  // Un plan que no incluye este módulo no lo tiene: no se muestra ni por la dirección directa.
  if (!puede(apr.plan as Plan, "arranques")) redirect("/panel");

  const { personas, siguiente } = await listarPersonasConArranques(apr.id);
  return (
    <ConsultasProvider>
      <ArranquesVista personas={personas} siguiente={siguiente} ivaComite={apr.incluyeIva} />
    </ConsultasProvider>
  );
}
