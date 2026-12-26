import { requireApr } from "@/lib/apr-session";
import { cambiarAvisos, cambioAvisosSchema } from "@/lib/estado-avisos";

/** Marca avisos como leídos o no leídos, o los archiva, para quien está mirando. */
export async function POST(request: Request) {
  const { user, apr } = await requireApr({ tesorero: true, secretario: true });
  const cambio = cambioAvisosSchema.safeParse(await request.json().catch(() => null));
  if (!cambio.success) return Response.json({ error: "Datos inválidos." }, { status: 400 });
  try {
    await cambiarAvisos(apr.id, user.id, cambio.data);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[notificaciones] no se pudo guardar el cambio:", e instanceof Error ? e.message.split("\n")[0] : "error");
    return Response.json({ error: "No se pudo guardar." }, { status: 503 });
  }
}
