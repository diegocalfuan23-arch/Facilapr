import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs, boletas, socios } from "@/lib/db/schema";
import { boletaIdDeCodigo } from "@/lib/recibo-enlace";
import { BASE_SITIO, mpConfigurado } from "@/lib/mercadopago";
import { crearLinkPago, pagoEnLineaActivo } from "@/lib/mercadopago-pagos";

/**
 * Botón "Ver y pagar mi cuenta" del WhatsApp de la boleta. El enlace lleva el
 * mismo código firmado del recibo y no necesita sesión. Se crea el link de
 * Mercado Pago en este momento, con lo que falta pagar hoy, y se manda al socio
 * directo a pagar. Si el comité no tiene pago en línea, va a la página de pago
 * por transferencia (si cargó su cuenta) o a la cuenta en línea del socio.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ codigo: string }> }
) {
  const { codigo } = await params;

  const boletaId = boletaIdDeCodigo(decodeURIComponent(codigo));
  if (!boletaId) return new Response("No encontrado.", { status: 404 });

  const [fila] = await db
    .select({
      aprId: aprs.id,
      slug: aprs.slug,
      mercadoPagoHabilitado: aprs.mercadoPagoHabilitado,
      estado: boletas.estado,
      cuenta: aprs.cuentaTransferencia,
    })
    .from(boletas)
    .innerJoin(socios, eq(boletas.socioId, socios.id))
    .innerJoin(aprs, eq(socios.aprId, aprs.id))
    .where(eq(boletas.id, boletaId))
    .limit(1);
  if (!fila || fila.estado === "ANULADA") return new Response("No encontrado.", { status: 404 });

  const cuenta = fila.slug ? `${BASE_SITIO()}/${fila.slug}/cuenta/entrar` : BASE_SITIO();
  const sinCache = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };
  const ir = (url: string) => new Response(null, { status: 302, headers: { location: url, ...sinCache } });

  if (!fila.slug || !(await pagoEnLineaActivo({ id: fila.aprId, mercadoPagoHabilitado: fila.mercadoPagoHabilitado }))) {
    // Queda anotado por qué no se fue a pagar: interruptor del comité, cuenta sin conectar o servidor sin configurar.
    console.info(
      `Pago desde WhatsApp sin pago en línea: interruptor=${fila.mercadoPagoHabilitado}, servidor=${mpConfigurado()}, slug=${Boolean(fila.slug)}`
    );
    // Sin pago en línea: si el comité tiene su cuenta cargada, se paga por transferencia, sin clave.
    return ir(fila.cuenta?.numero ? `${BASE_SITIO()}/pagar/${encodeURIComponent(codigo)}/transferencia` : cuenta);
  }

  try {
    const link = await crearLinkPago(fila.aprId, boletaId, {
      volverA: `${BASE_SITIO()}/${fila.slug}/cuenta/boletas`,
    });
    if (!link.ok) console.error("Pago desde WhatsApp, Mercado Pago no creó el link:", link.error);
    return ir(link.ok ? link.url : cuenta);
  } catch (e) {
    console.error("Pago desde WhatsApp:", e instanceof Error ? e.message : "error");
    return ir(cuenta);
  }
}
