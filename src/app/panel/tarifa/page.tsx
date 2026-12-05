import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireFinanzas } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { hoyEnChile } from "@/lib/finanzas-comun";
import { datosTarifa } from "@/lib/tarifa";
import { anioPedido, aniosDisponibles } from "@/lib/tarifa-comun";
import { ConsultasProvider } from "@/components/panel/consultas-provider";
import { TarifaVista } from "@/components/panel/tarifa-vista";

export const metadata: Metadata = {
  title: "Datos tarifarios",
};

export default async function TarifaPage({ searchParams }: { searchParams: Promise<{ anio?: string }> }) {
  const { apr, user } = await requireFinanzas({ lectura: true });
  const plan = apr.plan as Plan;
  if (!puede(plan, "finanzas")) redirect("/panel");

  const hoy = hoyEnChile();
  const anio = anioPedido((await searchParams).anio, hoy);
  const d = await datosTarifa(apr.id, anio, hoy, { activos: false });

  return (
    <ConsultasProvider>
      <TarifaVista
        anioInicial={anio}
        limites={aniosDisponibles(hoy)}
        iniciales={{ meses: d.meses, consumo: d.consumo, ingresos: d.ingresos, egresos: d.egresos, totalIngresos: d.totalIngresos, totalEgresos: d.totalEgresos }}
        tarifa={{
          cargoFijo: apr.tarifaCargoFijo,
          valorM3: apr.tarifaMetroCubico,
          cargoFijoComercial: apr.tarifaCargoFijoComercial,
          valorM3Comercial: apr.tarifaMetroCubicoComercial,
        }}
        // La configuración es solo del administrador.
        puedeCambiarTarifa={user.rol === "ADMIN"}
      />
    </ConsultasProvider>
  );
}
