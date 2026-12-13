"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisosTransferencia, boletas, pagos } from "@/lib/db/schema";
import { requireFinanzas } from "@/lib/apr-session";
import { recalcularBoleta } from "@/lib/boleta-saldo";
import { saldo } from "@/lib/boletas";
import { enviarComprobanteAuto } from "@/lib/whatsapp-comprobante";

type Resultado = { ok: true } | { ok: false; error: string };

/** Aprobar un comprobante registra el pago por transferencia. El monto y la fecha los confirma quien revisa. */
export async function aprobarTransferencia(avisoId: string, datos: { monto: number; fecha: string }): Promise<Resultado> {
  const { user, apr } = await requireFinanzas({ secretario: true });

  const monto = Math.round(datos.monto);
  const fecha = new Date(`${datos.fecha}T12:00:00`);
  if (!Number.isFinite(monto) || monto <= 0) return { ok: false, error: "Escribe el monto que llegó." };
  if (Number.isNaN(fecha.getTime()) || fecha.getTime() > Date.now() + 24 * 3600 * 1000) {
    return { ok: false, error: "La fecha no es válida." };
  }

  let pagoId = "";
  let boletaId = "";
  try {
    await db.transaction(async (tx) => {
      // Se toma primero el aviso: dos personas aprobando a la vez no registran dos pagos.
      const [aviso] = await tx
        .update(avisosTransferencia)
        .set({ estado: "APROBADO", revisadoPorId: user.id, revisadoAt: new Date() })
        .where(and(eq(avisosTransferencia.id, avisoId), eq(avisosTransferencia.aprId, apr.id), eq(avisosTransferencia.estado, "PENDIENTE")))
        .returning();
      if (!aviso) throw new Error("Ese comprobante ya fue revisado.");

      const [boleta] = await tx.select().from(boletas).where(eq(boletas.id, aviso.boletaId)).for("update").limit(1);
      if (!boleta || boleta.estado === "ANULADA") throw new Error("La boleta ya no se puede pagar.");
      const falta = saldo(boleta.montoTotal, boleta.montoPagado);
      if (falta <= 0) throw new Error("Esta boleta ya está pagada: recházalo.");
      if (monto > falta) throw new Error(`El monto supera lo que falta por pagar (${falta.toLocaleString("es-CL")}).`);

      const [pago] = await tx
        .insert(pagos)
        .values({
          boletaId: boleta.id,
          socioId: boleta.socioId,
          concepto: "BOLETA",
          monto,
          fecha,
          medio: "TRANSFERENCIA",
          referencia: aviso.referenciaLeida,
          registradoPorId: user.id,
        })
        .returning({ id: pagos.id });
      await tx.update(avisosTransferencia).set({ pagoId: pago.id }).where(eq(avisosTransferencia.id, aviso.id));
      pagoId = pago.id;
      boletaId = boleta.id;
    });
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "No se pudo aprobar." };
  }

  await recalcularBoleta(boletaId);
  after(() => enviarComprobanteAuto(pagoId));
  revalidatePath("/panel");
  return { ok: true };
}

export async function rechazarTransferencia(avisoId: string, motivo: string): Promise<Resultado> {
  const { user, apr } = await requireFinanzas({ secretario: true });
  const [aviso] = await db
    .update(avisosTransferencia)
    .set({ estado: "RECHAZADO", motivo: motivo.trim().slice(0, 200) || null, revisadoPorId: user.id, revisadoAt: new Date() })
    .where(and(eq(avisosTransferencia.id, avisoId), eq(avisosTransferencia.aprId, apr.id), eq(avisosTransferencia.estado, "PENDIENTE")))
    .returning({ id: avisosTransferencia.id });
  if (!aviso) return { ok: false, error: "Ese comprobante ya fue revisado." };
  revalidatePath("/panel/pagos");
  return { ok: true };
}
