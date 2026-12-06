import { NextRequest } from "next/server";
import { requireFinanzas } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { datosInforme } from "@/lib/rendicion-informe";
import { generarRendicionPdf } from "@/lib/rendicion-pdf";
import { periodoDeParametros } from "@/lib/rendicion-periodo";
import { anotarRendicion } from "@/lib/rendicion-historial";

/**
 * La rendición de un período en PDF, según el documento «Informe Regulatorio»: sale entero, con sus doce secciones. Solo
 * quien ve Finanzas, y solo en planes que lo incluyen. Dirección: ?tipo=trimestre&anio=2026&numero=2
 */
export async function GET(req: NextRequest) {
  const { user, apr } = await requireFinanzas({ lectura: true });
  const plan = apr.plan as Plan;
  if (!puede(plan, "finanzas")) return new Response("No disponible en tu plan.", { status: 403 });

  const hoy = hoyEnChile();
  const q = req.nextUrl.searchParams;
  const periodo = periodoDeParametros({ tipo: q.get("tipo") ?? undefined, anio: q.get("anio") ?? undefined, numero: q.get("numero") ?? undefined }, hoy);

  const datos = await datosInforme(apr.id, periodo, hoy, { activos: puede(plan, "activos") });
  const pdf = await generarRendicionPdf(
    {
      nombre: apr.nombre,
      razonSocial: apr.razonSocial,
      rut: apr.rut,
      direccion: apr.direccion,
      comuna: apr.comuna,
      region: apr.region,
      telefono: apr.telefono,
      logo: apr.logoUrl,
    },
    datos,
    {
      cargoFijo: apr.tarifaCargoFijo,
      valorM3: apr.tarifaMetroCubico,
      cargoFijoComercial: apr.tarifaCargoFijoComercial,
      valorM3Comercial: apr.tarifaMetroCubicoComercial,
    },
    hoy
  );

  await anotarRendicion(apr.id, user, periodo, "PDF");

  const nombre = `Rendicion-${datos.etiqueta.replace(/[.º]/g, "").replace(/\s+/g, "-")}`;
  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${nombre}.pdf"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
