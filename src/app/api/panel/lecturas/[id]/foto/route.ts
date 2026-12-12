import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { evidenciasLectura, lecturas, socios } from "@/lib/db/schema";
import { requireApr } from "@/lib/apr-session";

/** La foto del medidor de una lectura. El filtro por el comité del socio impide abrir la de otro cambiando el id. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { apr } = await requireApr({ secretario: true });
  const { id } = await params;

  const [foto] = await db
    .select({ mime: evidenciasLectura.mime, datos: evidenciasLectura.datos })
    .from(evidenciasLectura)
    .innerJoin(lecturas, eq(evidenciasLectura.lecturaId, lecturas.id))
    .innerJoin(socios, eq(lecturas.socioId, socios.id))
    .where(and(eq(lecturas.id, id), eq(socios.aprId, apr.id)))
    .orderBy(desc(evidenciasLectura.createdAt))
    .limit(1);

  if (!foto) return new Response("No encontrada.", { status: 404 });

  return new Response(Buffer.from(foto.datos, "base64"), {
    headers: { "content-type": foto.mime, "cache-control": "private, max-age=300", "x-robots-tag": "noindex, nofollow" },
  });
}
