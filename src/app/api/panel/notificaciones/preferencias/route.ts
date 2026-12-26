import { requireApr } from "@/lib/apr-session";
import { guardarPreferencias, preferenciasSchema } from "@/lib/estado-avisos";

/** Guarda qué avisos quiere recibir quien está mirando, y por dónde. */
export async function PUT(request: Request) {
  const { user } = await requireApr({ tesorero: true, secretario: true });
  const datos = preferenciasSchema.safeParse(await request.json().catch(() => null));
  if (!datos.success) return Response.json({ error: "Datos inválidos." }, { status: 400 });
  try {
    await guardarPreferencias(user.id, datos.data);
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[notificaciones] no se pudieron guardar las preferencias:", e instanceof Error ? e.message.split("\n")[0] : "error");
    return Response.json({ error: "No se pudo guardar." }, { status: 503 });
  }
}
