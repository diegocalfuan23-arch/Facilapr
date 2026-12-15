"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Minus, Plus, Trash2 } from "lucide-react";
import { agregarCargo, cargosDeBoleta, quitarCargo } from "@/app/panel/boletas/cargos-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatearPeriodo } from "@/lib/boletas";
import { cn } from "@/lib/utils";

const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const SUGERIDOS = ["Multa", "Cuota de incorporación", "Reposición"];
const DESCUENTOS = ["Subsidio", "Convenio", "Ajuste"];

/** Multas, cuota de incorporación, otros cargos y descuentos de una boleta. Cada cambio recalcula lo que paga el socio. */
export function CargosDialog({
  boleta,
  onCerrar,
  onCambio,
}: {
  boleta: { id: string; socioNombre: string; periodo: string; montoTotal: number };
  onCerrar: () => void;
  onCambio: () => void;
}) {
  const cliente = useQueryClient();
  const clave = ["cargos", boleta.id];
  const { data: cargos = [], isLoading } = useQuery({ queryKey: clave, queryFn: () => cargosDeBoleta(boleta.id) });
  const [concepto, setConcepto] = useState("");
  const [monto, setMonto] = useState("");
  const [descuento, setDescuento] = useState(false);
  const [trabajando, iniciar] = useTransition();
  // El total que se muestra es el de la boleta + lo que ya se cambió aquí; la tabla se refresca con onCambio.
  const [total, setTotal] = useState(boleta.montoTotal);

  function refrescar(delta: number) {
    setTotal((t) => t + delta);
    void cliente.invalidateQueries({ queryKey: clave });
    onCambio();
  }

  function agregar() {
    const n = Number(monto.replace(/[^\d]/g, ""));
    if (!Number.isInteger(n) || n <= 0) {
      toast.error("Escribe un monto en pesos.");
      return;
    }
    const firmado = descuento ? -n : n;
    iniciar(async () => {
      const r = await agregarCargo(boleta.id, concepto, firmado);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setConcepto("");
      setMonto("");
      refrescar(firmado);
    });
  }

  function quitar(id: string, montoCargo: number) {
    iniciar(async () => {
      const r = await quitarCargo(id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      refrescar(-montoCargo);
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-h-[92dvh] gap-4 overflow-y-auto rounded-2xl sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle className="text-[18px] font-bold text-[#1d0f86]">Cargos y descuentos</DialogTitle>
          <DialogDescription>
            {boleta.socioNombre} · {formatearPeriodo(boleta.periodo)}
          </DialogDescription>
        </DialogHeader>

        <ul className="overflow-hidden rounded-xl border text-[13.5px]">
          {isLoading ? (
            <li className="flex justify-center border-b py-3">
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            </li>
          ) : cargos.length === 0 ? (
            <li className="border-b px-4 py-3 text-muted-foreground">Sin cargos ni descuentos.</li>
          ) : (
            cargos.map((c) => (
              <li key={c.id} className="flex items-center gap-2 border-b py-1.5 pr-1.5 pl-4">
                <span className={cn("grid size-5 flex-none place-items-center rounded-full", c.monto < 0 ? "bg-[#e3f9ee] text-[#0b7a46]" : "bg-[#fff1d6] text-[#8a5a00]")}>
                  {c.monto < 0 ? <Minus className="size-3" /> : <Plus className="size-3" />}
                </span>
                <span className="min-w-0 flex-1 truncate">{c.concepto}</span>
                <b className={cn("tabular-nums", c.monto < 0 && "text-[#0b7a46]")}>{c.monto < 0 ? `−${clp.format(-c.monto)}` : `+${clp.format(c.monto)}`}</b>
                <button type="button" disabled={trabajando} onClick={() => quitar(c.id, c.monto)} aria-label={`Quitar ${c.concepto}`} className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-[#b3122e] disabled:opacity-40">
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))
          )}
          <li className="flex justify-between bg-[#fbfaff] px-4 py-2.5">
            <span className="font-semibold">Total de la boleta</span>
            <b className="text-[16px] tabular-nums">{clp.format(total)}</b>
          </li>
        </ul>

        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            agregar();
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cargo-concepto" className="text-[13px] font-semibold">
              Concepto
            </Label>
            <Input id="cargo-concepto" value={concepto} onChange={(e) => setConcepto(e.target.value)} maxLength={60} required className="h-10 rounded-lg" />
            <div className="flex flex-wrap gap-1.5">
              {(descuento ? DESCUENTOS : SUGERIDOS).map((r) => (
                <button key={r} type="button" onClick={() => setConcepto(r)} className={cn("h-7 rounded-full border px-3 text-[12.5px]", concepto === r ? "border-primary bg-[#f6f3ff] text-primary" : "text-muted-foreground hover:bg-muted/50")}>
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="cargo-monto" className="text-[13px] font-semibold">
              Monto
            </Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="absolute inset-y-0 left-3 flex items-center text-[14px] text-muted-foreground">$</span>
                <Input id="cargo-monto" inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value)} required className="h-10 rounded-lg pl-7" />
              </div>
              <div role="radiogroup" aria-label="Tipo" className="flex h-10 gap-1 rounded-xl bg-muted/60 p-0.5 text-[13px] font-semibold">
                {[
                  { valor: false, etiqueta: "Cargo" },
                  { valor: true, etiqueta: "Descuento" },
                ].map((o) => (
                  <button
                    key={o.etiqueta}
                    type="button"
                    role="radio"
                    aria-checked={descuento === o.valor}
                    onClick={() => {
                      setDescuento(o.valor);
                      setConcepto("");
                    }}
                    className={cn("rounded-lg px-3", descuento === o.valor ? "bg-white text-[#1d0f86] shadow-sm" : "text-muted-foreground")}
                  >
                    {o.etiqueta}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <Button type="submit" disabled={trabajando} className="h-10 rounded-xl">
            {trabajando ? <Loader2 className="animate-spin" /> : <Plus />}
            Agregar {descuento ? "descuento" : "cargo"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
