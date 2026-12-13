import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PagoTransferencia } from "@/components/pagar/pago-transferencia";
import { datosTransferencia } from "@/lib/transferencia";

export const metadata: Metadata = {
  title: "Pagar por transferencia",
  robots: { index: false, follow: false },
};

const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const dia = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" });

export default async function TransferenciaPage({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  const d = await datosTransferencia(decodeURIComponent(codigo));
  if (!d) notFound();

  const pagada = d.falta <= 0;
  const enRevision = !pagada && d.aviso?.estado === "PENDIENTE";

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 py-8">
      <div>
        <p className="text-[15px] font-semibold">{d.comite}</p>
        <p className="text-sm text-muted-foreground">
          Boleta de {d.periodoTexto} · {d.socio}
        </p>
      </div>

      {pagada ? (
        <Card className="items-center gap-2 p-8 text-center">
          <Check className="size-8 text-emerald-600" />
          <p className="text-lg font-semibold">Boleta pagada</p>
        </Card>
      ) : (
        <>
          <div>
            <p className="text-[40px] leading-none font-bold tracking-tight">{clp.format(d.falta)}</p>
            <p className="mt-2 text-sm text-muted-foreground">Vence el {dia.format(d.vence)}</p>
          </div>
          <PagoTransferencia
            codigo={decodeURIComponent(codigo)}
            cuenta={d.cuenta}
            enRevision={enRevision}
            rechazo={d.aviso?.estado === "RECHAZADO" ? d.aviso.motivo || "No se pudo aprobar." : null}
          />
        </>
      )}
    </main>
  );
}
