import { requireApr } from "@/lib/apr-session";
import { datosCampana } from "@/lib/campana";

export const dynamic = "force-dynamic";

/**
 * Lo que miran la campana y los números del menú. Es una dirección fija y no una acción de servidor a propósito: las
 * acciones cambian de identificador en cada publicación, y las pestañas ya abiertas dejaban de actualizarse hasta refrescar.
 */
export async function GET() {
  const { user, apr } = await requireApr({ tesorero: true });
  const rol = user.rol === "OPERADOR" || user.rol === "TESORERO" || user.rol === "REVISOR" || user.rol === "SECRETARIO" ? user.rol : "ADMIN";
  return Response.json(await datosCampana({ apr, rol, userId: user.id }), { headers: { "Cache-Control": "no-store" } });
}
