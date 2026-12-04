"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { agregarArranque, type ResultadoArranques } from "@/app/panel/arranques/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { PersonaConArranques } from "@/lib/arranques-comun";

const GRIS = "text-[#5B5970]";

/** Agregarle un arranque a una persona: su número (o el siguiente libre) y su dirección. */
export function AgregarArranqueDialog({ persona, siguiente, onCerrar }: { persona: PersonaConArranques; siguiente: number; onCerrar: () => void }) {
  const [estado, enviar, pendiente] = useActionState<ResultadoArranques | null, FormData>(agregarArranque, null);

  useEffect(() => {
    if (estado?.ok) {
      toast.success("Arranque agregado");
      onCerrar();
    }
  }, [estado, onCerrar]);

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-w-[420px] rounded-2xl p-0">
        <form action={enviar} className="flex flex-col gap-4 p-6">
          <input type="hidden" name="socioId" value={persona.arranques[0].id} />
          <div>
            <DialogTitle className="text-lg font-semibold">Agregar arranque</DialogTitle>
            <DialogDescription className={`mt-1 text-[13px] ${GRIS}`}>{persona.nombre}</DialogDescription>
          </div>
          <label className="flex flex-col gap-2 text-sm font-medium">
            <span>
              N.º de arranque <span className={`font-normal ${GRIS}`}>(siguiente libre: {siguiente})</span>
            </span>
            <Input name="numero" inputMode="numeric" maxLength={20} autoFocus placeholder={String(siguiente)} className="h-11 rounded-lg border-[#E4E1F0] shadow-none" />
          </label>
          <label className="flex flex-col gap-2 text-sm font-medium">
            <span>
              Dirección <span className={`font-normal ${GRIS}`}>(opcional)</span>
            </span>
            <Input name="direccion" maxLength={200} className="h-11 rounded-lg border-[#E4E1F0] shadow-none" />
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
            <Button type="submit" disabled={pendiente} className="h-10 rounded-lg px-4 font-semibold">
              {pendiente && <Loader2 className="animate-spin" />}
              Agregar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
