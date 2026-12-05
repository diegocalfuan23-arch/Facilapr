import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/apr-session";
import type { Plan } from "@/lib/planes";
import { calendarioDisponible, eventosDelComite, eventosPropios } from "@/lib/calendario";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { CalendarioVista } from "@/components/panel/calendario-vista";

export const metadata: Metadata = {
  title: "Calendario",
};

const DIA = 86_400_000;
const aIso = (d: Date) => d.toISOString().slice(0, 10);
const aFecha = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};
/** El lunes de la semana de una fecha. */
const lunes = (d: Date) => new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DIA);

export default async function CalendarioPage({ searchParams }: { searchParams: Promise<{ fecha?: string; vista?: string }> }) {
  const { apr } = await requireAdmin();
  const plan = apr.plan as Plan;
  if (!calendarioDisponible(plan)) redirect("/panel");

  const hoy = hoyEnChile();
  const pedido = await searchParams;
  const fecha = pedido.fecha && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(pedido.fecha) ? pedido.fecha : hoy;
  const ancla = aFecha(fecha);

  // La grilla va de lunes a domingo: incluye los días del mes anterior y del siguiente que caen en sus semanas.
  const primero = new Date(Date.UTC(ancla.getUTCFullYear(), ancla.getUTCMonth(), 1));
  const ultimo = new Date(Date.UTC(ancla.getUTCFullYear(), ancla.getUTCMonth() + 1, 0));
  const desde = aIso(lunes(primero));
  const hasta = aIso(new Date(ultimo.getTime() + ((7 - ultimo.getUTCDay()) % 7) * DIA));
  const en60 = aIso(new Date(aFecha(hoy).getTime() + 60 * DIA));

  const [eventos, propios, siguientes, propiosSiguientes] = await Promise.all([
    eventosDelComite(apr.id, plan, desde, hasta),
    eventosPropios(apr.id, desde, hasta),
    eventosDelComite(apr.id, plan, hoy, en60),
    eventosPropios(apr.id, hoy, en60),
  ]);

  // El próximo evento desde hoy (los feriados no cuentan): va en la tarjeta de la columna izquierda.
  const proximo = siguientes.find((e) => e.tipo !== "FERIADO" && e.desde >= hoy) ?? null;
  const propiosTodos = [...propios, ...propiosSiguientes.filter((p) => !propios.some((q) => q.id === p.id))];

  const vista = pedido.vista === "semana" || pedido.vista === "dia" ? pedido.vista : "mes";

  return <CalendarioVista key={`${desde}`} vista={vista} fecha={fecha} mes={`${fecha.slice(0, 7)}-01`} hoy={hoy} desde={desde} hasta={hasta} eventos={eventos} propios={propiosTodos} proximo={proximo} />;
}
