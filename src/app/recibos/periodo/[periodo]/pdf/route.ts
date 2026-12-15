import { NextRequest } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { requireFinanzas } from "@/lib/apr-session";
import { db } from "@/lib/db";
import { boletas, socios } from "@/lib/db/schema";
import { recibosDelPeriodo } from "@/lib/recibo";
import { generarReciboPdf } from "@/lib/recibo-pdf";
import { boletaElectronicaDe } from "@/lib/sii/entrega";

// Un comité grande son cientos de hojas.
export const maxDuration = 60;

/**
 * El talonario del período: la hoja de cada socio en un solo PDF, para imprimirlas todas. Por socio va lo mismo que
 * recibe por WhatsApp: la boleta electrónica si el comité ya la emitió y, si no, su recibo.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ periodo: string }> }) {
  const { periodo } = await params;
  const { apr } = await requireFinanzas({ lectura: true, secretario: true });
  if (!/^\d{4}-\d{2}$/.test(periodo)) return new Response("Período no válido.", { status: 400 });

  const todos = await recibosDelPeriodo(apr.id, periodo);
  // «Solo sin WhatsApp»: las que hay que entregar en mano.
  let recibos = todos;
  if (req.nextUrl.searchParams.get("sinWhatsapp")) {
    const sin = await db
      .select({ id: boletas.id })
      .from(boletas)
      .innerJoin(socios, eq(boletas.socioId, socios.id))
      .where(and(eq(socios.aprId, apr.id), eq(boletas.periodo, periodo), sql`coalesce(trim(${socios.telefono}), '') = ''`));
    const ids = new Set(sin.map((b) => b.id));
    recibos = todos.filter((r) => ids.has(r.id));
  }
  if (recibos.length === 0) return new Response("No hay boletas de este período.", { status: 404 });

  const talonario = await PDFDocument.create();
  talonario.setTitle(`Talonario ${periodo}`);
  talonario.setProducer("Facilapr");
  for (const r of recibos) {
    const bytes = (await boletaElectronicaDe(r))?.pdf ?? (await generarReciboPdf(r));
    const hoja = await PDFDocument.load(bytes);
    const paginas = await talonario.copyPages(hoja, hoja.getPageIndices());
    paginas.forEach((p) => talonario.addPage(p));
  }

  return new Response(Buffer.from(await talonario.save()), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="Talonario-${periodo}.pdf"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
