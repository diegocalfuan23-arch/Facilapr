import { NextRequest } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs } from "@/lib/db/schema";
import { exigirSecreto, respuesta } from "@/lib/interno";
import { borrarComite } from "@/lib/borrar-comite";

export const dynamic = "force-dynamic";

/** El comité de pruebas: de él dependen las demos y las pruebas del SII. */
const PROTEGIDOS = new Set(["demostracion"]);

/**
 * Borra un comité entero, pedido por el panel de super admin. Sin vuelta atrás: como confirmación se exige su
 * dirección (slug) exacta, o su nombre si no tiene. Protegido por el secreto compartido (SUPERADMIN_API_SECRET).
 */
const cuerpoSchema = z.object({
  aprId: z.string().min(1).max(64),
  confirmacion: z.string().max(80),
});

export async function POST(req: NextRequest) {
  const noAutorizado = exigirSecreto(req);
  if (noAutorizado) return noAutorizado;

  const parsed = cuerpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return respuesta(400, { error: "Datos inválidos." });

  const apr = await db.query.aprs.findFirst({ where: eq(aprs.id, parsed.data.aprId), columns: { slug: true, nombre: true } });
  if (!apr) return respuesta(404, { error: "Comité no encontrado." });
  if (apr.slug && PROTEGIDOS.has(apr.slug)) return respuesta(400, { error: "El comité de demostración no se puede borrar." });
  // Sin dirección, se confirma con el nombre.
  const esperado = apr.slug ?? apr.nombre;
  if (!esperado || parsed.data.confirmacion.trim() !== esperado) return respuesta(400, { error: "La dirección escrita no coincide.", campo: "confirmacion" });

  const r = await borrarComite(parsed.data.aprId);
  if (!r.ok) return respuesta(400, { error: r.error });
  console.info("Super admin: comité borrado", parsed.data.aprId);
  return respuesta(200, { ok: true, nombre: r.nombre });
}
