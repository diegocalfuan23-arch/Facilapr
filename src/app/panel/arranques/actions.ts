"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, lecturas, socios, traspasosArranque } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { mensajeError, textoErrorPg } from "@/lib/db-errores";
import { normalizarRut, rutValido } from "@/lib/formato";
import { puede, type Plan } from "@/lib/planes";
import { MOTIVOS_TRASPASO } from "@/lib/arranques-comun";

export type ResultadoArranques = { ok: true; mensaje?: string } | { ok: false; error: string };

const SIN_PLAN = "Arranques está disponible desde el plan Estándar.";
const texto = (v: FormDataEntryValue | null, max: number) => String(v ?? "").trim().slice(0, max) || null;
const uso = (v: FormDataEntryValue | null) => (v === "COMERCIAL" ? "COMERCIAL" : "RESIDENCIAL");

class ErrorArranque extends Error {}

function refrescar() {
  revalidatePath("/panel/arranques");
  revalidatePath("/panel/socios");
}

async function arranqueDelComite(aprId: string, id: string) {
  if (!id) return null;
  const [fila] = await db.select().from(socios).where(and(eq(socios.id, id), eq(socios.aprId, aprId)));
  return fila ?? null;
}

async function quienOcupa(aprId: string, tipo: "SOCIO" | "USUARIO", numero: string) {
  const [duenio] = await db
    .select({ nombre: socios.nombre, activo: socios.activo })
    .from(socios)
    .where(and(eq(socios.aprId, aprId), eq(socios.tipo, tipo), eq(socios.numeroCliente, numero)));
  return duenio ? ` por ${duenio.nombre}${duenio.activo ? "" : " (de baja)"}` : "";
}

/**
 * El titular que viene en el formulario: uno que ya existe (`titularId`, cualquiera de sus arranques) o una persona
 * nueva (`nuevoNombre`, `nuevoRut`, `nuevoTipo`).
 */
async function titularDelFormulario(aprId: string, formData: FormData) {
  const titularId = String(formData.get("titularId") ?? "");
  if (titularId) {
    const base = await arranqueDelComite(aprId, titularId);
    if (!base) throw new ErrorArranque("No encontramos a ese titular.");
    return { nombre: base.nombre, rut: base.rut, telefono: base.telefono, tipo: base.tipo, whatsappConsentimiento: base.whatsappConsentimiento, whatsappConsentimientoAt: base.whatsappConsentimientoAt, pideFactura: base.pideFactura };
  }
  const nombre = texto(formData.get("nuevoNombre"), 120);
  if (!nombre) throw new ErrorArranque("Elige un titular o registra a la persona.");
  const rutEscrito = texto(formData.get("nuevoRut"), 20);
  if (rutEscrito && !rutValido(rutEscrito)) throw new ErrorArranque("El RUT no es válido.");
  const tipo = formData.get("nuevoTipo") === "USUARIO" ? ("USUARIO" as const) : ("SOCIO" as const);
  return { nombre, rut: rutEscrito ? normalizarRut(rutEscrito) : null, telefono: null, tipo, whatsappConsentimiento: false, whatsappConsentimientoAt: null, pideFactura: false };
}

/** Crea un arranque para un titular (nuevo o que ya tiene otros): toma el siguiente N.º libre de su tipo. */
export async function crearArranque(_prev: ResultadoArranques | null, formData: FormData): Promise<ResultadoArranques> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  let numero = "";
  try {
    const titular = await titularDelFormulario(apr.id, formData);
    const [{ mayor }] = await db
      .select({ mayor: sql<number | null>`max(${socios.numeroCliente}::bigint)` })
      .from(socios)
      .where(and(eq(socios.aprId, apr.id), eq(socios.tipo, titular.tipo), sql`${socios.numeroCliente} ~ '^[0-9]{1,15}$'`));
    numero = String(Number(mayor ?? 0) + 1);
    await db.insert(socios).values({
      aprId: apr.id,
      ...titular,
      uso: uso(formData.get("uso")),
      direccion: texto(formData.get("direccion"), 200),
      medidor: texto(formData.get("medidor"), 40),
      numeroCliente: numero,
    });
    refrescar();
    return { ok: true, mensaje: `Arranque N.º ${numero} asignado a ${titular.nombre.split(" ")[0]}` };
  } catch (e) {
    if (e instanceof ErrorArranque) return { ok: false, error: e.message };
    if (textoErrorPg(e).includes("Socio_apr_tipo_numero_key")) return { ok: false, error: `El N.º ${numero} se acaba de ocupar. Inténtalo de nuevo.` };
    console.error("Arranques: no se pudo crear:", e);
    return { ok: false, error: mensajeError(e, "No pudimos crear el arranque. Inténtalo de nuevo en un momento.") };
  }
}

/** Corrige un arranque: N.º, dirección, medidor y tarifa. */
export async function editarArranque(_prev: ResultadoArranques | null, formData: FormData): Promise<ResultadoArranques> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  const fila = await arranqueDelComite(apr.id, String(formData.get("id") ?? ""));
  if (!fila) return { ok: false, error: "No encontramos ese arranque." };
  const numero = texto(formData.get("numero"), 20);

  try {
    await db
      .update(socios)
      .set({ numeroCliente: numero, direccion: texto(formData.get("direccion"), 200), medidor: texto(formData.get("medidor"), 40), uso: uso(formData.get("uso")), updatedAt: new Date() })
      .where(and(eq(socios.id, fila.id), eq(socios.aprId, apr.id)));
  } catch (e) {
    if (numero && textoErrorPg(e).includes("Socio_apr_tipo_numero_key")) return { ok: false, error: `El N.º ${numero} ya está ocupado${await quienOcupa(apr.id, fila.tipo, numero)}.` };
    console.error("Arranques: no se pudo editar:", e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar el arranque. Inténtalo de nuevo en un momento.") };
  }

  refrescar();
  return { ok: true, mensaje: "Arranque actualizado" };
}

/**
 * Le pasa el arranque a otro titular. Las boletas ya emitidas quedan a nombre del anterior (guardan el titular de ese
 * día); desde la próxima, se cobra al nuevo. Queda anotado el traspaso con su motivo.
 */
export async function cambiarTitular(_prev: ResultadoArranques | null, formData: FormData): Promise<ResultadoArranques> {
  const { user, apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "arranques")) return { ok: false, error: SIN_PLAN };

  const motivo = String(formData.get("motivo") ?? "");
  if (!MOTIVOS_TRASPASO.some((m) => m.valor === motivo)) return { ok: false, error: "Elige el motivo." };
  const fila = await arranqueDelComite(apr.id, String(formData.get("id") ?? ""));
  if (!fila) return { ok: false, error: "No encontramos ese arranque." };

  try {
    const nuevo = await titularDelFormulario(apr.id, formData);
    if (nuevo.rut ? nuevo.rut === fila.rut : nuevo.nombre === fila.nombre) return { ok: false, error: "Ese ya es el titular del arranque." };

    await db.transaction(async (tx) => {
      // La cuenta en línea es de la persona: si la tenía este arranque, pasa a otro arranque suyo.
      if (fila.userId) {
        const [otro] = fila.rut
          ? await tx
              .select({ id: socios.id })
              .from(socios)
              .where(and(eq(socios.aprId, apr.id), eq(socios.rut, fila.rut), ne(socios.id, fila.id), isNull(socios.userId)))
              .limit(1)
          : [];
        await tx.update(socios).set({ userId: null }).where(eq(socios.id, fila.id));
        if (otro) await tx.update(socios).set({ userId: fila.userId }).where(eq(socios.id, otro.id));
      }
      await tx
        .update(socios)
        .set({
          nombre: nuevo.nombre,
          rut: nuevo.rut,
          telefono: nuevo.telefono,
          whatsappConsentimiento: nuevo.whatsappConsentimiento,
          whatsappConsentimientoAt: nuevo.whatsappConsentimientoAt,
          iaPausada: false,
          updatedAt: new Date(),
        })
        .where(and(eq(socios.id, fila.id), eq(socios.aprId, apr.id)));
      await tx.insert(traspasosArranque).values({
        aprId: apr.id,
        socioId: fila.id,
        anteriorNombre: fila.nombre,
        anteriorRut: fila.rut,
        nuevoNombre: nuevo.nombre,
        nuevoRut: nuevo.rut,
        motivo,
        porId: user.id,
      });
    });
    refrescar();
    return { ok: true, mensaje: `Arranque N.º ${fila.numeroCliente ?? ""} ahora es de ${nuevo.nombre.split(" ")[0]}` };
  } catch (e) {
    if (e instanceof ErrorArranque) return { ok: false, error: e.message };
    console.error("Arranques: no se pudo cambiar el titular:", e);
    return { ok: false, error: mensajeError(e, "No pudimos cambiar el titular. Inténtalo de nuevo en un momento.") };
  }
}

/**
 * Da de baja un arranque. Si ya tiene lecturas o boletas queda inactivo y se conserva su historial; si no tiene nada,
 * se borra.
 */
export async function quitarArranque(id: string): Promise<ResultadoArranques> {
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
      return { ok: true, mensaje: "Arranque dado de baja" };
    }
    await db.delete(socios).where(and(eq(socios.id, id), eq(socios.aprId, apr.id)));
  } catch (e) {
    console.error("Arranques: no se pudo quitar:", e);
    return { ok: false, error: mensajeError(e, "No pudimos quitar el arranque. Inténtalo de nuevo en un momento.") };
  }

  refrescar();
  return { ok: true, mensaje: "Arranque quitado" };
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
      .returning({ numero: socios.numeroCliente });
    if (editados.length === 0) return { ok: false, error: "No encontramos ese arranque." };
    refrescar();
    revalidatePath("/panel/rutas");
    return { ok: true, mensaje: `Arranque N.º ${editados[0].numero ?? ""} ubicado` };
  } catch (e) {
    console.error("Arranques: no se pudo guardar la ubicación:", e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar la ubicación. Inténtalo de nuevo en un momento.") };
  }
}
