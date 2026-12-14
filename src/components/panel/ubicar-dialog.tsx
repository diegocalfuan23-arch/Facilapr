"use client";

import { useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Check, Loader2, Search } from "lucide-react";
import { marcarUbicacion } from "@/app/panel/lecturas/ubicacion-actions";
import { resolverEnlaceMapa } from "@/app/panel/rutas/lugar-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { coordenadasDe, esEnlaceCorto, type Lugar } from "@/lib/lugares";

const MapaUbicar = dynamic(() => import("@/components/panel/mapa-arranques").then((m) => m.MapaUbicar), {
  ssr: false,
  loading: () => <div className="h-80 animate-pulse rounded-xl bg-[#ECEAF4]" />,
});

type Punto = { lat: number; lng: number };

/** Lo que se guarda como margen de un punto puesto a mano sobre el mapa: cuenta como confirmado. */
const PRECISION_A_MANO_M = 10;

/** Marcar dónde queda un socio sin estar ahí: buscando el lugar, pegando un enlace o tocando el mapa. */
export function UbicarDialog({
  socio,
  cerca,
  onCerrar,
  onGuardada,
}: {
  socio: { id: string; nombre: string; punto?: Punto };
  /** Alrededor de dónde abrir el mapa si el socio todavía no tiene punto. */
  cerca?: Punto;
  onCerrar: () => void;
  onGuardada: (p: Punto & { precision: number }) => void;
}) {
  const [texto, setTexto] = useState("");
  const [punto, setPunto] = useState<Punto | undefined>(socio.punto);
  const [ir, setIr] = useState<Punto | undefined>();
  const [lugares, setLugares] = useState<Lugar[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [guardando, iniciar] = useTransition();

  function elegir(p: Punto) {
    setLugares([]);
    setPunto(p);
    setIr(p);
  }

  // Se busca solo al enviar, no mientras se escribe: el buscador de OpenStreetMap lo pide así.
  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t || buscando) return;
    setBuscando(true);
    setLugares([]);
    try {
      const directo = coordenadasDe(t) ?? (esEnlaceCorto(t) ? await resolverEnlaceMapa(t) : null);
      if (directo) return elegir(directo);
      if (/^https?:\/\//i.test(t)) return void toast.error("Ese enlace no trae la ubicación.");
      const centro = punto ?? cerca;
      const q = new URLSearchParams({ format: "jsonv2", q: t, countrycodes: "cl", limit: "5", "accept-language": "es" });
      if (centro) q.set("viewbox", [centro.lng - 0.5, centro.lat + 0.5, centro.lng + 0.5, centro.lat - 0.5].join(","));
      const r = await fetch(`https://nominatim.openstreetmap.org/search?${q}`);
      if (!r.ok) throw new Error(String(r.status));
      const datos = (await r.json()) as { lat: string; lon: string; display_name: string }[];
      if (datos.length === 0) toast.error("No encontramos ese lugar. Toca el mapa o pega un enlace.");
      setLugares(datos.map((d) => ({ lat: Number(d.lat), lng: Number(d.lon), nombre: d.display_name })));
    } catch {
      toast.error("No pudimos buscar. Revisa la conexión.");
    } finally {
      setBuscando(false);
    }
  }

  function guardar() {
    if (!punto) return;
    iniciar(async () => {
      try {
        const r = await marcarUbicacion(socio.id, punto.lat, punto.lng, PRECISION_A_MANO_M);
        if (!r.ok) return void toast.error(r.error);
        toast.success("Ubicación guardada");
        onGuardada({ ...punto, precision: PRECISION_A_MANO_M });
      } catch {
        toast.error("No pudimos guardar. Revisa la conexión.");
      }
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[94dvh] gap-4 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="pr-8">Ubicar a {socio.nombre}</DialogTitle>
        </DialogHeader>
        <form onSubmit={buscar} className="flex gap-2">
          <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Lugar, coordenadas o enlace de mapa" aria-label="Buscar ubicación" className="h-10" />
          <Button type="submit" variant="outline" aria-label="Buscar" disabled={buscando} className="h-10">
            {buscando ? <Loader2 className="animate-spin" /> : <Search />}
          </Button>
        </form>
        {lugares.length > 0 ? (
          <ul className="max-h-40 overflow-y-auto rounded-lg border">
            {lugares.map((l) => (
              <li key={`${l.lat},${l.lng}`}>
                <button type="button" onClick={() => elegir({ lat: l.lat, lng: l.lng })} className="w-full px-3 py-2 text-left text-[13px] hover:bg-muted">
                  {l.nombre}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <MapaUbicar punto={punto} ir={ir} cerca={cerca} onElegir={setPunto} />
        <Button type="button" disabled={!punto || guardando} onClick={guardar} className="h-11">
          {guardando ? <Loader2 className="animate-spin" /> : <Check />}
          {punto ? "Guardar ubicación" : "Toca el mapa"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
