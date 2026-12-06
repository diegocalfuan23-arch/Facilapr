"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, X } from "lucide-react";
import { agregarCargo, cargosDeBoleta, quitarCargo } from "@/app/panel/boletas/cargos-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatearPeriodo } from "@/lib/boletas";
import { cn } from "@/lib/utils";

const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const SUGERIDOS = ["Multa", "Cuota de incorporación"];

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
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Cargos y descuentos</DialogTitle>
          <DialogDescription>
            {boleta.socioNombre} · {formatearPeriodo(boleta.periodo)}
          </DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col divide-y divide-border/60 rounded-lg border border-border/60">
          {isLoading ? (
            <li className="flex justify-center py-4">
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            </li>
          ) : cargos.length === 0 ? (
            <li className="px-3 py-3 text-[0.88rem] text-muted-foreground">Sin cargos ni descuentos.</li>
          ) : (
            cargos.map((c) => (
              <li key={c.id} className="flex items-center gap-2 px-3 py-2 text-[0.9rem]">
                <span className="min-w-0 flex-1 truncate">{c.concepto}</span>
                <span className={cn("font-medium tabular-nums", c.monto < 0 && "text-emerald-700")}>
                  {c.monto < 0 ? `− ${clp.format(-c.monto)}` : clp.format(c.monto)}
                </span>
                <Button variant="ghost" size="icon-sm" disabled={trabajando} onClick={() => quitar(c.id, c.monto)} aria-label={`Quitar ${c.concepto}`}>
                  <X />
                </Button>
              </li>
            ))
          )}
          <li className="flex items-center justify-between bg-muted/40 px-3 py-2 text-[0.9rem] font-semibold">
            <span>Total de la boleta</span>
            <span className="tabular-nums">{clp.format(total)}</span>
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
            <Label htmlFor="cargo-concepto">Concepto</Label>
            <Input id="cargo-concepto" value={concepto} onChange={(e) => setConcepto(e.target.value)} maxLength={60} required />
            <div className="flex flex-wrap gap-1.5">
              {SUGERIDOS.map((s) => (
                <button key={s} type="button" onClick={() => setConcepto(s)} className="rounded-full border border-border px-2.5 py-0.5 text-[0.78rem] text-muted-foreground hover:border-primary/40 hover:text-foreground">
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cargo-monto">Monto</Label>
              <Input id="cargo-monto" inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="$" required />
            </div>
            <div role="radiogroup" aria-label="Tipo" className="flex h-9 rounded-lg bg-muted p-0.5 text-[0.85rem] font-medium">
              {[
                { valor: false, etiqueta: "Cargo" },
                { valor: true, etiqueta: "Descuento" },
              ].map((o) => (
                <button
                  key={o.etiqueta}
                  type="button"
                  role="radio"
                  aria-checked={descuento === o.valor}
                  onClick={() => setDescuento(o.valor)}
                  className={cn("rounded-md px-3", descuento === o.valor ? "bg-background shadow-sm" : "text-muted-foreground")}
                >
                  {o.etiqueta}
                </button>
              ))}
            </div>
          </div>

          <Button type="submit" disabled={trabajando}>
            {trabajando ? <Loader2 className="animate-spin" /> : <Plus />}
            Agregar
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
