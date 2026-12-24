"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

/** Guarda una preferencia del usuario en este navegador (sin tocar el servidor): arranca en `inicial` y se lee ya en el cliente. */
export function usePreferencia<T>(clave: string) {
  const suscribir = useCallback(
    (aviso: () => void) => {
      const alCambiar = (e: Event) => {
        if (e.type === "storage" && (e as StorageEvent).key !== clave) return;
        aviso();
      };
      window.addEventListener("storage", alCambiar);
      window.addEventListener(`pref:${clave}`, alCambiar);
      return () => {
        window.removeEventListener("storage", alCambiar);
        window.removeEventListener(`pref:${clave}`, alCambiar);
      };
    },
    [clave]
  );
  const crudo = useSyncExternalStore(
    suscribir,
    () => {
      try {
        return localStorage.getItem(clave);
      } catch {
        return null;
      }
    },
    () => null
  );
  const valor = useMemo<T | null>(() => {
    try {
      return crudo ? (JSON.parse(crudo) as T) : null;
    } catch {
      return null;
    }
  }, [crudo]);
  const guardar = useCallback(
    (nuevo: T) => {
      try {
        localStorage.setItem(clave, JSON.stringify(nuevo));
      } catch {}
      window.dispatchEvent(new Event(`pref:${clave}`));
    },
    [clave]
  );
  return [valor, guardar] as const;
}
