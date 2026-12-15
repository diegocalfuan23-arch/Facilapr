import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { socios } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { fichaSocio } from "@/lib/ficha-socio";
import { estadoCuentaPdf } from "@/lib/estado-cuenta-pdf";

/** El estado de cuenta de un socio en PDF. Solo la directiva, y solo socios de su comité. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { apr } = await requireAdmin();
  const { id } = await params;

  const [persona] = await db
    .select({ nombre: socios.nombre, rut: socios.rut })
    .from(socios)
    .where(and(eq(socios.id, id), eq(socios.aprId, apr.id)))
    .limit(1);
  const ficha = persona ? await fichaSocio(apr.id, id) : null;
  if (!persona || !ficha) return new Response("No encontrado.", { status: 404 });

  const pdf = await estadoCuentaPdf({ nombre: apr.nombre, logo: apr.logoUrl }, persona, ficha);

  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": 'attachment; filename="Estado-de-cuenta.pdf"',
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
