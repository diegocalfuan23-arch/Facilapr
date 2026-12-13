import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisosTransferencia } from "@/lib/db/schema";
import { requireFinanzas } from "@/lib/apr-session";
import { direccionEnAlmacen } from "@/lib/adjuntos";

/** El comprobante que subió el socio: solo para quien revisa los pagos de ese comité. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { apr } = await requireFinanzas({ lectura: true, secretario: true });
  const { id } = await params;
  const [aviso] = await db
    .select({ clave: avisosTransferencia.archivoClave })
    .from(avisosTransferencia)
    .where(and(eq(avisosTransferencia.id, id), eq(avisosTransferencia.aprId, apr.id)))
    .limit(1);
  const url = aviso ? await direccionEnAlmacen(aviso.clave) : null;
  if (!url) return new Response("No encontrado.", { status: 404 });
  return new Response(null, { status: 302, headers: { location: url, "cache-control": "private, no-store" } });
}
