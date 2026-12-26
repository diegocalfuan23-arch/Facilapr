"use client";

import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { INTERVALO_RAPIDO } from "@/lib/avisos-datos";
import type { Aviso, PreferenciasAvisos } from "@/lib/avisos-comun";
import type { DatosCampana } from "@/lib/campana";
import { usePreferencia } from "@/lib/preferencia";

const CLAVE = ["campana"];

async function pedir(url: string, opciones?: RequestInit) {
  const r = await fetch(url, { cache: "no-store", ...opciones });
  // Sin sesión, el servidor manda al inicio de sesión: eso no son datos.
  if (!r.ok || r.redirected) throw new Error("No se pudo guardar. Inténtalo de nuevo.");
  return r.json();
}
const mandar = (url: string, method: "POST" | "PUT", datos: unknown) => pedir(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(datos) });
const pedirCampana = (): Promise<DatosCampana> => pedir("/api/panel/campana");

/**
 * Los avisos y los números del menú: parte con lo que calculó el servidor y se vuelve a pedir sola mientras la pestaña
 * está a la vista. La campana, el menú y el centro de notificaciones usan la misma consulta.
 */
export function useCampana(inicial: DatosCampana, activa = true): DatosCampana {
  const cliente = useQueryClient();
  const { data } = useQuery({ queryKey: CLAVE, queryFn: pedirCampana, initialData: inicial, refetchInterval: INTERVALO_RAPIDO, enabled: activa });
  // Al resolver algo, el panel vuelve del servidor con los números al día: no hay que esperar la próxima consulta.
  useEffect(() => {
    cliente.setQueryData(CLAVE, inicial);
  }, [cliente, inicial]);
  return data;
}

type Cambio = { avisos: Aviso[]; leida: boolean } | { avisos: Aviso[]; archivada: boolean };

/** Los avisos con lo que se puede hacer con ellos. El cambio se ve al instante y se deshace si no se pudo guardar. */
export function useAvisos() {
  const cliente = useQueryClient();
  const { data } = useQuery({ queryKey: CLAVE, queryFn: pedirCampana });
  // Mientras falte la tabla, lo leído se recuerda en este navegador.
  const [locales, guardarLocales] = usePreferencia<string[]>("facilapr:campana-leidas");

  const avisos = (data?.avisos ?? []).map((a) =>
    data?.sinTabla && !a.leida && locales?.some((l) => l.startsWith(`${a.id}|`) && Number(l.slice(a.id.length + 1)) >= a.cuando) ? { ...a, leida: true } : a
  );

  const { mutate } = useMutation({
    mutationFn: async ({ avisos, ...cambio }: Cambio) => {
      if (data?.sinTabla && "leida" in cambio && cambio.leida) {
        guardarLocales([...(locales ?? []).slice(-50), ...avisos.filter((a) => !a.evento).map((a) => `${a.id}|${a.cuando}`)]);
        avisos = avisos.filter((a) => a.evento);
        if (avisos.length === 0) return;
      }
      await mandar("/api/panel/notificaciones", "POST", { ...cambio, avisos: avisos.map((a) => ({ id: a.id, cuando: a.cuando, evento: a.evento ?? false })) });
    },
    onMutate: async (cambio) => {
      await cliente.cancelQueries({ queryKey: CLAVE });
      const antes = cliente.getQueryData<DatosCampana>(CLAVE);
      const ids = new Set(cambio.avisos.map((a) => a.id));
      cliente.setQueryData<DatosCampana>(CLAVE, (d) => {
        if (!d) return d;
        if ("leida" in cambio) return { ...d, avisos: d.avisos.map((a) => (ids.has(a.id) ? { ...a, leida: cambio.leida } : a)) };
        const otros = d.avisos.filter((a) => !ids.has(a.id));
        return { ...d, avisos: cambio.archivada ? otros : [...otros, ...cambio.avisos].sort((a, b) => b.cuando - a.cuando) };
      });
      return { antes };
    },
    onError: (e, _c, r) => {
      if (r?.antes) cliente.setQueryData(CLAVE, r.antes);
      toast.error(e.message);
    },
    onSettled: () => cliente.invalidateQueries({ queryKey: CLAVE }),
  });

  return {
    datos: data,
    avisos,
    marcar: (cuales: Aviso[], leida: boolean) => cuales.length > 0 && mutate({ avisos: cuales, leida }),
    archivar: (a: Aviso, archivada: boolean, alGuardar?: () => void) => mutate({ avisos: [a], archivada }, { onSuccess: alGuardar }),
  };
}

export function useGuardarPreferencias() {
  const cliente = useQueryClient();
  return useMutation({
    mutationFn: (p: PreferenciasAvisos) => mandar("/api/panel/notificaciones/preferencias", "PUT", p),
    onSuccess: async (_r, preferencias) => {
      await cliente.cancelQueries({ queryKey: CLAVE });
      cliente.setQueryData<DatosCampana>(CLAVE, (d) => (d ? { ...d, preferencias } : d));
      toast.success("Preferencias guardadas");
      return cliente.invalidateQueries({ queryKey: CLAVE });
    },
    onError: (e) => toast.error(e.message),
  });
}
