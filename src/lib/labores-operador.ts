import { listarLabores } from "@/lib/labores";
import { rutasDelComite } from "@/lib/rutas";
import type { LaborFila } from "@/lib/labores-comun";

const normal = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

/**
 * Las labores asignadas a un operador: las que lo tienen de responsable (por su nombre) o que están en una
 * ruta que él recorre. Es lo único que ve en Labores, y lo único cuyo estado puede mover.
 */
export async function laboresDelOperador(aprId: string, user: { id: string; name: string }): Promise<LaborFila[]> {
  const [todas, rutas] = await Promise.all([listarLabores(aprId), rutasDelComite(aprId, user.id, "ADMIN", true)]);
  const suyas = new Set(rutas.filter((r) => r.operadorId === user.id).map((r) => r.id));
  const nombre = normal(user.name ?? "");
  return todas.filter((l) => (nombre && l.responsable && normal(l.responsable) === nombre) || l.rutas.some((r) => suyas.has(r.id)));
}
