import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/apr-session";
import type { Plan } from "@/lib/planes";
import { calendarioDisponible, eventosDelComite, eventosPropios } from "@/lib/calendario";
import { urlCalendario } from "@/lib/calendario-enlace";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { CalendarioVista, type Vista } from "@/components/panel/calendario-vista";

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

export default async function CalendarioPage({ searchParams }: { searchParams: Promise<{ vista?: string; fecha?: string }> }) {
  const { apr } = await requireAdmin();
  const plan = apr.plan as Plan;
  if (!calendarioDisponible(plan)) redirect("/panel");

  const hoy = hoyEnChile();
  const pedido = await searchParams;
  const vista: Vista = pedido.vista === "semana" || pedido.vista === "agenda" ? pedido.vista : "mes";
  const fecha = pedido.fecha && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(pedido.fecha) ? pedido.fecha : hoy;
  const ancla = aFecha(fecha);

  let desde: string;
  let hasta: string;
  if (vista === "mes") {
    // La grilla va de lunes a domingo: incluye los días del mes anterior y del siguiente que caen en sus semanas.
    const primero = new Date(Date.UTC(ancla.getUTCFullYear(), ancla.getUTCMonth(), 1));
    const ultimo = new Date(Date.UTC(ancla.getUTCFullYear(), ancla.getUTCMonth() + 1, 0));
    desde = aIso(lunes(primero));
    hasta = aIso(new Date(ultimo.getTime() + ((7 - ultimo.getUTCDay()) % 7) * DIA));
  } else if (vista === "semana") {
    desde = aIso(lunes(ancla));
    hasta = aIso(new Date(lunes(ancla).getTime() + 6 * DIA));
  } else {
    desde = fecha;
    hasta = aIso(new Date(ancla.getTime() + 59 * DIA));
  }

  const [eventos, propios] = await Promise.all([eventosDelComite(apr.id, plan, desde, hasta), eventosPropios(apr.id, desde, hasta)]);

  // La clave reinicia el día elegido al cambiar de período.
  return (
    <CalendarioVista
      key={`${vista}-${desde}`}
      vista={vista}
      fecha={fecha}
      hoy={hoy}
      desde={desde}
      hasta={hasta}
      eventos={eventos}
      propios={propios}
      enlace={urlCalendario(apr.id)}
    />
  );
}
