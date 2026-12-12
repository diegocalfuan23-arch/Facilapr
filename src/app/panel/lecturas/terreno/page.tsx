import type { Metadata } from "next";
import { requireApr } from "@/lib/apr-session";
import { datosTerreno } from "@/lib/terreno";
import { puede, type Plan } from "@/lib/planes";
import { listarLabores } from "@/lib/labores";
import { ordenesDelComite } from "@/lib/ordenes-datos";
import { LecturaForm } from "@/components/panel/lectura-form";

export const metadata: Metadata = {
  title: "Modo terreno",
};

/**
 * La pantalla de cargar lecturas, para quien sale a terreno: el operador y
 * también la directiva (p. ej. el presidente que toma las lecturas él mismo)
 * con su propia cuenta, sin necesitar un segundo usuario. Se instala como app y
 * guarda las lecturas sin señal, igual que la del operador.
 */
export default async function TerrenoPage() {
  const { user, apr } = await requireApr();
  const ordenes = (await ordenesDelComite(apr.id, ["EN_TRAMITE"])).filter((o) => o.tipo === "CORTE" || o.tipo === "REPOSICION" || o.tipo === "REPARACION");
  // Las labores del comité en rutas van con el mismo plan que el inventario.
  const labores = puede(apr.plan as Plan, "inventario")
    ? (await listarLabores(apr.id)).filter((l) => l.estado !== "HECHA" && l.rutas.length > 0).sort((a, b) => a.fecha.localeCompare(b.fecha))
    : [];
  return (
    <LecturaForm
      {...await datosTerreno(user.id, apr.id, user.rol ?? "OPERADOR")}
      ordenes={ordenes}
      labores={labores}
      puedeCargarSocios={user.rol === "ADMIN"}
    />
  );
}
