import { NextRequest } from "next/server";
import { z } from "zod";
import { exigirSecreto, respuesta } from "@/lib/interno";
import { PLANTILLAS_FACILAPR, crearPlantilla, crearPlantillaLibre, editarPlantilla, eliminarPlantilla, plantillasEnMeta } from "@/lib/whatsapp-plantillas";

export const dynamic = "force-dynamic";

/**
 * Plantillas de WhatsApp del número de Facilapr, pedidas por el panel de super admin. Sin nada, las lista; con
 * `crear`, pide a Meta una de las de PLANTILLAS_FACILAPR; con `nueva`, una escrita a mano; con `editar`, cambia el texto de una existente; con `eliminar`, la borra. Siempre devuelve la lista.
 * El token de Meta no sale de aquí. Protegido por el secreto compartido (SUPERADMIN_API_SECRET).
 */
const encabezadoSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("ninguno") }),
  z.object({ tipo: z.literal("texto"), texto: z.string().max(200) }),
  z.object({ tipo: z.enum(["imagen", "video", "documento"]) }),
]);
const botonSchema = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("respuesta"), texto: z.string().max(100) }),
  z.object({ tipo: z.literal("enlace"), texto: z.string().max(100), url: z.string().max(2000), dinamico: z.boolean(), ejemplo: z.string().max(200).optional() }),
  z.object({ tipo: z.literal("llamar"), texto: z.string().max(100), telefono: z.string().max(40) }),
  z.object({ tipo: z.literal("copiar"), ejemplo: z.string().max(40) }),
]);
const extrasSchema = { encabezado: encabezadoSchema.optional(), pie: z.string().max(200).nullable().optional(), botones: z.array(botonSchema).max(10).optional() };

const cuerpoSchema = z.object({
  crear: z.string().max(100).optional(),
  nueva: z
    .object({
      nombre: z.string().max(512),
      categoria: z.enum(["UTILITY", "MARKETING"]),
      texto: z.string().max(1024),
      ejemplos: z.array(z.string().max(200)).max(30),
      ...extrasSchema,
    })
    .optional(),
  editar: z
    .object({ id: z.string().max(40), texto: z.string().max(1024), ejemplos: z.array(z.string().max(200)).max(30), ...extrasSchema })
    .optional(),
  eliminar: z.object({ id: z.string().max(40), nombre: z.string().max(512) }).optional(),
});

export async function POST(req: NextRequest) {
  const noAutorizado = exigirSecreto(req);
  if (noAutorizado) return noAutorizado;

  const parsed = cuerpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respuesta(400, { error: "Datos inválidos." });

  const { crear, nueva, editar, eliminar } = parsed.data;
  if (crear || nueva || editar || eliminar) {
    const c = eliminar ? await eliminarPlantilla(eliminar) : editar ? await editarPlantilla(editar) : crear ? await crearPlantilla(crear) : await crearPlantillaLibre(nueva!);
    if (!c.ok) return respuesta(400, { error: c.error });
  }

  const r = await plantillasEnMeta();
  if (!r.ok) return respuesta(502, { error: r.error });

  return respuesta(200, { ok: true, plantillas: r.datos, propias: PLANTILLAS_FACILAPR.map((p) => p.nombre) });
}
