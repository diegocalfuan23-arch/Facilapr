import { Resend } from "resend";
import { remitente } from "@/lib/correo/remitente";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const REMITENTE = remitente("Facilapr");

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Avisa a quien administra las boletas del comité que le quedan pocos folios del SII. */
export async function enviarCorreoFoliosBajos({
  destinatario,
  nombre,
  comite,
  tipo,
  quedan,
  url,
}: {
  destinatario: string;
  nombre: string;
  comite: string;
  tipo: string;
  quedan: number;
  url: string;
}) {
  if (!resend) {
    console.error("RESEND_API_KEY no configurada: no se pudo avisar de los folios.");
    return false;
  }
  const cuerpo =
    quedan === 0
      ? `A ${comite} no le quedan folios de ${tipo}: sin ellos no se pueden emitir más boletas. Pide más desde Boletas SII:`
      : `A ${comite} le quedan ${quedan} folios de ${tipo}. Pide más desde Boletas SII antes de que se acaben:`;
  try {
    await resend.emails.send({
      from: REMITENTE,
      to: destinatario,
      subject: quedan === 0 ? "Se acabaron los folios de tus boletas" : "Te quedan pocos folios de boletas",
      text: `Hola ${nombre},\n\n${cuerpo}\n\n${url}`,
      html: `
        <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; color: #18181b;">
          <p>Hola ${escapar(nombre)},</p>
          <p>${escapar(cuerpo)}</p>
          <p style="margin: 28px 0;">
            <a href="${escapar(url)}" style="background: #1e1b4b; color: #fff; padding: 12px 24px; border-radius: 999px; text-decoration: none; font-weight: 600;">
              Ir a Boletas SII
            </a>
          </p>
        </div>
      `,
    });
    return true;
  } catch (error) {
    console.error("No se pudo enviar el aviso de folios bajos:", error instanceof Error ? error.message : "");
    return false;
  }
}
