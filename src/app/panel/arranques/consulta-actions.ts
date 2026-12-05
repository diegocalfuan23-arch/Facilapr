"use server";

import { requireAdmin } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { listarPersonasConArranques } from "@/lib/arranques";

/** Los titulares con sus arranques, para pedirlos sin recargar la página (la usa TanStack Query). */
export async function consultarArranques() {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) throw new Error("Arranques está disponible desde el plan Estándar.");
  return listarPersonasConArranques(apr.id);
}
