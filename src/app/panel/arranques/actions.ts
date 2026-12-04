"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { arranqueSocios, arranques, socios } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { mensajeError } from "@/lib/db-errores";
import { puede, type Plan } from "@/lib/planes";

export type ResultadoArranques = { ok: true } | { ok: false; error: string };

const SIN_PLAN = "Arranques está disponible desde el plan Estándar.";
const aTexto = (v: FormDataEntryValue | null) => String(v ?? "").trim() || null;

const arranqueSchema = z.object({
  nombre: z.string().trim().min(1, "Escribe cómo se llama el arranque.").max(120),
  ubicacion: z.string().trim().max(200).nullable(),
  notas: z.string().trim().max(500).nullable(),
});

/** Una latitud y una longitud reales; si falta alguna o no son números válidos, no hay punto. */
function leerPunto(lat: FormDataEntryValue | null, lng: FormDataEntryValue | null): { lat: number; lng: number } | null {
  if (lat === null || lng === null || String(lat).trim() === "" || String(lng).trim() === "") return null;
  const la = Number(lat);
  const lo = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  return { lat: la, lng: lo };
}

class ErrorArranque extends Error {}

/** Crea un arranque, o lo corrige si viene con `id`. Si viene `titular`, lo deja como titular (vacío: sin titular). */
export async function guardarArranque(_prev: ResultadoArranques | null, formData: FormData): Promise<ResultadoArranques> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  const parsed = arranqueSchema.safeParse({
    nombre: formData.get("nombre"),
    ubicacion: aTexto(formData.get("ubicacion")),
    notas: aTexto(formData.get("notas")),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const cambiaTitular = formData.has("titular");
  const titular = aTexto(formData.get("titular"));
  const id = String(formData.get("id") ?? "");
  // El punto del mapa solo se toca si viene en el formulario (al editar sin mapa se conserva el que ya tenía).
  const punto = leerPunto(formData.get("lat"), formData.get("lng"));
  const datos = punto ? { ...parsed.data, lat: punto.lat, lng: punto.lng } : parsed.data;

  try {
    await db.transaction(async (tx) => {
      if (titular) {
        const [valido] = await tx.select({ id: socios.id }).from(socios).where(and(eq(socios.aprId, apr.id), eq(socios.id, titular)));
        if (!valido) throw new ErrorArranque("Ese socio ya no existe.");
      }

      let arranqueId = id;
      if (id) {
        const [editado] = await tx.update(arranques).set(datos).where(and(eq(arranques.id, id), eq(arranques.aprId, apr.id))).returning({ id: arranques.id });
        if (!editado) throw new ErrorArranque("No encontramos ese arranque.");
      } else {
        const [creado] = await tx.insert(arranques).values({ ...datos, aprId: apr.id }).returning({ id: arranques.id });
        arranqueId = creado.id;
      }

      // Un arranque tiene un solo titular; el socio puede seguir siendo titular de otros.
      if (cambiaTitular) {
        await tx.delete(arranqueSocios).where(eq(arranqueSocios.arranqueId, arranqueId));
        if (titular) await tx.insert(arranqueSocios).values({ arranqueId, socioId: titular });
      }
    });
  } catch (e) {
    if (e instanceof ErrorArranque) return { ok: false, error: e.message };
    console.error("Arranques: no se pudo guardar:", e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar el arranque. Inténtalo de nuevo en un momento.") };
  }

  revalidatePath("/panel/arranques");
  return { ok: true };
}

/** Borra un arranque. Su titular no se borra: solo deja de serlo de este arranque. */
export async function eliminarArranque(id: string): Promise<ResultadoArranques> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  try {
    const borrados = await db.delete(arranques).where(and(eq(arranques.id, id), eq(arranques.aprId, apr.id))).returning({ id: arranques.id });
    if (borrados.length === 0) return { ok: false, error: "No encontramos ese arranque." };
  } catch (e) {
    console.error("Arranques: no se pudo borrar:", e);
    return { ok: false, error: mensajeError(e, "No pudimos borrar el arranque. Inténtalo de nuevo en un momento.") };
  }

  revalidatePath("/panel/arranques");
  return { ok: true };
}

/** Marca (o quita, con null) el punto de un arranque en el mapa. */
export async function ubicarArranque(id: string, punto: { lat: number; lng: number } | null): Promise<ResultadoArranques> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };
  if (punto && (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lng) || Math.abs(punto.lat) > 90 || Math.abs(punto.lng) > 180)) {
    return { ok: false, error: "La ubicación no es válida." };
  }

  try {
    const editados = await db
      .update(arranques)
      .set({ lat: punto?.lat ?? null, lng: punto?.lng ?? null })
      .where(and(eq(arranques.id, id), eq(arranques.aprId, apr.id)))
      .returning({ id: arranques.id });
    if (editados.length === 0) return { ok: false, error: "No encontramos ese arranque." };
  } catch (e) {
    console.error("Arranques: no se pudo guardar la ubicación:", e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar la ubicación. Inténtalo de nuevo en un momento.") };
  }

  revalidatePath("/panel/arranques");
  return { ok: true };
}

/** Deja a un socio como titular de un arranque, o lo deja sin titular con null. El socio conserva sus otros arranques. */
export async function asignarTitular(arranqueId: string, socioId: string | null): Promise<ResultadoArranques> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  try {
    await db.transaction(async (tx) => {
      const [arranque] = await tx.select({ id: arranques.id }).from(arranques).where(and(eq(arranques.id, arranqueId), eq(arranques.aprId, apr.id)));
      if (!arranque) throw new ErrorArranque("No encontramos ese arranque.");
      if (socioId) {
        const [valido] = await tx.select({ id: socios.id }).from(socios).where(and(eq(socios.aprId, apr.id), eq(socios.id, socioId)));
        if (!valido) throw new ErrorArranque("Ese socio ya no existe.");
      }
      await tx.delete(arranqueSocios).where(eq(arranqueSocios.arranqueId, arranqueId));
      if (socioId) await tx.insert(arranqueSocios).values({ arranqueId, socioId });
    });
  } catch (e) {
    if (e instanceof ErrorArranque) return { ok: false, error: e.message };
    console.error("Arranques: no se pudo cambiar el titular:", e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar el titular. Inténtalo de nuevo en un momento.") };
  }

  revalidatePath("/panel/arranques");
  return { ok: true };
}
