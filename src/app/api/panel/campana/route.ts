import { requireApr } from "@/lib/apr-session";
import { datosCampana } from "@/lib/campana";

export const dynamic = "force-dynamic";

/**
 * Lo que miran la campana, el centro de notificaciones y los números del menú. Es una dirección fija y no una acción de
 * servidor a propósito: las acciones cambian de identificador en cada publicación, y las pestañas ya abiertas dejaban de
 * actualizarse hasta refrescar.
 */
export async function GET() {
  const { user, apr } = await requireApr({ tesorero: true, secretario: true });
  const rol = user.rol === "OPERADOR" || user.rol === "TESORERO" || user.rol === "REVISOR" || user.rol === "SECRETARIO" ? user.rol : "ADMIN";
  const datos = await datosCampana({ apr, rol, userId: user.id });
  // `pendientes` y `eventos` son para las pestañas que quedaron abiertas con la campana anterior.
  const pendientes = datos.avisos.map((a) => ({ id: a.id, tipo: a.cat, titulo: a.titulo, detalle: a.sub, href: a.href ?? "/panel/notificaciones", cuando: a.cuando }));
  return Response.json({ ...datos, pendientes, eventos: [] }, { headers: { "Cache-Control": "no-store" } });
}
