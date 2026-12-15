import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFinanzas } from "@/lib/apr-session";
import { reciboDeComite } from "@/lib/recibo";
import { HojaAguaVista } from "@/components/recibos/hoja-agua-vista";
import { hojaDelCobro } from "@/lib/hoja-vista";
import { ImprimirBoton } from "@/components/recibos/imprimir-boton";
import { Button } from "@/components/ui/button";
import { codigoRecibo } from "@/lib/recibo-enlace";

type Props = { params: Promise<{ id: string }> };

// Es un comprobante con datos personales: no debe indexarse.
export const metadata: Metadata = {
  title: "Recibo",
  robots: { index: false, follow: false },
};

export default async function ReciboPage({ params }: Props) {
  const { id } = await params;
  const { apr } = await requireFinanzas({ lectura: true, secretario: true });

  const recibo = await reciboDeComite(apr.id, id);
  if (!recibo) notFound();

  // El PDF es la hoja completa; una anulada no tiene enlace y solo se ve.
  const pdf = recibo.estado === "ANULADA" ? null : `/r/${codigoRecibo(recibo.id)}`;
  const hoja = await hojaDelCobro(apr.id, recibo);

  return (
    <div className="mx-auto w-full max-w-[680px] px-4 py-8 print:max-w-none print:p-0">
      <div className="mb-5 flex items-center justify-between gap-3 print:hidden">
        <Link href="/panel/boletas" className="text-[0.9rem] text-muted-foreground hover:underline">
          ← Volver a boletas
        </Link>
        {pdf ? (
          <Button nativeButton={false} render={<a href={pdf} target="_blank" rel="noopener" />}>
            Abrir PDF
          </Button>
        ) : (
          <ImprimirBoton />
        )}
      </div>
      <HojaAguaVista hoja={hoja} />
    </div>
  );
}
