import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs, whatsappConexiones } from "@/lib/db/schema";
import { BASE_SITIO } from "@/lib/mercadopago";

/**
 * Botón «Abrir chat» de la plantilla `mensaje_del_comite`, que sale del número de Facilapr. Lleva al socio al
 * WhatsApp del comité con un saludo escrito: al enviarlo se abre la ventana de 24 h en el número del comité y le llega
 * lo que la directiva le escribió. Si el comité ya no tiene su número conectado, va a su cuenta en línea.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const sinCache = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow" };
  const ir = (url: string) => new Response(null, { status: 302, headers: { location: url, ...sinCache } });

  const [f] = await db
    .select({ slug: aprs.slug, numero: whatsappConexiones.numeroMostrado })
    .from(aprs)
    .leftJoin(whatsappConexiones, and(eq(whatsappConexiones.aprId, aprs.id), eq(whatsappConexiones.estado, "CONECTADA")))
    .where(eq(aprs.slug, decodeURIComponent(slug)))
    .limit(1);
  if (!f?.slug) return ir(BASE_SITIO());

  const digitos = f.numero?.replace(/\D/g, "") ?? "";
  if (digitos.length < 8) return ir(`${BASE_SITIO()}/${f.slug}/cuenta/entrar`);
  return ir(`https://wa.me/${digitos}?text=${encodeURIComponent("Hola, recibí su aviso.")}`);
}
