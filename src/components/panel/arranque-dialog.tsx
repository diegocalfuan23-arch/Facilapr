"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, MapPin } from "lucide-react";
import { guardarArranque, type ResultadoArranques } from "@/app/panel/arranques/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { ArranqueFila } from "@/lib/arranques-comun";
import { cn } from "@/lib/utils";

const GRIS = "text-[#5B5970]";

/** Corregir los datos de un arranque: nombre, dónde está y notas. El titular se cambia desde el detalle, y el punto exacto en su mapa. */
export function ArranqueDialog({ arranque, onCerrar }: { arranque: ArranqueFila; onCerrar: () => void }) {
  const [estado, enviar, pendiente] = useActionState<ResultadoArranques | null, FormData>(guardarArranque, null);
  const [nombre, setNombre] = useState(arranque.nombre);

  useEffect(() => {
    if (estado?.ok) {
      toast.success("Arranque actualizado");
      onCerrar();
    }
  }, [estado, onCerrar]);

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-w-[460px] rounded-2xl p-0">
        <form action={enviar} className="flex flex-col gap-4 p-6">
          <input type="hidden" name="id" value={arranque.id} />
          <div>
            <DialogTitle className="text-lg font-semibold">Editar {arranque.nombre}</DialogTitle>
            <DialogDescription className={cn("mt-1 text-[13px]", GRIS)}>Titular: {arranque.titular?.nombre ?? "sin asignar"}</DialogDescription>
          </div>
          <label className="flex flex-col gap-2 text-sm font-medium">
            Nombre
            <Input name="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={120} className="h-11 rounded-lg border-[#E4E1F0] shadow-none" />
          </label>
          <label className="flex flex-col gap-2 text-sm font-medium">
            Dónde está
            <div className="relative">
              <MapPin className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8A8799]" aria-hidden />
              <Input name="ubicacion" defaultValue={arranque.ubicacion ?? ""} maxLength={200} placeholder="Camino o referencia" className="h-11 rounded-lg border-[#E4E1F0] pl-9 shadow-none" />
            </div>
          </label>
          <label className="flex flex-col gap-2 text-sm font-medium">
            Notas
            <Textarea name="notas" defaultValue={arranque.notas ?? ""} maxLength={500} placeholder="Ej.: llave de paso detrás del galpón" className="min-h-[88px] rounded-lg border-[#E4E1F0] text-sm shadow-none" />
          </label>
          {estado && !estado.ok && (
            <p className="text-[13px] text-destructive" role="alert">
              {estado.error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onCerrar} className="h-10 rounded-lg px-4 font-semibold">
              Cancelar
            </Button>
            <Button type="submit" disabled={!nombre.trim() || pendiente} className="h-10 rounded-lg px-4 font-semibold">
              {pendiente && <Loader2 className="animate-spin" />}
              Guardar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
