import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs } from "@/lib/db/schema";
import { calendarioDisponible, eventosDelComite, type EventoCalendario } from "@/lib/calendario";
import { aprIdDeCodigoCalendario } from "@/lib/calendario-enlace";
import { hoyEnChile } from "@/lib/finanzas-comun";
import type { Plan } from "@/lib/planes";

/**
 * El calendario del comité en formato iCalendar, para suscribirse desde Google Calendar, el iPhone u Outlook. Sin
 * sesión: lo protege el código firmado del enlace. Un código alterado responde 404 sin dar pistas.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ archivo: string }> }) {
  const { archivo } = await params;
  const aprId = aprIdDeCodigoCalendario(decodeURIComponent(archivo).replace(/\.ics$/i, ""));
  if (!aprId) return new Response("No encontrado.", { status: 404 });

  const [apr] = await db.select({ nombre: aprs.nombre, plan: aprs.plan }).from(aprs).where(eq(aprs.id, aprId)).limit(1);
  if (!apr || !calendarioDisponible(apr.plan as Plan)) return new Response("No encontrado.", { status: 404 });

  // Tres meses hacia atrás y un año hacia adelante.
  const hoy = hoyEnChile();
  const eventos = await eventosDelComite(aprId, apr.plan as Plan, sumarMeses(hoy, -3), sumarMeses(hoy, 12));

  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.BETTER_AUTH_URL ?? "https://facilapr.cl").replace(/\/$/, "");
  const sello = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lineas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Facilapr//Calendario del comite//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapar(`${apr.nombre} · Facilapr`)}`,
    "X-WR-TIMEZONE:America/Santiago",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...eventos.flatMap((e) => vevento(e, sello, base)),
    "END:VCALENDAR",
  ];

  return new Response(lineas.map(plegar).join("\r\n") + "\r\n", {
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="calendario.ics"',
      "cache-control": "private, max-age=900",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

function vevento(e: EventoCalendario, sello: string, base: string): string[] {
  const fecha = (iso: string) => iso.replace(/-/g, "");
  const conHora = (iso: string, hora: string) => `${fecha(iso)}T${hora.replace(":", "")}00`;
  let inicio: string;
  let fin: string;
  if (e.hora) {
    inicio = `DTSTART;TZID=America/Santiago:${conHora(e.desde, e.hora)}`;
    // Sin hora de término (o con una que no sirve), una hora de duración; a las 23 h, hasta medianoche.
    let diaFin = e.hasta;
    let horaFin = e.horaFin ?? sumarHora(e.hora);
    if (diaFin === e.desde && horaFin <= e.hora) horaFin = sumarHora(e.hora);
    if (diaFin === e.desde && horaFin <= e.hora) {
      diaFin = siguiente(diaFin);
      horaFin = "00:00";
    }
    fin = `DTEND;TZID=America/Santiago:${conHora(diaFin, horaFin)}`;
  } else {
    inicio = `DTSTART;VALUE=DATE:${fecha(e.desde)}`;
    // En un evento de día completo, el término es el día siguiente al último.
    fin = `DTEND;VALUE=DATE:${fecha(siguiente(e.hasta))}`;
  }
  return [
    "BEGIN:VEVENT",
    `UID:${e.id}@facilapr.cl`,
    `DTSTAMP:${sello}`,
    inicio,
    fin,
    `SUMMARY:${escapar(e.titulo)}`,
    ...(e.detalle ? [`DESCRIPTION:${escapar(e.detalle)}`] : []),
    `URL:${base}${e.href}`,
    // Los eventos del comité ocupan el tiempo; lo que viene de los módulos queda libre.
    e.tipo === "EVENTO" ? "TRANSP:OPAQUE" : "TRANSP:TRANSPARENT",
    ...(e.aviso ? ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escapar(e.titulo)}`, `TRIGGER:-PT${e.aviso}M`, "END:VALARM"] : []),
    "END:VEVENT",
  ];
}

const escapar = (t: string) => t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Las líneas de iCalendar no pasan de 75 bytes: las largas siguen en la de abajo, empezando con un espacio. */
function plegar(linea: string) {
  const partes: string[] = [];
  let actual = "";
  for (const c of linea) {
    const limite = partes.length === 0 ? 75 : 74;
    if (Buffer.byteLength(actual + c) > limite) {
      partes.push(actual);
      actual = "";
    }
    actual += c;
  }
  partes.push(actual);
  return partes.join("\r\n ");
}

function siguiente(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10);
}

function sumarHora(hora: string) {
  const [h, m] = hora.split(":").map(Number);
  return h >= 23 ? hora : `${String(h + 1).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function sumarMeses(iso: string, meses: number) {
  const [a, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + meses, 1)).toISOString().slice(0, 10);
}
