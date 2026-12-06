"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { eventosComite, tiposEvento } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import type { Plan } from "@/lib/planes";
import { calendarioDisponible } from "@/lib/calendario";
import { AVISOS_SOCIOS, PALETA_TIPOS, REPETICIONES, TIPO_OTRO } from "@/lib/calendario-comun";
import { tipoValido } from "@/lib/calendario-tipos";
import { avisarEventoASocios, type ResultadoAvisoEvento } from "@/lib/calendario-avisos";

export type ResultadoEvento = { ok: true; mensaje?: string } | { ok: false; error: string };

/** El texto para la directiva según cómo salió el aviso por WhatsApp. */
function textoAviso(r: ResultadoAvisoEvento) {
  if (!r.ok) return r.error;
  const n = `${r.enviados} ${r.enviados === 1 ? "socio avisado" : "socios avisados"} por WhatsApp`;
  return r.fallidos ? `${n}; a ${r.fallidos} no les llegó` : n;
}

async function marcarAvisado(aprId: string, id: string) {
  await db.update(eventosComite).set({ avisadoAt: new Date() }).where(and(eq(eventosComite.id, id), eq(eventosComite.aprId, aprId)));
}

const SIN_PLAN = "El calendario está disponible desde el plan Estándar.";
const aTexto = (v: FormDataEntryValue | null) => String(v ?? "").trim() || null;
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha no es válida.");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "La hora no es válida.");

const eventoSchema = z.object({
  titulo: z.string().trim().min(1, "Escribe el nombre del evento.").max(140),
  categoria: z.string().min(1).max(40),
  descripcion: z.string().trim().max(2000).nullable(),
  lugar: z.string().trim().max(160).nullable(),
  fecha,
  fechaFin: fecha.nullable(),
  todoElDia: z.boolean(),
  hora: hora.nullable(),
  horaFin: hora.nullable(),
  repetir: z.enum(REPETICIONES.map((r) => r.valor) as [string, ...string[]]),
  repetirHasta: fecha.nullable(),
  avisoSocios: z.enum(AVISOS_SOCIOS.map((a) => a.valor) as [string, ...string[]]).nullable(),
});

/** Crea un evento del calendario, o lo corrige si viene con `id` (con repetición, cambia todas las veces). */
export async function guardarEvento(_prev: ResultadoEvento | null, formData: FormData): Promise<ResultadoEvento> {
  const { apr } = await requireAdmin({ secretario: true, tesorero: true });
  if (!calendarioDisponible(apr.plan as Plan)) return { ok: false, error: SIN_PLAN };

  const parsed = eventoSchema.safeParse({
    titulo: formData.get("titulo"),
    categoria: formData.get("categoria"),
    descripcion: aTexto(formData.get("descripcion")),
    lugar: aTexto(formData.get("lugar")),
    fecha: formData.get("fecha"),
    fechaFin: aTexto(formData.get("fechaFin")),
    todoElDia: formData.get("todoElDia") === "on",
    hora: aTexto(formData.get("hora")),
    horaFin: aTexto(formData.get("horaFin")),
    repetir: formData.get("repetir") ?? "NO",
    repetirHasta: aTexto(formData.get("repetirHasta")),
    avisoSocios: aTexto(formData.get("avisoSocios")),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (!(await tipoValido(apr.id, d.categoria))) return { ok: false, error: "Ese tipo de evento ya no existe. Elige otro." };

  const fechaFin = d.fechaFin && d.fechaFin > d.fecha ? d.fechaFin : d.fecha;
  const conHora = !d.todoElDia && d.hora;
  const horaFin = conHora ? d.horaFin : null;
  if (conHora && horaFin && fechaFin === d.fecha && horaFin <= d.hora!) return { ok: false, error: "El término tiene que ser después del inicio." };
  if (d.fechaFin && d.fechaFin < d.fecha) return { ok: false, error: "El término no puede ser antes del inicio." };
  if (d.repetir !== "NO" && d.repetirHasta && d.repetirHasta < d.fecha) return { ok: false, error: "La repetición no puede terminar antes del evento." };

  const valores = {
    titulo: d.titulo,
    categoria: d.categoria,
    descripcion: d.descripcion,
    lugar: d.lugar,
    fecha: d.fecha,
    fechaFin,
    hora: conHora ? d.hora : null,
    horaFin,
    repetir: d.repetir,
    repetirHasta: d.repetir === "NO" ? null : d.repetirHasta,
    avisoSocios: d.avisoSocios,
    updatedAt: new Date(),
  };

  const idPedido = String(formData.get("id") ?? "");
  let guardado: { id: string; avisadoAt: Date | null } | undefined;
  if (idPedido) {
    [guardado] = await db
      .update(eventosComite)
      .set(valores)
      .where(and(eq(eventosComite.id, idPedido), eq(eventosComite.aprId, apr.id)))
      .returning({ id: eventosComite.id, avisadoAt: eventosComite.avisadoAt });
    if (!guardado) return { ok: false, error: "Ese evento ya no existe." };
  } else {
    [guardado] = await db.insert(eventosComite).values({ ...valores, aprId: apr.id }).returning({ id: eventosComite.id, avisadoAt: eventosComite.avisadoAt });
  }
  revalidatePath("/panel/calendario");

  // «Al crear» o «Ambos»: se avisa al guardar, una sola vez por evento.
  if ((d.avisoSocios === "AL_CREAR" || d.avisoSocios === "AMBOS") && !guardado.avisadoAt) {
    const r = await avisarEventoASocios(apr.id, guardado.id);
    if (r.ok) await marcarAvisado(apr.id, guardado.id);
    return { ok: true, mensaje: `Evento guardado. ${textoAviso(r)}` };
  }
  return { ok: true };
}

/** El botón «Avisar a socios» del detalle de un evento. */
export async function avisarSocios(id: string): Promise<ResultadoEvento> {
  const { apr } = await requireAdmin({ secretario: true, tesorero: true });
  if (!calendarioDisponible(apr.plan as Plan)) return { ok: false, error: SIN_PLAN };
  const r = await avisarEventoASocios(apr.id, id);
  if (!r.ok) return { ok: false, error: r.error };
  await marcarAvisado(apr.id, id);
  revalidatePath("/panel/calendario");
  return { ok: true, mensaje: textoAviso(r) };
}

export async function eliminarEvento(id: string): Promise<ResultadoEvento> {
  const { apr } = await requireAdmin({ secretario: true, tesorero: true });
  const r = await db
    .delete(eventosComite)
    .where(and(eq(eventosComite.id, id), eq(eventosComite.aprId, apr.id)))
    .returning({ id: eventosComite.id });
  if (r.length === 0) return { ok: false, error: "Ese evento ya no existe." };
  revalidatePath("/panel/calendario");
  return { ok: true };
}

export type ResultadoTipo = { ok: true; clave?: string } | { ok: false; error: string };
const colorValido = (color: string) => PALETA_TIPOS.some((p) => p.c === color);
const nombreTipo = (v: string) => String(v ?? "").trim().slice(0, 40);

/** Crea un tipo de evento del comité (nombre y color de la paleta). */
export async function crearTipoEvento(nombre: string, color: string): Promise<ResultadoTipo> {
  const { apr } = await requireAdmin({ secretario: true, tesorero: true });
  if (!calendarioDisponible(apr.plan as Plan)) return { ok: false, error: SIN_PLAN };
  const n = nombreTipo(nombre);
  if (!n) return { ok: false, error: "Escribe el nombre del tipo." };
  if (!colorValido(color)) return { ok: false, error: "Elige un color." };
  const [t] = await db.insert(tiposEvento).values({ aprId: apr.id, clave: "", nombre: n, color }).returning({ id: tiposEvento.id });
  // La clave de un tipo nuevo es su propio id.
  await db.update(tiposEvento).set({ clave: t.id }).where(eq(tiposEvento.id, t.id));
  revalidatePath("/panel/calendario");
  return { ok: true, clave: t.id };
}

/** Cambia el nombre o el color de un tipo. */
export async function editarTipoEvento(clave: string, cambios: { nombre?: string; color?: string }): Promise<ResultadoTipo> {
  const { apr } = await requireAdmin({ secretario: true, tesorero: true });
  if (!calendarioDisponible(apr.plan as Plan)) return { ok: false, error: SIN_PLAN };
  const valores: { nombre?: string; color?: string } = {};
  if (cambios.nombre !== undefined) {
    const n = nombreTipo(cambios.nombre);
    if (!n) return { ok: false, error: "Escribe el nombre del tipo." };
    valores.nombre = n;
  }
  if (cambios.color !== undefined) {
    if (!colorValido(cambios.color)) return { ok: false, error: "Elige un color." };
    valores.color = cambios.color;
  }
  const r = await db
    .update(tiposEvento)
    .set(valores)
    .where(and(eq(tiposEvento.aprId, apr.id), eq(tiposEvento.clave, clave), eq(tiposEvento.archivado, false)))
    .returning({ id: tiposEvento.id });
  if (r.length === 0) return { ok: false, error: "Ese tipo ya no existe." };
  revalidatePath("/panel/calendario");
  return { ok: true };
}

/** Elimina un tipo: sus eventos pasan a «Otro». «Otro» no se puede eliminar. */
export async function eliminarTipoEvento(clave: string): Promise<ResultadoTipo> {
  const { apr } = await requireAdmin({ secretario: true, tesorero: true });
  if (!calendarioDisponible(apr.plan as Plan)) return { ok: false, error: SIN_PLAN };
  if (clave === TIPO_OTRO) return { ok: false, error: "«Otro» no se puede eliminar." };
  await db.transaction(async (tx) => {
    await tx.update(eventosComite).set({ categoria: TIPO_OTRO, updatedAt: new Date() }).where(and(eq(eventosComite.aprId, apr.id), eq(eventosComite.categoria, clave)));
    await tx.update(tiposEvento).set({ archivado: true }).where(and(eq(tiposEvento.aprId, apr.id), eq(tiposEvento.clave, clave)));
  });
  revalidatePath("/panel/calendario");
  return { ok: true };
}
