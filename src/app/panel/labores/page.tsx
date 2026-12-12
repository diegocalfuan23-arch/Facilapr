import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { listarLabores } from "@/lib/labores";
import { laboresDelOperador } from "@/lib/labores-operador";
import { avanzarLaboresVencidas } from "@/lib/labores-auto";
import { listarInsumos } from "@/lib/inventario";
import { operadoresDelComite, rutasDelComite } from "@/lib/rutas";
import { reparacionesSinLabor } from "@/lib/labor-orden";
import { LaboresVista } from "@/components/panel/labores-vista";

export const metadata: Metadata = {
  title: "Labores",
};

export default async function LaboresPage({ searchParams }: { searchParams: Promise<{ insumo?: string }> }) {
  const { user, apr } = await requireAdmin({ operador: true });
  const { insumo } = await searchParams;

  // Las labores usan el inventario: van con el mismo plan.
  if (!puede(apr.plan as Plan, "inventario")) redirect("/panel");

  // Las labores que llegaron a su hora pasan solas de estado antes de mostrarlas.
  await avanzarLaboresVencidas(apr.id);
  // El operador ve solo las labores asignadas a él, sin crear, editar ni borrar: solo mueve su estado.
  const operador = user.rol === "OPERADOR";
  const [labores, insumos, todasLasRutas, operadores, reparaciones] = await Promise.all([
    operador ? laboresDelOperador(apr.id, user) : listarLabores(apr.id),
    listarInsumos(apr.id),
    rutasDelComite(apr.id, user.id, "ADMIN"),
    operadoresDelComite(apr.id),
    operador ? Promise.resolve([]) : reparacionesSinLabor(apr.id),
  ]);
  const rutas = todasLasRutas.filter((r) => r.aprobada).map((r) => ({ id: r.id, nombre: r.nombre }));

  return <LaboresVista reparaciones={reparaciones} labores={labores} insumos={insumos} rutas={rutas} responsables={operadores.map((o) => o.nombre)} insumoInicial={!operador && insumos.some((i) => i.id === insumo) ? insumo : undefined} soloEstado={operador} />;
}
