import { mandarAvisosPorCorreo } from "@/lib/avisos-correo";

export const maxDuration = 300;

/**
 * El resumen diario y los avisos por correo que quedaron esperando. Vercel lo llama una vez por hora, de 08:00 a 22:00 en
 * Chile: son varias líneas en vercel.json porque cada una puede correr solo una vez al día.
 */
export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return Response.json({ error: "Proceso no configurado." }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secreto}`) return Response.json({ error: "No autorizado." }, { status: 401 });
  try {
    return Response.json({ ok: true, ...(await mandarAvisosPorCorreo()) });
  } catch (e) {
    // Mientras no exista la tabla de preferencias no hay nada que mandar.
    console.error("[avisos por correo]", e instanceof Error ? e.message.split("\n")[0] : "error");
    return Response.json({ ok: false });
  }
}
