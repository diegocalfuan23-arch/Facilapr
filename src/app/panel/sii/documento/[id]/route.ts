import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiDocumentos } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { siiHabilitado } from "@/lib/sii/seguridad";
import { imprimirDocumento } from "@/lib/sii/entrega";
import { reciboDeComite } from "@/lib/recibo";

export const dynamic = "force-dynamic";

const nombreDelArchivo = (tipo: number) => (tipo === 61 ? "Nota-de-credito" : tipo === 56 ? "Nota-de-debito" : tipo === 33 || tipo === 34 ? "Factura" : "Boleta");

/** El PDF de un documento emitido, impreso con lo que se firmó. */
export async function GET(_peticion: Request, { params }: { params: Promise<{ id: string }> }) {
  const { apr } = await requireAdmin({ secretario: true });
  if (!siiHabilitado(apr.slug, apr.plan)) return new Response("No disponible.", { status: 404 });

  const { id } = await params;
  const documento = await db.query.siiDocumentos.findFirst({ where: and(eq(siiDocumentos.id, id), eq(siiDocumentos.aprId, apr.id)) });
  // Lecturas, deuda y formas de pago son de hoy; las del set de pruebas no tienen cobro detrás.
  const pdf = documento ? await imprimirDocumento(documento, documento.boletaId ? await reciboDeComite(apr.id, documento.boletaId) : null) : null;
  if (!documento || !pdf) return new Response("No encontramos ese documento.", { status: 404 });

  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${nombreDelArchivo(documento.tipo)}-${documento.folio}.pdf"`,
      "cache-control": "no-store",
    },
  });
}
