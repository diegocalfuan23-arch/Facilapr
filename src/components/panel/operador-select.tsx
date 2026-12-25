"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type Operador = { id: string; nombre: string };

const CUALQUIERA = "cualquiera";

/** Quién hace la orden: un operador, o cualquiera (null). */
export function OperadorSelect({ operadores, valor, onCambio }: { operadores: Operador[]; valor: string | null; onCambio: (id: string | null) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold">Operador</p>
      <Select value={valor ?? CUALQUIERA} onValueChange={(v) => onCambio(!v || v === CUALQUIERA ? null : v)}>
        <SelectTrigger aria-label="Operador" className="h-11! w-full rounded-xl border-[#E4E1F0] bg-white">
          <SelectValue>{(v: string | null) => operadores.find((o) => o.id === v)?.nombre ?? "Cualquiera"}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={CUALQUIERA}>Cualquiera</SelectItem>
          {operadores.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.nombre}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
