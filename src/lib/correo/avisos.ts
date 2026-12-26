import { Resend } from "resend";
import { remitente } from "@/lib/correo/remitente";
import type { Aviso } from "@/lib/avisos-comun";

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

const REMITENTE = remitente("Facilapr");
const MAXIMO = 15;

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Los avisos nuevos (o el resumen del día) de una persona del comité, en un solo correo. Falso si no salió. */
export async function enviarCorreoAvisos({ destinatario, comite, avisos, resumen }: { destinatario: string; comite: string; avisos: Aviso[]; resumen: boolean }): Promise<boolean> {
  if (!resend) {
    console.error("RESEND_API_KEY no configurada: no se pudieron mandar los avisos.");
    return false;
  }
  const url = `https://${process.env.NEXT_PUBLIC_DOMINIO_RAIZ ?? "facilapr.cl"}/panel/notificaciones`;
  const n = avisos.length;
  const titulo = resumen ? `${n} ${n === 1 ? "pendiente" : "pendientes"} en ${comite}` : n === 1 ? avisos[0].titulo : `${n} avisos nuevos de ${comite}`;
  const visibles = avisos.slice(0, MAXIMO);
  const resto = n - visibles.length;
  const pie = "Recibes este correo porque lo activaste en Notificaciones → Preferencias. Ahí mismo lo puedes apagar.";
  try {
    const { error } = await resend.emails.send({
      from: REMITENTE,
      to: destinatario,
      subject: (resumen || n > 1 ? titulo : `${titulo} · ${comite}`).replace(/[\r\n]+/g, " ").slice(0, 200),
      html: `
        <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; color: #18181b; line-height: 1.5;">
          <p style="font-size: 1.05em;"><strong>${escapar(titulo)}</strong></p>
          ${visibles.map((a) => `<p style="margin: 0; padding: 10px 0; border-top: 1px solid #ebe9f5;"><strong>${a.urgente ? '<span style="color: #c8102e;">Urgente:</span> ' : ""}${escapar(a.titulo)}</strong><br /><span style="color: #71717a;">${escapar(a.sub)}</span></p>`).join("")}
          ${resto > 0 ? `<p style="color: #71717a;">Y ${resto} más.</p>` : ""}
          <p style="margin: 24px 0;"><a href="${escapar(url)}" style="display: inline-block; background: #3a0ce3; color: #fff; padding: 10px 18px; border-radius: 10px; text-decoration: none; font-weight: 600;">Ver notificaciones</a></p>
          <p style="color: #71717a; font-size: 0.85em;">${pie}</p>
        </div>
      `,
      text: `${titulo}\n\n${visibles.map((a) => `- ${a.urgente ? "Urgente: " : ""}${a.titulo}${a.sub ? ` (${a.sub})` : ""}`).join("\n")}${resto > 0 ? `\nY ${resto} más.` : ""}\n\nVer notificaciones: ${url}\n\n${pie}`,
    });
    if (error) console.error("No se pudieron mandar los avisos por correo:", error.message);
    return !error;
  } catch (e) {
    console.error("No se pudieron mandar los avisos por correo:", e instanceof Error ? e.message : "error");
    return false;
  }
}
