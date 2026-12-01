import { NextRequest } from "next/server";
import { boletaIdDeCodigo } from "@/lib/recibo-enlace";
import { generarReciboPdf } from "@/lib/recibo-pdf";
import { reciboPorId } from "@/lib/recibo";
import { boletaElectronicaDe } from "@/lib/sii/entrega";

/**
 * El PDF de un cobro a partir del enlace firmado que va en el WhatsApp: la boleta
 * electrónica si el comité ya la emitió y, si no, su recibo. Sin sesión: lo que
 * lo protege es que el código es imposible de adivinar. Un código alterado, o una
 * boleta anulada, responde 404 sin dar pistas.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ codigo: string }> }
) {
  const { codigo } = await params;

  const boletaId = boletaIdDeCodigo(decodeURIComponent(codigo));
  if (!boletaId) return new Response("No encontrado.", { status: 404 });

  const recibo = await reciboPorId(boletaId);
  if (!recibo || recibo.estado === "ANULADA") {
    return new Response("No encontrado.", { status: 404 });
  }

  const electronica = await boletaElectronicaDe(recibo);
  const pdf = electronica?.pdf ?? (await generarReciboPdf(recibo));
  const nombre = `${electronica ? `Boleta ${electronica.folio}` : "Recibo"} ${recibo.periodo} ${recibo.socio.nombre}`
    .replace(/[^\w\s.-]/g, "")
    .trim()
    .replace(/\s+/g, "-");

  return new Response(Buffer.from(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="${nombre}.pdf"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
