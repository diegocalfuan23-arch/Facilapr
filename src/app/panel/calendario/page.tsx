import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/apr-session";
import type { Plan } from "@/lib/planes";
import { calendarioDisponible, eventosDelComite } from "@/lib/calendario";
import { urlCalendario } from "@/lib/calendario-enlace";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { CalendarioVista } from "@/components/panel/calendario-vista";

export const metadata: Metadata = {
  title: "Calendario",
};

const aIso = (d: Date) => d.toISOString().slice(0, 10);

export default async function CalendarioPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { apr } = await requireAdmin();
  const plan = apr.plan as Plan;
  if (!calendarioDisponible(plan)) redirect("/panel");

  const hoy = hoyEnChile();
  const { mes: pedido } = await searchParams;
  const mes = pedido && /^\d{4}-(0[1-9]|1[0-2])$/.test(pedido) ? pedido : hoy.slice(0, 7);

  // La grilla va de lunes a domingo: incluye los días del mes anterior y del siguiente que caen en sus semanas.
  const [a, m] = mes.split("-").map(Number);
  const primero = new Date(Date.UTC(a, m - 1, 1));
  const ultimo = new Date(Date.UTC(a, m, 0));
  const desde = aIso(new Date(primero.getTime() - ((primero.getUTCDay() + 6) % 7) * 86_400_000));
  const hasta = aIso(new Date(ultimo.getTime() + ((7 - ultimo.getUTCDay()) % 7) * 86_400_000));

  const eventos = await eventosDelComite(apr.id, plan, desde, hasta);

  // La clave reinicia el día elegido al cambiar de mes.
  return <CalendarioVista key={mes} mes={mes} hoy={hoy} desde={desde} hasta={hasta} eventos={eventos} enlace={urlCalendario(apr.id)} />;
}
