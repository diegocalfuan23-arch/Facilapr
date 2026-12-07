import { requireAdmin } from "@/lib/apr-session";
import { cifradoListo, siiHabilitado } from "@/lib/sii/seguridad";
import { consumoDelSet } from "@/lib/sii/certificacion";

export const dynamic = "force-dynamic";

/** El reporte de consumo de folios del set de pruebas, para subirlo en el sitio de certificación del SII. */
export async function GET(peticion: Request) {
  const { apr } = await requireAdmin();
  if (!siiHabilitado(apr.slug, apr.plan) || !cifradoListo()) return new Response("No disponible.", { status: 404 });

  const secuencia = Number(new URL(peticion.url).searchParams.get("secuencia") ?? "1");
  if (!Number.isInteger(secuencia) || secuencia < 1 || secuencia > 999) return new Response("La secuencia no es válida.", { status: 400 });

  const r = await consumoDelSet(apr.id, secuencia);
  if (!r.ok) return new Response(r.error, { status: 400, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(new Uint8Array(r.bytes), {
    headers: {
      "content-type": "application/xml; charset=ISO-8859-1",
      "content-disposition": `attachment; filename="consumo-folios-${secuencia}.xml"`,
      "cache-control": "no-store",
    },
  });
}
