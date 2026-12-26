import { mandarAvisosPorCorreo } from "@/lib/avisos-correo";

export const maxDuration = 300;

/** Manda los avisos por correo. Lo llama cada 15 minutos el mismo reloj de GitHub que revisa el SII, con su secreto. */
export async function POST(request: Request) {
  const secretos = [process.env.CRON_SECRET, process.env.SII_RELOJ_SECRET].filter(Boolean);
  if (secretos.length === 0) return Response.json({ error: "Proceso no configurado." }, { status: 503 });
  const recibido = request.headers.get("authorization");
  if (!secretos.some((s) => recibido === `Bearer ${s}`)) return Response.json({ error: "No autorizado." }, { status: 401 });
  try {
    return Response.json({ ok: true, ...(await mandarAvisosPorCorreo()) });
  } catch (e) {
    // Mientras no exista la tabla de preferencias no hay nada que mandar.
    console.error("[avisos por correo]", e instanceof Error ? e.message.split("\n")[0] : "error");
    return Response.json({ ok: false });
  }
}
