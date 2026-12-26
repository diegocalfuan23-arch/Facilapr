"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisarAhora } from "@/lib/avisar-ahora";
import { evidenciasOrden, ordenes, socios } from "@/lib/db/schema";
import { cuentasDelSocio, requireSocio } from "@/lib/socio-session";
import { basePortal } from "@/lib/portal-socio";
import { MAX_FOTO_BASE64, TIPOS_SOCIO, type TipoOrden } from "@/lib/ordenes";

export type ResultadoSolicitud = { ok: true } | { ok: false; error: string };

const ABIERTAS = ["SOLICITADA", "EN_TRAMITE", "POR_CONFIRMAR"];

/**
 * Lo que el socio pide desde su portal: un reclamo, que le repongan o le
 * reparen el servicio, o darlo de baja. Siempre queda como solicitud hasta que
 * la directiva la revisa. Solo puede pedir sobre sus propios arranques.
 */
export async function crearSolicitudSocio(
  slug: string,
  socioId: string,
  tipo: TipoOrden,
  detalle: string,
  /** Una foto de lo que pasa (o del comprobante), ya comprimida en el teléfono. */
  foto?: { mime: string; base64: string } | null
): Promise<ResultadoSolicitud> {
  const { user, socio } = await requireSocio(slug);

  if (!TIPOS_SOCIO.includes(tipo)) return { ok: false, error: "Elige qué quieres pedir." };

  if (foto) {
    if (!/^image\/(jpeg|png|webp)$/.test(foto.mime) || !/^[A-Za-z0-9+/=]+$/.test(foto.base64)) return { ok: false, error: "La foto no es válida." };
    if (foto.base64.length > MAX_FOTO_BASE64) return { ok: false, error: "La foto es muy pesada. Prueba con otra." };
  }

  const cuentas = await cuentasDelSocio(socio);
  if (!cuentas.some((c) => c.id === socioId)) {
    return { ok: false, error: "Ese arranque no es tuyo." };
  }

  const texto = detalle.trim().slice(0, 500);
  if ((tipo === "RECLAMO" || tipo === "REPARACION") && texto.length < 5) {
    return { ok: false, error: "Cuéntanos qué pasó, aunque sea en una frase corta." };
  }

  // La reanudación es para quien dio de baja su servicio: solo si el arranque está inactivo.
  if (tipo === "REANUDACION" || tipo === "BAJA") {
    const arranque = await db.query.socios.findFirst({
      where: eq(socios.id, socioId),
      columns: { activo: true },
    });
    if (tipo === "REANUDACION" && arranque?.activo) {
      return { ok: false, error: "Ese arranque ya está activo." };
    }
    if (tipo === "BAJA" && arranque && !arranque.activo) {
      return { ok: false, error: "Ese arranque ya está dado de baja." };
    }
  }

  const abierta = await db.query.ordenes.findFirst({
    where: and(eq(ordenes.socioId, socioId), eq(ordenes.tipo, tipo), inArray(ordenes.estado, ABIERTAS)),
    columns: { id: true },
  });
  if (abierta && tipo !== "RECLAMO") {
    return { ok: false, error: "Ya tienes una orden de ese tipo en curso." };
  }

  const [creada] = await db.insert(ordenes).values({
    aprId: socio.aprId,
    socioId,
    tipo,
    estado: "SOLICITADA",
    origen: "SOCIO",
    detalle: texto || null,
    solicitadaPorId: user.id,
  }).returning({ id: ordenes.id });
  // La orden ya quedó: si la foto falla, no se pierde el pedido.
  if (foto) await db.insert(evidenciasOrden).values({ ordenId: creada.id, mime: foto.mime, datos: foto.base64 }).catch((e) => console.error("Orden del socio: no se pudo guardar la foto:", e instanceof Error ? e.message.split("\n")[0] : "error"));
  avisarAhora({ aprId: socio.aprId });

  revalidatePath(`${await basePortal(slug)}/solicitudes`);
  revalidatePath("/panel/cortes");
  return { ok: true };
}
