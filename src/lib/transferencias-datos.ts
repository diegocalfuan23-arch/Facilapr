import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisosTransferencia, boletas, socios } from "@/lib/db/schema";
import { formatearPeriodo, saldo } from "@/lib/boletas";

export type TransferenciaPorRevisar = {
  id: string;
  socio: string;
  numeroCliente: string | null;
  periodo: string;
  falta: number;
  montoLeido: number | null;
  /** AAAA-MM-DD: la leída del comprobante o, si no, la del día en que se subió. */
  fecha: string;
};

const isoDia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" });

export async function transferenciasPorRevisar(aprId: string): Promise<TransferenciaPorRevisar[]> {
  const filas = await db
    .select({
      id: avisosTransferencia.id,
      montoLeido: avisosTransferencia.montoLeido,
      fechaLeida: avisosTransferencia.fechaLeida,
      subido: avisosTransferencia.createdAt,
      socio: socios.nombre,
      numeroCliente: socios.numeroCliente,
      periodo: boletas.periodo,
      montoTotal: boletas.montoTotal,
      montoPagado: boletas.montoPagado,
    })
    .from(avisosTransferencia)
    .innerJoin(boletas, eq(avisosTransferencia.boletaId, boletas.id))
    .innerJoin(socios, eq(avisosTransferencia.socioId, socios.id))
    .where(and(eq(avisosTransferencia.aprId, aprId), eq(avisosTransferencia.estado, "PENDIENTE")))
    .orderBy(asc(avisosTransferencia.createdAt))
    .limit(50);

  return filas.map((f) => ({
    id: f.id,
    socio: f.socio,
    numeroCliente: f.numeroCliente,
    periodo: formatearPeriodo(f.periodo),
    falta: saldo(f.montoTotal, f.montoPagado),
    montoLeido: f.montoLeido,
    fecha: f.fechaLeida ?? isoDia.format(f.subido),
  }));
}
