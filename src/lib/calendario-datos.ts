import type { Plan } from "@/lib/planes";
import { eventosDelComite, eventosPropios, type EventoCalendario } from "@/lib/calendario";
import { rangoDelMes, type EventoPropio, type TipoEvento } from "@/lib/calendario-comun";
import { tiposDelComite } from "@/lib/calendario-tipos";
import { hoyEnChile } from "@/lib/finanzas-comun";

export type DatosCalendario = {
  eventos: EventoCalendario[];
  propios: EventoPropio[];
  /** El próximo evento desde hoy (sin feriados), para la tarjeta de la columna izquierda. */
  proximo: EventoCalendario | null;
  /** Los tipos de evento del comité. */
  tipos: TipoEvento[];
};

const en60Dias = (hoy: string) => new Date(Date.parse(`${hoy}T00:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10);

/** Los eventos de las semanas del mes de `fecha`, con el próximo evento desde hoy. */
export async function datosCalendario(aprId: string, plan: Plan, fecha: string): Promise<DatosCalendario> {
  const hoy = hoyEnChile();
  const { desde, hasta } = rangoDelMes(fecha);
  const en60 = en60Dias(hoy);
  const [eventos, propios, siguientes, propiosSiguientes, tipos] = await Promise.all([
    eventosDelComite(aprId, plan, desde, hasta),
    eventosPropios(aprId, desde, hasta),
    eventosDelComite(aprId, plan, hoy, en60),
    eventosPropios(aprId, hoy, en60),
    tiposDelComite(aprId),
  ]);
  return {
    eventos,
    propios: [...propios, ...propiosSiguientes.filter((p) => !propios.some((q) => q.id === p.id))],
    proximo: siguientes.find((e) => e.tipo !== "FERIADO" && e.desde >= hoy) ?? null,
    tipos,
  };
}
