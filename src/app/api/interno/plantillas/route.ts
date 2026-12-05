import { NextRequest } from "next/server";
import { z } from "zod";
import { exigirSecreto, respuesta } from "@/lib/interno";
import { PLANTILLAS_FACILAPR, crearPlantilla, crearPlantillaLibre, plantillasEnMeta } from "@/lib/whatsapp-plantillas";

export const dynamic = "force-dynamic";

/**
 * Plantillas de WhatsApp del número de Facilapr, pedidas por el panel de super admin. Sin nada, las lista; con
 * `crear`, pide a Meta una de las de PLANTILLAS_FACILAPR; con `nueva`, una escrita a mano. Siempre devuelve la lista.
 * El token de Meta no sale de aquí. Protegido por el secreto compartido (SUPERADMIN_API_SECRET).
 */
const cuerpoSchema = z.object({
  crear: z.string().max(100).optional(),
  nueva: z
    .object({
      nombre: z.string().max(512),
      categoria: z.enum(["UTILITY", "MARKETING"]),
      texto: z.string().max(1024),
      ejemplos: z.array(z.string().max(200)).max(30),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  const noAutorizado = exigirSecreto(req);
  if (noAutorizado) return noAutorizado;

  const parsed = cuerpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respuesta(400, { error: "Datos inválidos." });

  const { crear, nueva } = parsed.data;
  if (crear || nueva) {
    const c = crear ? await crearPlantilla(crear) : await crearPlantillaLibre(nueva!);
    if (!c.ok) return respuesta(400, { error: c.error });
  }

  const r = await plantillasEnMeta();
  if (!r.ok) return respuesta(502, { error: r.error });

  return respuesta(200, { ok: true, plantillas: r.datos, propias: PLANTILLAS_FACILAPR.map((p) => p.nombre) });
}
