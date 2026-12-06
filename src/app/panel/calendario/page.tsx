import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/apr-session";
import type { Plan } from "@/lib/planes";
import { calendarioDisponible } from "@/lib/calendario";
import { datosCalendario } from "@/lib/calendario-datos";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { CalendarioVista } from "@/components/panel/calendario-vista";
import { ConsultasProvider } from "@/components/panel/consultas-provider";

// Avisar a todos los socios por WhatsApp puede tomar más que lo normal.
export const maxDuration = 300;

export const metadata: Metadata = {
  title: "Calendario",
};

export default async function CalendarioPage({ searchParams }: { searchParams: Promise<{ fecha?: string; vista?: string }> }) {
  const { apr } = await requireAdmin({ secretario: true, tesorero: true });
  const plan = apr.plan as Plan;
  if (!calendarioDisponible(plan)) redirect("/panel");

  const hoy = hoyEnChile();
  const pedido = await searchParams;
  const fecha = pedido.fecha && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(pedido.fecha) ? pedido.fecha : hoy;
  const vista = pedido.vista === "semana" || pedido.vista === "dia" ? pedido.vista : "mes";
  const datos = await datosCalendario(apr.id, plan, fecha);

  return (
    <ConsultasProvider>
      <CalendarioVista vista={vista} fecha={fecha} hoy={hoy} datos={datos} />
    </ConsultasProvider>
  );
}
