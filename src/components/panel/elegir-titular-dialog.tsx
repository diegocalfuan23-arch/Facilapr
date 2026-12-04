"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Search } from "lucide-react";
import { asignarTitular } from "@/app/panel/arranques/actions";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AvatarSocio } from "@/components/panel/avatar-socio";
import type { ArranqueFila, SocioAsignable } from "@/lib/arranques-comun";
import { formatearRut } from "@/lib/formato";
import { cn } from "@/lib/utils";

const GRIS = "text-[#5B5970]";
const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Elegir el titular de un arranque. Un socio puede ser titular de varios: elegirlo no le quita los que ya tiene. */
export function ElegirTitularDialog({ arranque, socios, onCerrar }: { arranque: ArranqueFila; socios: SocioAsignable[]; onCerrar: () => void }) {
  const [q, setQ] = useState("");
  const [pendiente, iniciar] = useTransition();

  const lista = useMemo(() => {
    const t = sinTildes(q.trim());
    return socios.filter((s) => !t || sinTildes(`${s.numero ?? ""} ${s.nombre} ${s.rut ?? ""}`).includes(t));
  }, [socios, q]);

  function elegir(s: SocioAsignable) {
    iniciar(async () => {
      const r = await asignarTitular(arranque.id, s.id);
      if (r.ok) {
        toast.success(`${s.nombre} es titular de ${arranque.nombre}`);
        onCerrar();
      } else toast.error(r.error);
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="flex max-h-[88vh] max-w-[520px] flex-col gap-0 overflow-hidden rounded-2xl p-0">
        <div className="shrink-0 border-b border-[#F0EEF6] px-6 pt-6 pb-4">
          <DialogTitle className="text-lg font-semibold">Titular de {arranque.nombre}</DialogTitle>
          <DialogDescription className={cn("mt-1 text-[13px]", GRIS)}>
            {arranque.titular ? `Hoy: ${arranque.titular.nombre}` : "Sin titular"}
          </DialogDescription>
          <div className="relative mt-4">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8A8799]" aria-hidden />
            <Input autoFocus aria-label="Buscar socio" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, N.° o RUT" className="h-10 rounded-lg border-[#E4E1F0] pl-9 shadow-none" />
          </div>
        </div>
        <ul className="min-h-[240px] flex-1 overflow-y-auto px-2 py-2">
          {lista.slice(0, 300).map((s) => {
            const actual = arranque.titular?.id === s.id;
            const otros = s.arranqueIds.filter((id) => id !== arranque.id).length;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={pendiente || actual}
                  onClick={() => elegir(s)}
                  className={cn("flex w-full items-center gap-4 rounded-xl px-4 py-2 text-left transition-colors disabled:cursor-default", actual ? "bg-[#F5F3FE]" : "hover:bg-[#F8F7FC]")}
                >
                  <AvatarSocio id={s.id} nombre={s.nombre} className="size-9 text-[11px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{s.nombre}</span>
                    <span className={cn("block text-xs", GRIS)}>
                      {[s.numero ? `N.° ${s.numero}` : null, s.rut ? formatearRut(s.rut) : null, otros ? `titular de ${otros} arranque${otros === 1 ? "" : "s"} más` : null].filter(Boolean).join(" · ") || "Sin número"}
                    </span>
                  </span>
                  {actual && <span className="text-xs font-semibold text-[#2A07A8]">Titular</span>}
                </button>
              </li>
            );
          })}
          {lista.length > 300 && <li className={cn("px-4 py-4 text-center text-xs", GRIS)}>Se muestran los primeros 300. Escribe en el buscador para acotar.</li>}
          {lista.length === 0 && <li className={cn("px-4 py-12 text-center text-sm", GRIS)}>{q ? "Ningún socio coincide." : "Aún no hay socios cargados."}</li>}
        </ul>
        {pendiente && (
          <p role="status" className={cn("flex shrink-0 items-center gap-2 border-t border-[#F0EEF6] px-6 py-4 text-sm", GRIS)}>
            <Loader2 className="size-4 animate-spin" /> Guardando…
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
