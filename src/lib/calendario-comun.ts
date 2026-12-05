/** Lo del calendario que usan tanto el servidor como la pantalla (sin base de datos). */

export const CATEGORIAS_EVENTO = [
  { valor: "ASAMBLEA", texto: "Asamblea" },
  { valor: "REUNION", texto: "Reunión" },
  { valor: "VISITA", texto: "Visita" },
  { valor: "MANTENCION", texto: "Mantención" },
  { valor: "PLAZO", texto: "Plazo o trámite" },
  { valor: "OTRO", texto: "Otro" },
] as const;

export const REPETICIONES = [
  { valor: "NO", texto: "No se repite" },
  { valor: "DIARIA", texto: "Cada día" },
  { valor: "SEMANAL", texto: "Cada semana" },
  { valor: "MENSUAL", texto: "Cada mes" },
  { valor: "ANUAL", texto: "Cada año" },
] as const;

export type Repeticion = (typeof REPETICIONES)[number]["valor"];

/** Un evento anotado a mano, tal como se guarda: lo que necesita el formulario para editarlo. */
export type EventoPropio = {
  id: string;
  titulo: string;
  categoria: string;
  descripcion: string | null;
  lugar: string | null;
  fecha: string;
  fechaFin: string;
  hora: string | null;
  horaFin: string | null;
  repetir: Repeticion;
  repetirHasta: string | null;
  avisoSocios: AvisoSocios | null;
  /** Cuándo se les avisó a los socios por WhatsApp (ISO), si ya se hizo. */
  avisadoAt: string | null;
};

export const AVISOS_SOCIOS = [
  { valor: "AL_CREAR", texto: "Al crear" },
  { valor: "ANTES", texto: "1 día antes" },
  { valor: "AMBOS", texto: "Ambos" },
] as const;
export type AvisoSocios = (typeof AVISOS_SOCIOS)[number]["valor"];

const aUtc = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  return Date.UTC(a, m - 1, d);
};
const aIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DIA = 86_400_000;

/**
 * Los días en que empieza cada repetición de un evento y que tocan el rango `desde`–`hasta`. Un evento mensual
 * del 31 se salta los meses que no tienen 31, y uno anual del 29 de febrero, los años no bisiestos (como Google).
 */
export function inicios(e: Pick<EventoPropio, "fecha" | "fechaFin" | "repetir" | "repetirHasta">, desde: string, hasta: string): string[] {
  const dura = Math.max(0, Math.round((aUtc(e.fechaFin) - aUtc(e.fecha)) / DIA));
  const tope = e.repetirHasta && e.repetirHasta < hasta ? e.repetirHasta : hasta;
  // Una repetición sirve si su último día no es anterior a `desde`.
  const sirve = (inicio: string) => aIso(aUtc(inicio) + dura * DIA) >= desde;
  if (e.repetir === "NO") return e.fecha <= hasta && sirve(e.fecha) ? [e.fecha] : [];

  const lista: string[] = [];
  const [a0, m0, d0] = e.fecha.split("-").map(Number);
  // Se parte cerca de `desde` para no recorrer años de repeticiones que ya pasaron.
  const primerCandidato = aIso(Math.max(aUtc(e.fecha), aUtc(desde) - (dura + 1) * DIA));
  if (e.repetir === "DIARIA" || e.repetir === "SEMANAL") {
    const paso = e.repetir === "DIARIA" ? 1 : 7;
    const saltos = Math.ceil((aUtc(primerCandidato) - aUtc(e.fecha)) / DIA / paso);
    for (let k = Math.max(0, saltos); ; k++) {
      const inicio = aIso(aUtc(e.fecha) + k * paso * DIA);
      if (inicio > tope || lista.length > 400) break;
      if (sirve(inicio)) lista.push(inicio);
    }
    return lista;
  }
  const pasoMeses = e.repetir === "MENSUAL" ? 1 : 12;
  const [ac, mc] = primerCandidato.split("-").map(Number);
  const desfase = (ac - a0) * 12 + (mc - m0);
  for (let k = Math.max(0, Math.floor(desfase / pasoMeses) - 1); ; k++) {
    const mes = new Date(Date.UTC(a0, m0 - 1 + k * pasoMeses, 1));
    const ultimo = new Date(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth() + 1, 0)).getUTCDate();
    if (aIso(mes.getTime()) > tope || lista.length > 400) break;
    if (d0 > ultimo) continue;
    const inicio = aIso(Date.UTC(mes.getUTCFullYear(), mes.getUTCMonth(), d0));
    if (inicio > tope) break;
    if (inicio >= e.fecha && sirve(inicio)) lista.push(inicio);
  }
  return lista;
}

/** El último día de una repetición que empieza en `inicio`. */
export function finDe(e: Pick<EventoPropio, "fecha" | "fechaFin">, inicio: string) {
  return aIso(aUtc(inicio) + (aUtc(e.fechaFin) - aUtc(e.fecha)));
}

/**
 * Las semanas que muestra la grilla del mes de `fecha`, de lunes a domingo: incluye los días del mes anterior y del
 * siguiente que caen en ellas. Devuelve `mes` (su primer día), `desde` y `hasta`.
 */
export function rangoDelMes(fecha: string) {
  const [a, m] = fecha.split("-").map(Number);
  const primero = new Date(Date.UTC(a, m - 1, 1));
  const ultimo = new Date(Date.UTC(a, m, 0));
  const DIA = 86_400_000;
  const desde = new Date(primero.getTime() - ((primero.getUTCDay() + 6) % 7) * DIA);
  const hasta = new Date(ultimo.getTime() + ((7 - ultimo.getUTCDay()) % 7) * DIA);
  return { mes: primero.toISOString().slice(0, 10), desde: desde.toISOString().slice(0, 10), hasta: hasta.toISOString().slice(0, 10) };
}
