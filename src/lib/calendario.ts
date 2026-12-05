import { and, asc, eq, gte, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { ausencias, boletas, diasCalendario, eventosComite, incidentes, labores, socios, trabajadores } from "@/lib/db/schema";
import { FERIADOS_NACIONALES } from "@/lib/feriados";
import { CATEGORIAS_EVENTO, finDe, inicios, type AvisoSocios, type EventoPropio, type Repeticion } from "@/lib/calendario-comun";
import { puede, type Plan } from "@/lib/planes";

/**
 * El calendario del comité: los eventos que el comité anota a mano, más las fechas que ya están en los otros
 * módulos (labores, incidentes, ausencias, días sin operación y vencimientos de boletas). Lo usa la pantalla
 * Calendario.
 */

export type TipoEvento = "EVENTO" | "LABOR" | "INCIDENTE" | "AUSENCIA" | "FERIADO" | "VENCIMIENTO";

export type EventoCalendario = {
  id: string;
  tipo: TipoEvento;
  titulo: string;
  /** AAAA-MM-DD, hora de Chile. */
  desde: string;
  /** Último día, incluido. */
  hasta: string;
  /** HH:MM, si tiene hora. */
  hora: string | null;
  horaFin: string | null;
  detalle: string | null;
  /** Dónde se ve en el panel. */
  href: string;
  /** Solo en los eventos anotados a mano: cuál es y su categoría. */
  eventoId?: string;
  categoria?: string;
  repite?: boolean;
};

const TIPO_AUSENCIA: Record<string, string> = { VACACIONES: "Vacaciones", LICENCIA: "Licencia", PERMISO: "Permiso" };
const ESTADO_INCIDENTE: Record<string, string> = { ABIERTO: "abierto", EN_REPARACION: "en reparación", RESUELTO: "resuelto" };

/** Lo que el plan del comité deja ver: el calendario va desde Estándar. */
export function calendarioDisponible(plan: Plan) {
  return puede(plan, "finanzas");
}

/** Los eventos que tocan algún día entre `desde` y `hasta` (AAAA-MM-DD, incluidos). */
export async function eventosDelComite(aprId: string, plan: Plan, desde: string, hasta: string): Promise<EventoCalendario[]> {
  const conLabores = puede(plan, "inventario");
  const conOperacion = puede(plan, "incidentes");
  const conPersonal = puede(plan, "personal");

  const [filasPropios, filasLabores, filasIncidentes, filasAusencias, filasDias, filasVencimientos] = await Promise.all([
    eventosPropios(aprId, desde, hasta),
    conLabores
      ? db
          .select()
          .from(labores)
          .where(and(eq(labores.aprId, aprId), lte(labores.fecha, hasta), gte(sql`coalesce(${labores.fechaTermino}, ${labores.fecha})`, desde)))
          .orderBy(asc(labores.fecha))
      : [],
    conOperacion
      ? db
          .select()
          .from(incidentes)
          .where(and(eq(incidentes.aprId, aprId), lte(incidentes.fecha, hasta), gte(sql`coalesce(${incidentes.fechaResolucion}, ${incidentes.fecha})`, desde)))
          .orderBy(asc(incidentes.fecha))
      : [],
    conPersonal
      ? db
          .select({ id: ausencias.id, tipo: ausencias.tipo, desde: ausencias.desde, hasta: ausencias.hasta, horas: ausencias.horas, nombre: trabajadores.nombre })
          .from(ausencias)
          .innerJoin(trabajadores, eq(ausencias.trabajadorId, trabajadores.id))
          .where(and(eq(ausencias.aprId, aprId), eq(ausencias.estado, "APROBADA"), lte(ausencias.desde, hasta), gte(ausencias.hasta, desde)))
          .orderBy(asc(ausencias.desde))
      : [],
    db
      .select()
      .from(diasCalendario)
      .where(and(eq(diasCalendario.aprId, aprId), gte(diasCalendario.fecha, desde), lte(diasCalendario.fecha, hasta))),
    // Un evento por día de vencimiento, con cuántas boletas vencen.
    db
      .select({
        dia: sql<string>`to_char(${boletas.fechaVencimiento} at time zone 'UTC' at time zone 'America/Santiago', 'YYYY-MM-DD')`.as("dia"),
        cantidad: sql<number>`count(*)::int`,
      })
      .from(boletas)
      .innerJoin(socios, eq(boletas.socioId, socios.id))
      .where(
        and(
          eq(socios.aprId, aprId),
          ne(boletas.estado, "ANULADA"),
          inArray(boletas.periodo, periodosEntre(desde, hasta)),
        )
      )
      .groupBy(sql`1`),
  ]);

  const eventos: EventoCalendario[] = [];

  for (const p of filasPropios) {
    const categoria = CATEGORIAS_EVENTO.find((c) => c.valor === p.categoria)?.texto ?? "Evento";
    for (const inicio of inicios(p, desde, hasta)) {
      eventos.push({
        id: p.repetir === "NO" ? `evento-${p.id}` : `evento-${p.id}-${inicio}`,
        tipo: "EVENTO",
        titulo: p.titulo,
        desde: inicio,
        hasta: finDe(p, inicio),
        hora: p.hora,
        horaFin: p.horaFin,
        detalle: [categoria, p.lugar && `Lugar: ${p.lugar}`, p.descripcion].filter(Boolean).join(" · "),
        href: "/panel/calendario",
        eventoId: p.id,
        categoria: p.categoria,
        repite: p.repetir !== "NO",
      });
    }
  }

  for (const l of filasLabores) {
    eventos.push({
      id: `labor-${l.id}`,
      tipo: "LABOR",
      titulo: `L-${l.numero} ${l.titulo}`,
      desde: l.fecha,
      hasta: l.fechaTermino && l.fechaTermino > l.fecha ? l.fechaTermino : l.fecha,
      hora: l.hora,
      horaFin: l.horaFin,
      detalle: [l.responsable && `Responsable: ${l.responsable}`, l.lugar && `Lugar: ${l.lugar}`, l.estado === "HECHA" ? "Hecha" : null].filter(Boolean).join(" · ") || null,
      href: "/panel/labores",
    });
  }

  for (const i of filasIncidentes) {
    // Un incidente sin resolver sigue abierto: se muestra solo el día en que ocurrió.
    eventos.push({
      id: `incidente-${i.id}`,
      tipo: "INCIDENTE",
      titulo: `I-${i.numero} ${i.titulo}`,
      desde: i.fecha,
      hasta: i.fechaResolucion && i.fechaResolucion > i.fecha ? i.fechaResolucion : i.fecha,
      hora: null,
      horaFin: null,
      detalle: [`Incidente ${ESTADO_INCIDENTE[i.estado] ?? ""}`.trim(), i.lugar && `Lugar: ${i.lugar}`].filter(Boolean).join(" · "),
      href: "/panel/incidentes",
    });
  }

  for (const a of filasAusencias) {
    eventos.push({
      id: `ausencia-${a.id}`,
      tipo: "AUSENCIA",
      titulo: `${TIPO_AUSENCIA[a.tipo] ?? "Ausencia"}: ${a.nombre}`,
      desde: a.desde,
      hasta: a.hasta,
      hora: null,
      horaFin: null,
      detalle: a.horas ? `${a.horas} h` : null,
      href: "/panel/ausencias",
    });
  }

  const propios = new Set(filasDias.map((d) => d.fecha));
  for (const d of filasDias) {
    eventos.push({
      id: `dia-${d.id}`,
      tipo: "FERIADO",
      titulo: d.tipo === "SIN_OPERACION" ? `Sin operación: ${d.nombre}` : d.nombre,
      desde: d.fecha,
      hasta: d.fecha,
      hora: null,
      horaFin: null,
      detalle: null,
      href: "/panel/asistencia",
    });
  }
  for (const [fecha, nombre] of Object.entries(FERIADOS_NACIONALES)) {
    if (fecha < desde || fecha > hasta || propios.has(fecha)) continue;
    eventos.push({ id: `feriado-${fecha}`, tipo: "FERIADO", titulo: nombre, desde: fecha, hasta: fecha, hora: null, horaFin: null, detalle: "Feriado nacional", href: "/panel/asistencia" });
  }

  for (const v of filasVencimientos) {
    if (v.dia < desde || v.dia > hasta) continue;
    eventos.push({
      id: `vence-${v.dia}`,
      tipo: "VENCIMIENTO",
      titulo: `Vencen ${v.cantidad} ${v.cantidad === 1 ? "boleta" : "boletas"}`,
      desde: v.dia,
      hasta: v.dia,
      hora: null,
      horaFin: null,
      detalle: null,
      href: "/panel/boletas",
    });
  }

  return eventos.sort((a, b) => a.desde.localeCompare(b.desde) || (a.hora ?? "").localeCompare(b.hora ?? ""));
}

/** Los eventos anotados a mano que pueden tener alguna repetición en el rango. */
export async function eventosPropios(aprId: string, desde: string, hasta: string): Promise<EventoPropio[]> {
  const filas = await db
    .select()
    .from(eventosComite)
    .where(
      and(
        eq(eventosComite.aprId, aprId),
        lte(eventosComite.fecha, hasta),
        or(
          and(eq(eventosComite.repetir, "NO"), gte(eventosComite.fechaFin, desde)),
          and(ne(eventosComite.repetir, "NO"), or(isNull(eventosComite.repetirHasta), gte(eventosComite.repetirHasta, sql`${desde}::date - 400`)))
        )
      )
    )
    .orderBy(asc(eventosComite.fecha));
  return filas.map((f) => ({
    id: f.id,
    titulo: f.titulo,
    categoria: f.categoria,
    descripcion: f.descripcion,
    lugar: f.lugar,
    fecha: f.fecha,
    fechaFin: f.fechaFin,
    hora: f.hora,
    horaFin: f.horaFin,
    repetir: f.repetir as Repeticion,
    repetirHasta: f.repetirHasta,
    avisoSocios: (f.avisoSocios as AvisoSocios | null) ?? null,
    avisadoAt: f.avisadoAt?.toISOString() ?? null,
  }));
}

/** Los períodos (AAAA-MM) cuyas boletas pueden vencer en el rango: un mes antes y uno después de cada mes del rango. */
function periodosEntre(desde: string, hasta: string) {
  const indice = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
  const periodos: string[] = [];
  for (let k = indice(desde) - 2; k <= indice(hasta) + 1; k++) {
    periodos.push(`${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`);
  }
  return periodos;
}
