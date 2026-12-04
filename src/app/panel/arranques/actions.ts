"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, lecturas, socios } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { mensajeError, textoErrorPg } from "@/lib/db-errores";
import { puede, type Plan } from "@/lib/planes";

export type ResultadoArranques = { ok: true } | { ok: false; error: string };
export type ResultadoQuitar = { ok: true; dadoDeBaja: boolean } | { ok: false; error: string };

const SIN_PLAN = "Arranques está disponible desde el plan Estándar.";

function refrescar() {
  revalidatePath("/panel/arranques");
  revalidatePath("/panel/socios");
}

async function arranqueDelComite(aprId: string, id: string) {
  const [fila] = await db.select().from(socios).where(and(eq(socios.id, id), eq(socios.aprId, aprId)));
  return fila ?? null;
}

/**
 * Le agrega un arranque a una persona: una fila nueva de Socios con sus mismos datos (nombre, RUT, teléfono, tipo).
 * Sin número, toma el siguiente libre de su tipo.
 */
export async function agregarArranque(_prev: ResultadoArranques | null, formData: FormData): Promise<ResultadoArranques> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  const base = await arranqueDelComite(apr.id, String(formData.get("socioId") ?? ""));
  if (!base) return { ok: false, error: "No encontramos a ese socio." };
  const numeroEscrito = String(formData.get("numero") ?? "").trim().slice(0, 20);
  const direccion = String(formData.get("direccion") ?? "").trim().slice(0, 200) || null;

  let numero = numeroEscrito;
  try {
    if (!numero) {
      const [{ mayor }] = await db
        .select({ mayor: sql<number | null>`max(${socios.numeroCliente}::bigint)` })
        .from(socios)
        .where(and(eq(socios.aprId, apr.id), eq(socios.tipo, base.tipo), sql`${socios.numeroCliente} ~ '^[0-9]{1,15}$'`));
      numero = String(Number(mayor ?? 0) + 1);
    }
    await db.insert(socios).values({
      aprId: apr.id,
      nombre: base.nombre,
      rut: base.rut,
      tipo: base.tipo,
      uso: base.uso,
      telefono: base.telefono,
      direccion,
      numeroCliente: numero,
      whatsappConsentimiento: base.whatsappConsentimiento,
      whatsappConsentimientoAt: base.whatsappConsentimientoAt,
      pideFactura: base.pideFactura,
    });
  } catch (e) {
    if (textoErrorPg(e).includes("Socio_apr_tipo_numero_key")) {
      const [duenio] = await db
        .select({ nombre: socios.nombre, activo: socios.activo })
        .from(socios)
        .where(and(eq(socios.aprId, apr.id), eq(socios.tipo, base.tipo), eq(socios.numeroCliente, numero)));
      const de = duenio ? ` por ${duenio.nombre}${duenio.activo ? "" : " (de baja)"}` : "";
      return { ok: false, error: `El N.º ${numero} ya está ocupado${de}. Usa otro o déjalo vacío.` };
    }
    console.error("Arranques: no se pudo agregar:", e);
    return { ok: false, error: mensajeError(e, "No pudimos agregar el arranque. Inténtalo de nuevo en un momento.") };
  }

  refrescar();
  return { ok: true };
}

/** Corrige el N.º y la dirección de un arranque. */
export async function editarArranque(_prev: ResultadoArranques | null, formData: FormData): Promise<ResultadoArranques> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  const fila = await arranqueDelComite(apr.id, String(formData.get("id") ?? ""));
  if (!fila) return { ok: false, error: "No encontramos ese arranque." };
  const numero = String(formData.get("numero") ?? "").trim().slice(0, 20) || null;
  const direccion = String(formData.get("direccion") ?? "").trim().slice(0, 200) || null;

  try {
    await db.update(socios).set({ numeroCliente: numero, direccion, updatedAt: new Date() }).where(and(eq(socios.id, fila.id), eq(socios.aprId, apr.id)));
  } catch (e) {
    if (numero && textoErrorPg(e).includes("Socio_apr_tipo_numero_key")) {
      const [duenio] = await db
        .select({ nombre: socios.nombre, activo: socios.activo })
        .from(socios)
        .where(and(eq(socios.aprId, apr.id), eq(socios.tipo, fila.tipo), eq(socios.numeroCliente, numero)));
      const de = duenio ? ` por ${duenio.nombre}${duenio.activo ? "" : " (de baja)"}` : "";
      return { ok: false, error: `El N.º ${numero} ya está ocupado${de}.` };
    }
    console.error("Arranques: no se pudo editar:", e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar el arranque. Inténtalo de nuevo en un momento.") };
  }

  refrescar();
  return { ok: true };
}

/**
 * Le quita un arranque a su socio. Si ya tiene lecturas o boletas se da de baja (queda inactivo y se conserva su
 * historial); si no tiene nada, se borra.
 */
export async function quitarArranque(id: string): Promise<ResultadoQuitar> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  const fila = await arranqueDelComite(apr.id, id);
  if (!fila) return { ok: false, error: "No encontramos ese arranque." };

  try {
    const [[b], [l]] = await Promise.all([
      db.select({ n: count() }).from(boletas).where(eq(boletas.socioId, id)),
      db.select({ n: count() }).from(lecturas).where(eq(lecturas.socioId, id)),
    ]);
    if (b.n > 0 || l.n > 0 || fila.userId) {
      await db.update(socios).set({ activo: false, updatedAt: new Date() }).where(and(eq(socios.id, id), eq(socios.aprId, apr.id)));
      refrescar();
      return { ok: true, dadoDeBaja: true };
    }
    await db.delete(socios).where(and(eq(socios.id, id), eq(socios.aprId, apr.id)));
  } catch (e) {
    console.error("Arranques: no se pudo quitar:", e);
    return { ok: false, error: mensajeError(e, "No pudimos quitar el arranque. Inténtalo de nuevo en un momento.") };
  }

  refrescar();
  return { ok: true, dadoDeBaja: false };
}

/** Vuelve a activar un arranque dado de baja. */
export async function reactivarArranque(id: string): Promise<ResultadoArranques> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  const editados = await db.update(socios).set({ activo: true, updatedAt: new Date() }).where(and(eq(socios.id, id), eq(socios.aprId, apr.id))).returning({ id: socios.id });
  if (editados.length === 0) return { ok: false, error: "No encontramos ese arranque." };

  refrescar();
  return { ok: true };
}

/** Marca dónde está un arranque en el mapa (tocando el mapa o con el GPS). */
export async function ubicarArranque(id: string, punto: { lat: number; lng: number }): Promise<ResultadoArranques> {
  const { user, apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };
  if (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lng) || Math.abs(punto.lat) > 90 || Math.abs(punto.lng) > 180) {
    return { ok: false, error: "La ubicación no es válida." };
  }

  try {
    const editados = await db
      .update(socios)
      .set({ lat: punto.lat, lng: punto.lng, ubicacionPrecision: null, ubicacionPorId: user.id, ubicacionAt: new Date() })
      .where(and(eq(socios.id, id), eq(socios.aprId, apr.id)))
      .returning({ id: socios.id });
    if (editados.length === 0) return { ok: false, error: "No encontramos ese arranque." };
  } catch (e) {
    console.error("Arranques: no se pudo guardar la ubicación:", e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar la ubicación. Inténtalo de nuevo en un momento.") };
  }

  refrescar();
  revalidatePath("/panel/rutas");
  return { ok: true };
}
