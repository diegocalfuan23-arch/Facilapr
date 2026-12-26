import Link from "next/link";
import { Download } from "lucide-react";
import { BotonPagarPortal } from "@/components/socio/boton-pagar-portal";
import { BORDE, clp, diaMes, Pastilla, SUAVE, TENUE, type Tono } from "@/components/socio/piezas";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatearPeriodo, saldo } from "@/lib/boletas";
import { cn } from "@/lib/utils";

type BoletaPortal = {
  id: string;
  periodo: string;
  montoTotal: number;
  montoPagado: number;
  estado: "PENDIENTE" | "PAGADA" | "VENCIDA" | "ANULADA";
  fechaVencimiento: Date;
  consumoM3: number | null;
  socio: { nombre: string };
};

export type FilaBoleta = {
  id: string;
  mes: string;
  anio: string;
  detalle: string;
  m3: number | null;
  /** «16 nov»; null si aún no se paga. */
  pagada: string | null;
  monto: number;
  pagado: number;
  /** Lo que falta pagar; 0 si está pagada o anulada. */
  debe: number;
  estado: BoletaPortal["estado"];
};

/** Lo que falta por pagar de una boleta (una anulada no se debe). */
export const debeDe = (b: BoletaPortal) => (b.estado === "PENDIENTE" || b.estado === "VENCIDA" ? Math.max(0, saldo(b.montoTotal, b.montoPagado)) : 0);

export function filasDeBoletas(lista: BoletaPortal[], pagos: { boletaId: string; fecha: Date }[], variasCuentas: boolean): FilaBoleta[] {
  return lista.map((b) => {
    const debe = debeDe(b);
    const pago = b.estado === "PAGADA" ? pagos.find((p) => p.boletaId === b.id) : undefined;
    const vence = `${b.estado === "VENCIDA" ? "Venció" : "Vence"} el ${diaMes(b.fechaVencimiento)}`;
    const detalle = debe > 0 ? (b.montoPagado > 0 ? `Abonaste ${clp(b.montoPagado)}, quedan ${clp(debe)}` : vence) : b.estado === "ANULADA" ? "Anulada" : pago ? `Pagada el ${diaMes(pago.fecha)}` : "Pagada";
    return {
      id: b.id,
      mes: formatearPeriodo(b.periodo),
      anio: b.periodo.slice(0, 4),
      detalle: variasCuentas ? `${b.socio.nombre} · ${detalle}` : detalle,
      m3: b.consumoM3,
      pagada: pago ? diaMes(pago.fecha) : null,
      monto: b.montoTotal,
      pagado: b.montoPagado,
      debe,
      estado: b.estado,
    };
  });
}

const ESTADO: Record<FilaBoleta["estado"], { texto: string; tono: Tono }> = {
  PENDIENTE: { texto: "Pendiente", tono: "warning" },
  PAGADA: { texto: "Pagada", tono: "success" },
  VENCIDA: { texto: "Vencida", tono: "danger" },
  ANULADA: { texto: "Anulada", tono: "muted" },
};

export const CABEZA = "h-10 text-[12px] font-semibold text-[#6e6b86]";
/** En el celular la primera columna toma lo que sobra y corta el texto, así la tabla nunca se desborda. */
export const PRIMERA = "py-3.5 pl-5 max-sm:w-full max-sm:max-w-0";

/** Las boletas del socio. `pagarEn` es la dirección del comité si cobra en línea: las que se deben traen su botón. */
export function TablaBoletas({ lista, base, pagarEn }: { lista: FilaBoleta[]; base: string; pagarEn: string | null }) {
  const conPago = pagarEn !== null && lista.some((b) => b.debe > 0);
  return (
    <Table className="sm:table-fixed">
      <TableHeader className="max-sm:hidden">
        <TableRow className={cn("bg-[#fafafc] hover:bg-[#fafafc]", BORDE)}>
          <TableHead className={cn(CABEZA, "w-[32%] pl-5")}>Período</TableHead>
          <TableHead className={cn(CABEZA, "max-md:hidden")}>Consumo</TableHead>
          <TableHead className={cn(CABEZA, "max-md:hidden")}>Pagada</TableHead>
          <TableHead className={cn(CABEZA, "text-right")}>Monto</TableHead>
          <TableHead className={cn(CABEZA, "w-[120px]")}>Estado</TableHead>
          <TableHead className={cn(CABEZA, "pr-5", conPago ? "w-[136px]" : "w-[60px]")}>
            <span className="sr-only">Acciones</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {lista.map((b) => (
          <TableRow key={b.id} className="border-[#f0eff5] hover:bg-[#fbfbfd]">
            <TableCell className={PRIMERA}>
              <span className="block truncate text-[14px] font-semibold">{b.mes}</span>
              <span className={cn("block truncate text-[12px]", SUAVE)}>
                {b.m3 !== null && <span className="md:hidden">{b.m3} m³ · </span>}
                {b.detalle}
              </span>
            </TableCell>
            <TableCell className="text-[13.5px] tabular-nums max-md:hidden">{b.m3 === null ? "—" : `${b.m3} m³`}</TableCell>
            <TableCell className={cn("text-[13.5px] max-md:hidden", TENUE)}>{b.pagada ?? "—"}</TableCell>
            <TableCell className="text-right text-[14px] font-semibold tabular-nums">
              {clp(b.monto)}
              {b.estado !== "PAGADA" && <span className={cn("block text-[12px] sm:hidden", b.estado === "VENCIDA" ? "text-[#b3122e]" : b.estado === "ANULADA" ? SUAVE : "text-[#8a5a00]")}>{ESTADO[b.estado].texto}</span>}
            </TableCell>
            <TableCell className="max-sm:hidden">
              <Pastilla tono={ESTADO[b.estado].tono}>{ESTADO[b.estado].texto}</Pastilla>
            </TableCell>
            <TableCell className="pr-3 sm:pr-5">
              <span className="flex items-center justify-end gap-1">
                {pagarEn !== null && b.debe > 0 && <BotonPagarPortal slug={pagarEn} boletaId={b.id} />}
                {b.estado !== "ANULADA" && (
                  <Link href={`${base}/recibo/${b.id}`} aria-label={`Ver la boleta de ${b.mes}`} title="Ver boleta" className="grid size-8 flex-none place-items-center rounded-lg text-[#6e6b86] outline-none hover:bg-[#f4f3f8] focus-visible:ring-2 focus-visible:ring-primary/40">
                    <Download className="size-4" />
                  </Link>
                )}
              </span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
