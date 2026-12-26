"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, count, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisarAhora } from "@/lib/avisar-ahora";
import { avisosTransferencia } from "@/lib/db/schema";
import { almacenamientoListo, guardarArchivo } from "@/lib/adjuntos";
import { archivoDe, leerComprobante } from "@/lib/comprobantes";
import { datosTransferencia, leerComprobanteConIa } from "@/lib/transferencia";
import type { Plan } from "@/lib/planes";

/** Sin sesión: lo que autoriza es el código firmado de la boleta. */
export async function enviarComprobante(codigo: string, formData: FormData): Promise<{ ok: true } | { ok: false; error: string }> {
  const d = await datosTransferencia(codigo);
  if (!d) return { ok: false, error: "Este enlace ya no sirve." };
  if (d.falta <= 0) return { ok: false, error: "Esta boleta ya está pagada." };

  const archivo = archivoDe(formData.get("archivo"));
  if (!archivo) return { ok: false, error: "Elige la foto o el PDF del comprobante." };
  const leido = await leerComprobante(archivo);
  if (!leido.ok) return { ok: false, error: leido.error };

  // El enlace es público: se limita cuánto se puede dejar esperando en una misma boleta.
  const [{ n }] = await db
    .select({ n: count() })
    .from(avisosTransferencia)
    .where(and(eq(avisosTransferencia.boletaId, d.boletaId), eq(avisosTransferencia.estado, "PENDIENTE")));
  if (n >= 3) return { ok: false, error: "Ya recibimos tus comprobantes. El comité los va a revisar." };

  const guardado = almacenamientoListo()
    ? await guardarArchivo(leido.nombre, leido.tipo, Buffer.from(leido.contenido, "base64"))
    : null;
  if (!guardado) return { ok: false, error: "No pudimos guardar el archivo. Inténtalo de nuevo." };

  const [aviso] = await db
    .insert(avisosTransferencia)
    .values({
      aprId: d.aprId,
      boletaId: d.boletaId,
      socioId: d.socioId,
      archivoClave: guardado.clave,
      archivoNombre: guardado.nombre,
      archivoTipo: guardado.tipo,
    })
    .returning({ id: avisosTransferencia.id });

  avisarAhora({ aprId: d.aprId });

  const tipo = leido.tipo;
  if (tipo !== "application/pdf") {
    after(() => leerComprobanteConIa(aviso.id, d.aprId, d.plan as Plan, { tipo, base64: leido.contenido }));
  }

  revalidatePath(`/pagar/${codigo}/transferencia`);
  revalidatePath("/panel/pagos");
  return { ok: true };
}
