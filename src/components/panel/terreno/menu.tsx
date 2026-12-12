"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleHelp, LayoutGrid, LogOut, RefreshCw, ShieldCheck, type LucideIcon } from "lucide-react";
import { cerrarSesionPanel } from "@/components/auth/sign-out-button";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export type UsuarioTerreno = { nombre: string; rol: string; comite: string };

const ROLES: Record<string, string> = { ADMIN: "Administrador", OPERADOR: "Operador", SECRETARIO: "Secretaría" };
const PERMISO: Record<PermissionState, string> = { granted: "Permitida", denied: "Bloqueada: actívala en el candado del navegador", prompt: "Se pedirá al usarla" };

function Fila({ icono: Icono, titulo, detalle, onClick, peligro }: { icono: LucideIcon; titulo: string; detalle?: string; onClick: () => void; peligro?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left hover:bg-muted/60">
      <Icono className={cn("size-5 flex-none", peligro ? "text-[#b3122e]" : "text-muted-foreground")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className={cn("block text-[15px] font-semibold", peligro && "text-[#b3122e]")}>{titulo}</span>
        {detalle && <span className="block text-xs text-muted-foreground">{detalle}</span>}
      </span>
    </button>
  );
}

export function MenuTerreno({
  abierto,
  onAbierto,
  usuario,
  enCola,
  enLinea,
  onEnviar,
}: {
  abierto: boolean;
  onAbierto: (v: boolean) => void;
  usuario: UsuarioTerreno;
  enCola: number;
  enLinea: boolean;
  onEnviar: () => void;
}) {
  const router = useRouter();
  const [avisoSalir, setAvisoSalir] = useState(false);
  const [gps, setGps] = useState<PermissionState | null>(null);

  useEffect(() => {
    if (!abierto) return;
    navigator.permissions
      ?.query({ name: "geolocation" })
      .then((p) => setGps(p.state))
      .catch(() => {});
  }, [abierto]);

  const iniciales = usuario.nombre.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase();

  return (
    <Sheet
      open={abierto}
      onOpenChange={(v) => {
        onAbierto(v);
        if (!v) setAvisoSalir(false);
      }}
    >
      <SheetContent side="left" className="gap-0 p-0 data-[side=left]:w-[86%] data-[side=left]:max-w-[340px]">
        <SheetHeader className="border-b border-border p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-11 flex-none place-items-center rounded-full bg-primary text-sm font-bold text-white">{iniciales}</span>
            <div className="min-w-0">
              <SheetTitle className="truncate text-base">{usuario.nombre}</SheetTitle>
              <SheetDescription className="truncate">
                {ROLES[usuario.rol] ?? usuario.rol} · {usuario.comite}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <nav className="grid gap-0.5 p-2">
          <Fila icono={LayoutGrid} titulo="Ir al panel" onClick={() => router.push("/panel")} />
          <Fila
            icono={RefreshCw}
            titulo="Enviar pendientes ahora"
            detalle={enCola ? `${enCola} en el teléfono${enLinea ? "" : " · sin señal"}` : "Todo está enviado"}
            onClick={() => {
              onAbierto(false);
              onEnviar();
            }}
          />
          <Fila icono={ShieldCheck} titulo="Ubicación" detalle={gps ? PERMISO[gps] : undefined} onClick={() => navigator.geolocation?.getCurrentPosition(() => setGps("granted"), () => setGps("denied"))} />
          <Fila icono={CircleHelp} titulo="Cómo usar el modo terreno" onClick={() => window.open("/ayuda/tomar-lecturas-en-terreno", "_blank", "noopener")} />
        </nav>
        <div className="mt-auto border-t border-border p-2">
          {avisoSalir && enCola > 0 ? (
            <div className="m-2 rounded-xl bg-[#fde8eb] p-3 text-[13px] text-[#7a0c1f]">
              Tienes {enCola} sin enviar. No cierres sesión hasta que haya señal.
              <Button type="button" variant="outline" size="sm" className="mt-2 w-full bg-white" onClick={() => setAvisoSalir(false)}>
                Entendido
              </Button>
            </div>
          ) : (
            <Fila icono={LogOut} titulo="Cerrar sesión" peligro onClick={() => (enCola ? setAvisoSalir(true) : void cerrarSesionPanel(router))} />
          )}
          <p className="px-3 pb-2 text-[11px] text-muted-foreground">Facilapr · modo terreno</p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
