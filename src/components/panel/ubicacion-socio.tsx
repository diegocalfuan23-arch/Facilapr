"use client";

import { useEffect, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Check, Crosshair, Loader2, LocateFixed, MapPin } from "lucide-react";
import { marcarUbicacion } from "@/app/panel/lecturas/ubicacion-actions";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { encolarUbicacion } from "@/lib/ubicaciones-offline";
import { PRECISION_BUENA_M, distanciaM, rumboGrados, textoDistancia, textoRumbo, type Punto } from "@/lib/ubicacion";
import { cn } from "@/lib/utils";


// Leaflet necesita `window`: el mapa se carga solo en el navegador y solo cuando se pide.
const MapaTerreno = dynamic(() => import("@/components/panel/mapa-arranques").then((m) => m.MapaTerreno), {
  ssr: false,
  loading: () => <div className="h-[200px] animate-pulse rounded-xl bg-[#ECEAF4]" />,
});

export type UbicacionSocio = { lat: number; lng: number; precision: number | null };
type Gps = Punto & { precision: number };

/**
 * Dónde queda el socio, para quien sale a terreno. Con ubicación: a cuántos metros y hacia dónde está, según el GPS del
 * teléfono (sin mapas ni internet). Sin ubicación: se marca parado frente a la casa y queda para las próximas visitas.
 */
export function UbicacionSocioCampo({
  socioId,
  nombre,
  numero,
  ubicacion,
  abierta,
  onAbierta,
  onEstado,
}: {
  socioId: string;
  nombre: string;
  numero?: string | null;
  ubicacion: UbicacionSocio | null;
  /** Si lo controla quien la usa (para abrir la hoja desde «Marcar ubicación y registrar»). */
  abierta?: boolean;
  onAbierta?: (v: boolean) => void;
  /** Avisa si la ubicación quedó guardada, sin marcar o para después. */
  onEstado?: (e: "guardada" | "sin" | "despues") => void;
}) {
  const [guardada, setGuardada] = useState<UbicacionSocio | null>(null);
  const [remarcando, setRemarcando] = useState(false);
  const actual = remarcando ? null : (guardada ?? ubicacion);
  const [interna, setInterna] = useState(false);
  const hoja = abierta ?? interna;
  const setHoja = (v: boolean) => (onAbierta ? onAbierta(v) : setInterna(v));
  const [despues, setDespues] = useState(false);
  const [ayuda, setAyuda] = useState(false);
  const [gps, setGps] = useState<Gps | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  // El GPS se enciende solo cuando hace falta: para mostrar la distancia, para marcar o para ver el mapa.
  const necesitaGps = Boolean(actual) || hoja;
  useEffect(() => {
    if (!necesitaGps) return;
    if (!("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setGps({ lat: p.coords.latitude, lng: p.coords.longitude, precision: Math.round(p.coords.accuracy) });
        setError(null);
      },
      (e) => setError(e.code === 1 ? "Permite el acceso a la ubicación en el navegador." : "Todavía no hay señal de GPS."),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [necesitaGps]);

  function guardar() {
    if (!gps) return;
    const u = { socioId, lat: gps.lat, lng: gps.lng, precision: gps.precision };
    const alTeléfono = () => {
      encolarUbicacion(u);
      setGuardada({ lat: u.lat, lng: u.lng, precision: u.precision });
      setRemarcando(false);
      setHoja(false);
      onEstado?.("guardada");
      toast.message("Ubicación guardada en este teléfono: se envía al volver la señal.");
    };
    if (!navigator.onLine) return alTeléfono();
    iniciar(async () => {
      try {
        const r = await marcarUbicacion(u.socioId, u.lat, u.lng, u.precision);
        if (r.ok) {
          setGuardada({ lat: u.lat, lng: u.lng, precision: u.precision });
          setRemarcando(false);
          setHoja(false);
          onEstado?.("guardada");
          toast.success("Ubicación guardada");
        } else toast.error(r.error);
      } catch {
        alTeléfono();
      }
    });
  }

  function abrirMapa(e: React.MouseEvent<HTMLAnchorElement>) {
    // El enlace «geo:» deja que el teléfono elija con qué app abrirlo. En iPhone no existe: se abre OpenStreetMap.
    if (actual && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
      e.preventDefault();
      window.open(`https://www.openstreetmap.org/?mlat=${actual.lat}&mlon=${actual.lng}#map=18/${actual.lat}/${actual.lng}`, "_blank", "noopener");
    }
  }

  const aqui = gps ? { lat: gps.lat, lng: gps.lng } : null;
  const metros = aqui && actual ? distanciaM(aqui, actual) : null;
  const buena = gps !== null && gps.precision <= PRECISION_BUENA_M;
  const primero = nombre.split(" ")[0];

  return (
    <>
      {actual ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#e7f8ef] px-3 py-2.5 text-sm font-semibold text-[#0b7a46]">
          <Check className="size-4 flex-none" strokeWidth={3} aria-hidden />
          <span className="min-w-0 flex-1 truncate">
            Ubicación guardada
            {metros !== null && aqui ? (
              <span className="font-medium"> · {metros < 15 ? "ya estás aquí" : `a ${textoDistancia(metros)} ${textoRumbo(rumboGrados(aqui, actual))}`}</span>
            ) : null}
          </span>
          <button type="button" onClick={() => setHoja(true)} className="text-xs font-semibold underline-offset-2 hover:underline">
            Ver mapa
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setHoja(true)} className="mt-3 flex w-full items-center gap-2 rounded-xl bg-[#fff1d6] px-3 py-2.5 text-left text-sm font-semibold text-[#8a5a00] transition-colors hover:bg-[#ffe9bf]">
          <MapPin className="size-4 flex-none" aria-hidden />
          <span className="flex-1">{despues ? "Ubicación pendiente" : "Sin ubicación"}</span>
          <span className="rounded-lg bg-white px-2.5 py-1 text-xs text-[#8a5a00] shadow-xs">Marcar</span>
        </button>
      )}

      <Sheet open={hoja} onOpenChange={setHoja}>
        <SheetContent side="bottom" className="mx-auto max-w-[430px] gap-0 rounded-t-3xl p-0">
          <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-muted" />
          <SheetHeader className="px-5 pt-3 pb-3 text-left">
            <SheetTitle className="text-lg">{actual ? "Ubicación del arranque" : "Marca la ubicación del arranque"}</SheetTitle>
            <SheetDescription>{actual ? `${nombre}${numero ? ` · N.º ${numero}` : ""}` : `Párate junto al medidor de ${primero} y guarda el punto.`}</SheetDescription>
          </SheetHeader>

          <div className="relative mx-5 overflow-hidden rounded-2xl">
            <MapaTerreno casa={actual ?? undefined} yo={gps} alto={224} />
            <span className={cn("absolute top-3 left-3 z-[500] flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold shadow-xs", buena ? "bg-[#e7f8ef] text-[#0b7a46]" : "bg-white text-[#8a5a00]")}>
              {gps === null ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : buena ? <LocateFixed className="size-3.5" aria-hidden /> : <Crosshair className="size-3.5" aria-hidden />}
              {gps === null ? (error ?? "Buscando señal GPS…") : `Precisión ±${gps.precision} m`}
            </span>
          </div>

          <div className="grid gap-2 p-5">
            {actual ? (
              <>
                <a href={`geo:${actual.lat},${actual.lng}?q=${actual.lat},${actual.lng}`} onClick={abrirMapa} className="text-center text-xs font-semibold text-primary hover:underline">
                  Abrir en la app de mapas
                </a>
                <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={() => setRemarcando(true)}>
                  Volver a marcar
                </Button>
                <Button type="button" variant="outline" className="h-12 rounded-xl" onClick={() => setHoja(false)}>
                  Cerrar
                </Button>
              </>
            ) : (
              <>
                <Button type="button" className="h-12 rounded-xl text-base" disabled={gps === null || guardando} onClick={guardar}>
                  {guardando || gps === null ? <Loader2 className="animate-spin" /> : <Check />}
                  {gps === null ? "Esperando señal GPS…" : buena ? "Guardar ubicación" : "Guardar igual"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-11 rounded-xl"
                  onClick={() => {
                    setDespues(true);
                    onEstado?.("despues");
                    setHoja(false);
                  }}
                >
                  Marcar después
                </Button>
                {ayuda ? (
                  <p className="rounded-xl bg-muted/60 px-3.5 py-3 text-[13px] text-muted-foreground">
                    Si no aparece tu ubicación, activa el GPS del teléfono y permite la ubicación para Facilapr en el candado de la barra de direcciones. Al aire libre la precisión mejora en segundos.
                  </p>
                ) : (
                  <button type="button" onClick={() => setAyuda(true)} className="text-center text-xs font-semibold text-primary">
                    ¿No aparece tu ubicación?
                  </button>
                )}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
