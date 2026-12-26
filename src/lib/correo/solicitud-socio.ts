import { Resend } from "resend";
import { remitente } from "@/lib/correo/remitente";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisarAhora } from "@/lib/avisar-ahora";
import { formatearRut, normalizarRut } from "@/lib/formato";
import { aprs, socios } from "@/lib/db/schema";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const REMITENTE = remitente("Facilapr");

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Avisa por correo a la directiva que un socio pidió algo: acceso a su cuenta o una clave nueva. Va al correo del comité
 * (el de Configuración → Datos del comité); si no tiene uno, no se envía nada y la solicitud se ve igual en el panel.
 * No lleva datos sensibles del socio (solo su nombre) y nunca debe impedir la solicitud: cualquier falla se anota y se sigue.
 */
export async function avisarSolicitudDeSocio({ aprId, tipo, ...quien }: { aprId: string; tipo: "ACCESO" | "CLAVE" } & ({ socioId: string } | { rut: string })): Promise<void> {
  avisarAhora({ aprId });
  if (!resend) {
    console.error("RESEND_API_KEY no configurada: no se pudo avisar de la solicitud del socio.");
    return;
  }

  try {
    const [apr] = await db.select({ nombre: aprs.nombre, email: aprs.email }).from(aprs).where(eq(aprs.id, aprId)).limit(1);
    if (!apr?.email) {
      console.warn(`Solicitud de socio (${tipo}): el comité ${aprId} no tiene correo en Configuración; no se envió el aviso.`);
      return;
    }
    // Con RUT es alguien que no está en el padrón: no hay nombre que mostrar.
    const inscrito = "socioId" in quien;
    const [socio] = inscrito ? await db.select({ nombre: socios.nombre }).from(socios).where(eq(socios.id, quien.socioId)).limit(1) : [{ nombre: `El RUT ${formatearRut(normalizarRut(quien.rut))}` }];
    if (!socio) return;

    const dominio = process.env.NEXT_PUBLIC_DOMINIO_RAIZ ?? "facilapr.cl";
    const enlace = `https://${dominio}/panel/socios/solicitudes`;
    const clave = tipo === "CLAVE";
    const titulo = clave ? "Un socio no puede entrar a su cuenta" : "Un socio pide acceso a su cuenta";
    const detalle = !inscrito
      ? `${socio.nombre} no está en el padrón y ${clave ? "avisó que no puede entrar" : "pidió acceso a una cuenta"}. Si lo reconoces, inscríbelo desde Accesos.`
      : clave
      ? `${socio.nombre} no puede entrar a su cuenta y pidió ayuda. Abre la solicitud en Accesos y mándale el enlace por WhatsApp, al teléfono que tienes registrado de él.`
      : `${socio.nombre} pidió acceso a su cuenta en línea. Revísala en Accesos y apruébala o recházala.`;

    const { error } = await resend.emails.send({
      from: REMITENTE,
      to: apr.email,
      subject: `${titulo} · ${apr.nombre}`,
      html: `
        <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; color: #18181b; line-height: 1.55;">
          <p style="font-size: 1.05em;"><strong>${titulo}.</strong></p>
          <p>${escapar(detalle)}</p>
          <p><a href="${enlace}" style="display: inline-block; background: #3a0ce3; color: #fff; padding: 10px 18px; border-radius: 10px; text-decoration: none; font-weight: 600;">Abrir Accesos</a></p>
          <p style="color: #71717a; font-size: 0.85em;">Recibes este aviso porque este es el correo de ${escapar(apr.nombre)} en Facilapr. Puedes cambiarlo en Configuración.</p>
        </div>
      `,
      text: `${titulo}.\n\n${detalle}\n\nAbrir Accesos: ${enlace}`,
    });
    if (error) console.error("No se pudo avisar de la solicitud del socio:", error.message);
    else console.log(`Solicitud de socio (${tipo}): aviso enviado al correo del comité ${aprId}.`);
  } catch (e) {
    console.error("No se pudo avisar de la solicitud del socio:", e);
  }
}
