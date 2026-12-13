"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { aprobarTransferencia, rechazarTransferencia } from "@/app/panel/pagos/transferencias-actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { TransferenciaPorRevisar } from "@/lib/transferencias-datos";

const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

function Fila({ t, puedeRevisar }: { t: TransferenciaPorRevisar; puedeRevisar: boolean }) {
  const router = useRouter();
  const [monto, setMonto] = useState(String(Math.min(t.montoLeido ?? t.falta, t.falta)));
  const [fecha, setFecha] = useState(t.fecha);
  const [trabajando, iniciar] = useTransition();

  function revisar(accion: () => Promise<{ ok: true } | { ok: false; error: string }>, listo: string) {
    iniciar(async () => {
      const r = await accion();
      if (r.ok) toast.success(listo);
      else toast.error(r.error);
      router.refresh();
    });
  }

  return (
    <li className="flex flex-col gap-2 border-t py-4 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
      <div className="min-w-0">
        <p className="text-[15px] font-medium">
          {t.socio}
          {t.numeroCliente && <span className="ml-2 text-sm text-muted-foreground">N.º {t.numeroCliente}</span>}
        </p>
        <p className="text-sm text-muted-foreground">
          {t.periodo} · debe {clp.format(t.falta)}
          {t.montoLeido !== null && (
            <span className={t.montoLeido === t.falta ? "text-emerald-700" : "text-amber-700"}>
              {" "}
              · comprobante {clp.format(t.montoLeido)} {t.montoLeido === t.falta ? "coincide" : "no coincide"}
            </span>
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" render={<a href={`/api/panel/transferencias/${t.id}`} target="_blank" rel="noreferrer" />} nativeButton={false}>
          Ver comprobante
        </Button>
        {puedeRevisar && (
          <>
            <Input aria-label="Monto recibido" inputMode="numeric" className="w-24" value={monto} onChange={(e) => setMonto(e.target.value.replace(/\D/g, ""))} />
            <Input aria-label="Fecha del pago" type="date" className="w-40" value={fecha} onChange={(e) => setFecha(e.target.value)} />
            <Button size="sm" disabled={trabajando} onClick={() => revisar(() => aprobarTransferencia(t.id, { monto: Number(monto), fecha }), "Pago registrado")}>
              {trabajando && <Loader2 className="animate-spin" />}
              Aprobar
            </Button>
            <Button variant="ghost" size="sm" disabled={trabajando} onClick={() => revisar(() => rechazarTransferencia(t.id, ""), "Comprobante rechazado")}>
              Rechazar
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

export function TransferenciasPorRevisar({ filas, puedeRevisar }: { filas: TransferenciaPorRevisar[]; puedeRevisar: boolean }) {
  if (filas.length === 0) return null;
  return (
    <Card className="mb-4 gap-0 p-4">
      <h2 className="pb-2 text-[17px] font-semibold">Transferencias por revisar ({filas.length})</h2>
      <ul>
        {filas.map((t) => (
          <Fila key={t.id} t={t} puedeRevisar={puedeRevisar} />
        ))}
      </ul>
    </Card>
  );
}
