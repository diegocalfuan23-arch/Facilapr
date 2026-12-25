"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { INTERVALO_RAPIDO } from "@/lib/avisos-datos";
import type { DatosCampana } from "@/lib/campana";

async function pedirCampana(): Promise<DatosCampana> {
  const r = await fetch("/api/panel/campana", { cache: "no-store" });
  // Sin sesión, el servidor manda al inicio de sesión: eso no son datos.
  if (!r.ok || r.redirected) throw new Error("No se pudo actualizar la campana");
  return r.json();
}

/**
 * Lo pendiente y lo que pasó, para la campana y para los números del menú: parte con lo que calculó el servidor y se
 * vuelve a pedir sola mientras la pestaña está a la vista. Las dos usan la misma consulta.
 */
export function useCampana(inicial: DatosCampana, activa = true): DatosCampana {
  const cliente = useQueryClient();
  const { data } = useQuery({ queryKey: ["campana"], queryFn: pedirCampana, initialData: inicial, refetchInterval: INTERVALO_RAPIDO, enabled: activa });
  // Al resolver algo, el panel vuelve del servidor con los números al día: no hay que esperar la próxima consulta.
  useEffect(() => {
    cliente.setQueryData(["campana"], inicial);
  }, [cliente, inicial]);
  return data;
}
