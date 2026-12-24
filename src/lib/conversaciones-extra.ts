import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { estadoConversacion, mensajesSocio, notasConversacion } from "@/lib/db/schema";
import { responder } from "@/lib/ia";

/** Todo lo de aquí es opcional: si las tablas aún no existen, la pantalla sigue como antes. */

export type NotaConv = { id: string; autor: string; texto: string; createdAt: Date; mia: boolean };
export type ResumenConv = { resumen: string; temas: string[]; at: Date };

/** Cuándo se dio por resuelta cada conversación del comité. */
export async function resueltasDelComite(aprId: string): Promise<Map<string, Date>> {
  try {
    const filas = await db.select({ socioId: estadoConversacion.socioId, resueltaAt: estadoConversacion.resueltaAt }).from(estadoConversacion).where(eq(estadoConversacion.aprId, aprId));
    return new Map(filas.flatMap((f) => (f.resueltaAt ? [[f.socioId, f.resueltaAt] as const] : [])));
  } catch {
    return new Map();
  }
}

export async function marcarResuelta(aprId: string, socioId: string, resuelta: boolean) {
  const resueltaAt = resuelta ? new Date() : null;
  await db
    .insert(estadoConversacion)
    .values({ socioId, aprId, resueltaAt })
    .onConflictDoUpdate({ target: estadoConversacion.socioId, set: { resueltaAt } });
}

export async function notasDe(socioId: string, userId: string): Promise<NotaConv[]> {
  try {
    const filas = await db.select().from(notasConversacion).where(eq(notasConversacion.socioId, socioId)).orderBy(asc(notasConversacion.createdAt)).limit(100);
    return filas.map((n) => ({ id: n.id, autor: n.autorNombre, texto: n.texto, createdAt: n.createdAt, mia: n.autorId === userId }));
  } catch {
    return [];
  }
}

export async function resumenGuardado(socioId: string): Promise<ResumenConv | null> {
  try {
    const [f] = await db.select().from(estadoConversacion).where(eq(estadoConversacion.socioId, socioId)).limit(1);
    if (!f?.resumen || !f.resumenAt) return null;
    return { resumen: f.resumen, temas: f.temas ? f.temas.split(",").filter(Boolean) : [], at: f.resumenAt };
  } catch {
    return null;
  }
}

export const TEMAS = ["Pago", "Boleta", "Corte", "Lectura", "Reclamo", "Factura", "Consulta"] as const;

const SYSTEM = `Eres quien resume conversaciones de un comité de agua potable rural (APR) con uno de sus socios, para la directiva.
Escribe en español de Chile, 2 o 3 oraciones, directo: qué pidió o preguntó el socio, qué se le respondió y qué falta. Sin saludos ni viñetas.
Al final, en una línea aparte, escribe exactamente "TEMAS: " seguido de 1 a 3 de estos temas separados por coma: ${TEMAS.join(", ")}.`;

/** Resume la conversación con la IA y deja el resultado guardado. Null si no hay mensajes o ningún proveedor respondió. */
export async function generarResumen(aprId: string, socioId: string): Promise<ResumenConv | null> {
  const filas = await db
    .select({ remitente: mensajesSocio.remitente, contenido: mensajesSocio.contenido })
    .from(mensajesSocio)
    .where(eq(mensajesSocio.socioId, socioId))
    .orderBy(desc(mensajesSocio.createdAt))
    .limit(40);
  if (filas.length === 0) return null;
  const nombre = { SOCIO: "Socio", DIRECTIVA: "Comité", IA: "Asistente IA" } as const;
  const texto = filas
    .reverse()
    .map((m) => `${nombre[m.remitente]}: ${m.contenido}`)
    .join("\n");

  const { stream, proveedor } = await responder({
    system: SYSTEM,
    mensajes: [{ rol: "user", texto }],
    maxTokens: 300,
    forzarSimple: true,
    respuestaEnlatada: "",
    aprId,
    origen: "chat-ia",
  });
  if (proveedor === "enlatada") return null;
  const salida = (await new Response(stream).text()).trim();
  if (!salida) return null;

  const m = salida.match(/^\s*TEMAS:\s*(.*)$/im);
  const resumen = salida.replace(/^\s*TEMAS:.*$/im, "").trim();
  if (!resumen) return null;
  const temas = (m?.[1] ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter((t) => (TEMAS as readonly string[]).includes(t))
    .slice(0, 3);

  const at = new Date();
  await db
    .insert(estadoConversacion)
    .values({ socioId, aprId, resumen, temas: temas.join(","), resumenAt: at })
    .onConflictDoUpdate({ target: estadoConversacion.socioId, set: { resumen, temas: temas.join(","), resumenAt: at } });
  return { resumen, temas, at };
}
