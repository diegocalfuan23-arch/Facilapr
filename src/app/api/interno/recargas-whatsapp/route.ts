import { NextRequest } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs, recargasWhatsapp } from "@/lib/db/schema";
import { exigirSecreto, respuesta } from "@/lib/interno";
import type { Plan } from "@/lib/planes";
import { RECARGA_MAXIMA, totalRecarga } from "@/lib/recargas-whatsapp";
import { notificar } from "@/lib/notificaciones";
import { cupoWhatsapp } from "@/lib/whatsapp-cupo";

export const dynamic = "force-dynamic";

/**
 * Suma mensajes automáticos de WhatsApp a un comité (recarga), pedido por el panel de super admin. El total lo calcula
 * Facilapr, no el panel. Protegido por el secreto compartido (SUPERADMIN_API_SECRET).
 */
const cuerpoSchema = z.object({
  aprId: z.string().min(1).max(64),
  cantidad: z.number().int().min(1).max(RECARGA_MAXIMA),
  categoria: z.enum(["UTILIDAD", "MARKETING"]),
  cobro: z.enum(["COMITE", "CORTESIA"]),
  motivo: z.string().trim().max(120).optional(),
});

export async function POST(req: NextRequest) {
  const noAutorizado = exigirSecreto(req);
  if (noAutorizado) return noAutorizado;

  const parsed = cuerpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respuesta(400, { error: "Datos inválidos." });
  const { aprId, cantidad, categoria, cobro, motivo } = parsed.data;

  const apr = await db.query.aprs.findFirst({ where: eq(aprs.id, aprId), columns: { id: true, plan: true } });
  if (!apr) return respuesta(404, { error: "Ese comité no existe." });

  const total = totalRecarga(apr.plan as Plan, categoria, cantidad, cobro);
  try {
    await db.insert(recargasWhatsapp).values({ aprId, cantidad, categoria, cobro, total, ...(motivo ? { motivo } : {}) });
  } catch (e) {
    console.error("[recargas-whatsapp] no se pudo guardar", e);
    return respuesta(500, { error: "No se pudo guardar la recarga." });
  }

  // El comité se entera en la campana: cuántos mensajes recibió y, si hay, por qué.
  await notificar(aprId, {
    tipo: "RECARGA",
    titulo: `Recibieron ${cantidad.toLocaleString("es-CL")} ${cantidad === 1 ? "mensaje" : "mensajes"} de WhatsApp`,
    detalle: motivo || (cobro === "CORTESIA" ? "Cortesía de Facilapr" : "Recarga de mensajes automáticos"),
    href: "/panel/configuracion",
  });

  const cupo = await cupoWhatsapp(aprId, apr.plan as Plan);
  return respuesta(200, { ok: true, total, limite: cupo.limite, usados: cupo.usados });
}
