import { NextRequest } from "next/server";
import { requireFinanzas } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { datosTarifa } from "@/lib/tarifa";
import { anioPedido } from "@/lib/tarifa-comun";
import { periodoDeHoy, periodoDeParametros } from "@/lib/rendicion-periodo";
import { generarTarifaPdf } from "@/lib/tarifa-pdf";

/**
 * El informe de un período en PDF: ?tipo=trimestre&anio=2026&numero=2 (sin tipo, el año). Solo quien ve Finanzas, y solo
 * en planes que lo incluyen.
 */
export async function GET(req: NextRequest) {
  const { apr } = await requireFinanzas();
  const plan = apr.plan as Plan;
  if (!puede(plan, "finanzas")) return new Response("No disponible en tu plan.", { status: 403 });

  const hoy = hoyEnChile();
  const q = req.nextUrl.searchParams;
  // Los antecedentes no van más atrás de cinco años.
  const anio = anioPedido(q.get("anio"), hoy);
  const pedido = periodoDeParametros({ tipo: q.get("tipo") ?? undefined, anio: String(anio), numero: q.get("numero") ?? undefined }, hoy);
  const periodo = pedido.anio === anio ? pedido : periodoDeHoy(pedido.tipo, hoy);
  const datos = await datosTarifa(apr.id, periodo, hoy, { activos: puede(plan, "activos") });
  const pdf = await generarTarifaPdf(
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

  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="Informe-regulatorio-${datos.etiqueta.replace(/[.º]/g, "").replace(/\s+/g, "-")}.pdf"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
