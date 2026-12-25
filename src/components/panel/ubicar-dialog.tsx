"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { Check, Loader2, Search } from "lucide-react";
import { buscarEnGoogle, resolverEnlaceMapa } from "@/app/panel/rutas/lugar-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { buscarLugares, coordenadasDe, esEnlaceCorto, type Lugar } from "@/lib/lugares";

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
  titulo,
  cerca,
  onCerrar,
  onGuardar,
}: {
  socio: { id: string; nombre: string; punto?: Punto };
  /** En vez de «Ubicar a …». */
  titulo?: string;
  /** Alrededor de dónde abrir el mapa si el socio todavía no tiene punto. */
  cerca?: Punto;
  onCerrar: () => void;
  /** Quien lo abre muestra el punto al tiro y lo guarda. */
  onGuardar: (p: Punto & { precision: number }) => void;
}) {
  const [texto, setTexto] = useState("");
  const [punto, setPunto] = useState<Punto | undefined>(socio.punto);
  const [ir, setIr] = useState<Punto | undefined>();
  const [lugares, setLugares] = useState<Lugar[]>([]);
  const [buscando, setBuscando] = useState(false);
  /** La lista viene de Google: esos puntos solo llevan el mapa hasta allá y la persona toca el exacto. */
  const [deGoogle, setDeGoogle] = useState(false);
  const [referencia, setReferencia] = useState<Punto | undefined>();
  /** Qué pasó con la búsqueda por nombre: se dice aquí mismo, a la vista. */
  const [aviso, setAviso] = useState<"nada" | "parecidos" | null>(null);

  function elegir(p: Punto) {
    setLugares([]);
    setAviso(null);
    setReferencia(undefined);
    setPunto(p);
    setIr(p);
  }

  function mirar(p: Punto) {
    setLugares([]);
    setReferencia(p);
    setPunto(undefined);
    setIr(p);
  }

  // Se busca solo al enviar, no mientras se escribe: el buscador de OpenStreetMap lo pide así.
  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    const t = texto.trim();
    if (!t || buscando) return;
    setBuscando(true);
    setLugares([]);
    setAviso(null);
    try {
      const directo = coordenadasDe(t) ?? (esEnlaceCorto(t) ? await resolverEnlaceMapa(t) : null);
      if (directo) return elegir(directo);
      if (/^https?:\/\//i.test(t)) return void toast.error("Ese enlace no trae la ubicación.");
      const google = await buscarEnGoogle(t, punto ?? cerca).catch(() => null);
      setDeGoogle(Boolean(google?.length));
      if (google?.length) return void setLugares(google);
      const r = await buscarLugares(t, punto ?? cerca);
      setLugares(r.lugares);
      setAviso(r.lugares.length === 0 ? "nada" : r.parecidos ? "parecidos" : null);
    } catch {
      toast.error("No pudimos buscar. Revisa la conexión.");
    } finally {
      setBuscando(false);
    }
  }

  function guardar() {
    if (punto) onGuardar({ ...punto, precision: PRECISION_A_MANO_M });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[94dvh] gap-4 overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="pr-8">{titulo ?? `Ubicar a ${socio.nombre}`}</DialogTitle>
        </DialogHeader>
        <form onSubmit={buscar} className="flex gap-2">
          <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Lugar, coordenadas o enlace de mapa" aria-label="Buscar ubicación" className="h-10" />
          <Button type="submit" variant="outline" aria-label="Buscar" disabled={buscando} className="h-10">
            {buscando ? <Loader2 className="animate-spin" /> : <Search />}
          </Button>
        </form>
        {aviso ? (
          <p role="status" className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground">
            {aviso === "nada" ? "No lo encontramos." : "No está con ese nombre. Parecidos:"}
            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(texto.trim())}`} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline">
              Buscar en Google Maps y pegar el enlace
            </a>
          </p>
        ) : null}
        {lugares.length > 0 ? (
          <ul className="max-h-40 overflow-y-auto rounded-lg border">
            {lugares.map((l) => (
              <li key={`${l.lat},${l.lng}`}>
                <button type="button" onClick={() => (deGoogle ? mirar : elegir)({ lat: l.lat, lng: l.lng })} className="w-full px-3 py-2 text-left text-[13px] hover:bg-muted">
                  {l.nombre}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {lugares.length > 0 && deGoogle ? <p className="-mt-3 text-right text-[11px] text-muted-foreground">Google Maps</p> : null}
        <MapaUbicar punto={punto} ir={ir} cerca={cerca} referencia={referencia} onElegir={setPunto} />
        <Button type="button" disabled={!punto} onClick={guardar} className="h-11">
          <Check />
          {punto ? "Guardar ubicación" : referencia ? "Toca el punto exacto" : "Toca el mapa"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
