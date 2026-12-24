"use client";

import { useCallback, useEffect, useState } from "react";
import type { Punto } from "@/lib/ubicacion";

export type PermisoUbicacion = "prompt" | "granted" | "denied" | "no-disponible";

/**
 * El permiso de ubicación del teléfono y, si está dado, dónde está quien mira (se va actualizando).
 * Sin la API de permisos (algunos navegadores) se parte en «prompt» y se resuelve al pedirla.
 */
export function useUbicacionTerreno() {
  const [permiso, setPermiso] = useState<PermisoUbicacion>(() => (typeof navigator !== "undefined" && !("geolocation" in navigator) ? "no-disponible" : "prompt"));
  const [aqui, setAqui] = useState<(Punto & { precision: number }) | null>(null);

  useEffect(() => {
    if (!("geolocation" in navigator)) return;
    let p: PermissionStatus | null = null;
    const alCambiar = () => p && setPermiso(p.state);
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((estado) => {
        p = estado;
        setPermiso(estado.state);
        estado.addEventListener("change", alCambiar);
      })
      .catch(() => {});
    return () => p?.removeEventListener("change", alCambiar);
  }, []);

  // Con el permiso dado, se sigue la posición mientras la pantalla esté abierta.
  useEffect(() => {
    if (permiso !== "granted") return;
    const id = navigator.geolocation.watchPosition(
      (g) => setAqui({ lat: g.coords.latitude, lng: g.coords.longitude, precision: g.coords.accuracy }),
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [permiso]);

  /** Muestra el aviso del sistema para dar el permiso (solo aparece si aún no se ha decidido). */
  const pedir = useCallback(() => {
    if (!("geolocation" in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (g) => {
        setPermiso("granted");
        setAqui({ lat: g.coords.latitude, lng: g.coords.longitude, precision: g.coords.accuracy });
      },
      (e) => setPermiso(e.code === e.PERMISSION_DENIED ? "denied" : "granted"),
      { enableHighAccuracy: true, timeout: 20000 }
    );
  }, []);

  return { permiso, aqui, pedir };
}
