import type { Metadata } from "next";
import { Check, Download } from "lucide-react";
import { BORDE, clp, diaMes, Encabezado, SinDatos, SUAVE, TARJETA, TENUE } from "@/components/socio/piezas";
import { CABEZA, PRIMERA } from "@/components/socio/tabla-boletas";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatearPeriodo } from "@/lib/boletas";
import { textoMedioPago } from "@/lib/pagos";
import { boletasDelPortal, pagosDelPortal } from "@/lib/portal-socio-datos";
import { requireSocio } from "@/lib/socio-session";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

export const metadata: Metadata = { title: "Mis pagos" };

const ANIO = new Intl.DateTimeFormat("es-CL", { year: "numeric", timeZone: "America/Santiago" });

export default async function PagosSocioPage({ params }: Props) {
  const { slug } = await params;
  const { socio } = await requireSocio(slug);
  const { cuentas, lista } = await boletasDelPortal(socio);
  const pagos = await pagosDelPortal(lista);

  return (
    <>
      <Encabezado titulo="Pagos" />
      <div className={TARJETA}>
        {pagos.length === 0 ? (
          <SinDatos>Todavía no tienes pagos.</SinDatos>
        ) : (
          <Table className="sm:table-fixed">
            <TableHeader className="max-sm:hidden">
              <TableRow className={cn("bg-[#fafafc] hover:bg-[#fafafc]", BORDE)}>
                <TableHead className={cn(CABEZA, "w-[38%] pl-5")}>Detalle</TableHead>
                <TableHead className={CABEZA}>Fecha</TableHead>
                <TableHead className={cn(CABEZA, "max-md:hidden")}>Medio</TableHead>
                <TableHead className={cn(CABEZA, "text-right")}>Monto</TableHead>
                <TableHead className={cn(CABEZA, "w-[60px] pr-5")}>
                  <span className="sr-only">Comprobante</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagos.map((p) => {
                const fecha = `${diaMes(p.fecha)} ${ANIO.format(p.fecha)}`;
                const medio = textoMedioPago(p.medio);
                const extra = [cuentas.length > 1 ? p.socioNombre : null, p.pagadoPor ? `Pagó ${p.pagadoPor}` : null, p.referencia].filter(Boolean).join(" · ");
                return (
                  <TableRow key={p.id} className="border-[#f0eff5] hover:bg-[#fbfbfd]">
                    <TableCell className={PRIMERA}>
                      <span className="flex items-center gap-2.5">
                        <span aria-hidden className="grid size-6 flex-none place-items-center rounded-full bg-[#e3f9ee] text-[#0b7a46]">
                          <Check className="size-3.5" strokeWidth={2.6} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-semibold">Boleta {formatearPeriodo(p.periodo).toLowerCase()}</span>
                          <span className={cn("block truncate text-[12px] sm:hidden", SUAVE)}>
                            {fecha} · {medio}
                          </span>
                          {extra && <span className={cn("block truncate text-[12px]", SUAVE)}>{extra}</span>}
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className={cn("text-[13.5px] max-sm:hidden", TENUE)}>{fecha}</TableCell>
                    <TableCell className={cn("text-[13.5px] max-md:hidden", TENUE)}>{medio}</TableCell>
                    <TableCell className="text-right text-[14px] font-semibold tabular-nums">{clp(p.monto)}</TableCell>
                    <TableCell className="w-[52px] pr-3 text-right sm:pr-5">
                      <a href={p.comprobanteUrl} target="_blank" rel="noopener" aria-label={`Ver el comprobante del ${fecha}`} title="Ver comprobante" className="inline-grid size-8 place-items-center rounded-lg text-[#6e6b86] outline-none hover:bg-[#f4f3f8] focus-visible:ring-2 focus-visible:ring-primary/40">
                        <Download className="size-4" />
                      </a>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  );
}
