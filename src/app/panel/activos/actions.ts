"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { activoDocumentos, activosFijos, labores, movimientos } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { mensajeError } from "@/lib/db-errores";
import { puede, type Plan } from "@/lib/planes";
import { CATEGORIAS_ACTIVO, CATEGORIAS_INSTALACION, DOC_MAX_BYTES, DOC_MAX_POR_BIEN, DOC_TIPOS, PREFIJO_CONCEPTO_ACTIVO, type ActivoFila, type EgresoActivo, type PersonaActivo } from "@/lib/activos-comun";
import { egresosDeCaja, listarActivos, personasDelComite } from "@/lib/activos";
import { diaCerrado, mensajeDiaCerrado } from "@/lib/finanzas";
import { hoyEnChile } from "@/lib/finanzas-comun";

export type ResultadoActivos = { ok: true } | { ok: false; error: string };

/** Los activos del comité, con lo que se necesita para vincular egresos y asignar equipos (la usa TanStack Query). */
export async function consultarActivos(): Promise<{ activos: ActivoFila[]; egresos: EgresoActivo[]; personas: PersonaActivo[] }> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "activos")) return { activos: [], egresos: [], personas: [] };
  const [activos, egresos, personas] = await Promise.all([listarActivos(apr.id), egresosDeCaja(apr.id), personasDelComite(apr.id)]);
  return { activos, egresos, personas };
}

const aTexto = (v: FormDataEntryValue | null) => String(v ?? "").trim() || null;
const aEntero = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(/[^\d]/g, "")) || 0;

const activoSchema = z.object({
  nombre: z.string().trim().min(1, "Escribe el nombre del bien.").max(140),
  codigo: z.string().trim().max(40).nullable(),
  categoria: z.string().refine((c) => CATEGORIAS_ACTIVO.some((x) => x.valor === c), "La categoría no es válida."),
  ubicacion: z.string().trim().max(160).nullable(),
  fechaAdquisicion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de adquisición no es válida."),
  costo: z.number().int().min(0).max(10_000_000_000),
  vidaUtilAnios: z.number().int().min(0, "La vida útil no puede ser negativa.").max(100, "La vida útil máxima es 100 años."),
  estado: z.enum(["OPERATIVO", "EN_REPARACION", "FUERA", "BAJA"]),
  responsable: z.string().trim().max(120).nullable(),
  notas: z.string().trim().max(500).nullable(),
  proximaMantencion: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de la próxima mantención no es válida.").nullable(),
});

/** Crea un activo fijo, o lo corrige si viene con `id`. */
export async function guardarActivo(_prev: ResultadoActivos | null, formData: FormData): Promise<ResultadoActivos> {
  const { user, apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "activos")) return { ok: false, error: "Activos fijos está disponible desde el plan Estándar." };

  const parsed = activoSchema.safeParse({
    nombre: formData.get("nombre"),
    codigo: aTexto(formData.get("codigo")),
    categoria: formData.get("categoria"),
    ubicacion: aTexto(formData.get("ubicacion")),
    fechaAdquisicion: formData.get("fechaAdquisicion"),
    costo: aEntero(formData.get("costo")),
    vidaUtilAnios: aEntero(formData.get("vidaUtilAnios")),
    estado: formData.get("estado"),
    responsable: aTexto(formData.get("responsable")),
    notas: aTexto(formData.get("notas")),
    proximaMantencion: aTexto(formData.get("proximaMantencion")),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const d = parsed.data;
  const registrarCosto = formData.get("registrarCosto") === "si";
  const id = String(formData.get("id") ?? "");

  try {
    const r = await db.transaction(async (tx) => {
      let movimientoId: string | null = null;
      // Si ya estaba en reparación se conserva su fecha y motivo; si recién entra, parte hoy; si sale, se limpian.
      let reparacion: { reparacionDesde: string | null; reparacionMotivo: string | null } | null = null;

      if (id) {
        const [actual] = await tx
          .select({ movimientoId: activosFijos.movimientoId, estado: activosFijos.estado })
          .from(activosFijos)
          .where(and(eq(activosFijos.id, id), eq(activosFijos.aprId, apr.id)))
          .limit(1);
        if (!actual) return { ok: false as const, error: "No encontramos ese bien." };
        movimientoId = actual.movimientoId;
        if (d.estado !== "EN_REPARACION") reparacion = { reparacionDesde: null, reparacionMotivo: null };
        else if (actual.estado !== "EN_REPARACION") reparacion = { reparacionDesde: hoyEnChile(), reparacionMotivo: null };
      } else if (d.estado === "EN_REPARACION") {
        reparacion = { reparacionDesde: hoyEnChile(), reparacionMotivo: null };
      }

      // El costo en Caja: se crea, se ajusta o se quita según lo que se pidió.
      if (movimientoId) {
        const [mov] = await tx
          .select({ fecha: movimientos.fecha })
          .from(movimientos)
          .where(and(eq(movimientos.id, movimientoId), eq(movimientos.aprId, apr.id)))
          .limit(1);
        if (mov && (await diaCerrado(tx, apr.id, mov.fecha))) return { ok: false as const, error: mensajeDiaCerrado(mov.fecha) };
        if (d.costo > 0) {
          if (await diaCerrado(tx, apr.id, d.fechaAdquisicion)) return { ok: false as const, error: mensajeDiaCerrado(d.fechaAdquisicion) };
          await tx
            .update(movimientos)
            .set({ monto: d.costo, fecha: d.fechaAdquisicion, concepto: `${PREFIJO_CONCEPTO_ACTIVO}${d.nombre}`.slice(0, 200) })
            .where(and(eq(movimientos.id, movimientoId), eq(movimientos.aprId, apr.id)));
        } else {
          await tx.delete(movimientos).where(and(eq(movimientos.id, movimientoId), eq(movimientos.aprId, apr.id)));
          movimientoId = null;
        }
      } else if (registrarCosto && d.costo > 0) {
        if (await diaCerrado(tx, apr.id, d.fechaAdquisicion)) return { ok: false as const, error: mensajeDiaCerrado(d.fechaAdquisicion) };
        const [egreso] = await tx
          .insert(movimientos)
          .values({
            aprId: apr.id,
            tipo: "EGRESO",
            fecha: d.fechaAdquisicion,
            monto: d.costo,
            categoria: "ACTIVOS",
            concepto: `${PREFIJO_CONCEPTO_ACTIVO}${d.nombre}`.slice(0, 200),
            medio: "EFECTIVO",
            registradoPorId: user.id,
          })
          .returning({ id: movimientos.id });
        movimientoId = egreso.id;
      }

      if (id) {
        await tx.update(activosFijos).set({ ...d, movimientoId, ...(reparacion ?? {}) }).where(and(eq(activosFijos.id, id), eq(activosFijos.aprId, apr.id)));
      } else {
        await tx.insert(activosFijos).values({ ...d, movimientoId, ...(reparacion ?? {}), aprId: apr.id });
      }
      return { ok: true as const };
    });
    if (!r.ok) return r;
  } catch (e) {
    console.error("Activos: no se pudo guardar:", e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar. Inténtalo de nuevo en un momento.") };
  }

  revalidatePath("/panel/activos");
  revalidatePath("/panel/caja");
  return { ok: true };
}

/** Borra un activo (por ejemplo, uno cargado por error). Si su costo estaba en Caja, también se quita ese egreso. */
export async function eliminarActivo(id: string): Promise<ResultadoActivos> {
  const { apr } = await requireAdmin();

  try {
    const r = await db.transaction(async (tx) => {
      const [activo] = await tx
        .select({ movimientoId: activosFijos.movimientoId })
        .from(activosFijos)
        .where(and(eq(activosFijos.id, id), eq(activosFijos.aprId, apr.id)))
        .limit(1);
      if (!activo) return { ok: false as const, error: "No encontramos ese bien." };

      if (activo.movimientoId) {
        const [mov] = await tx
          .select({ fecha: movimientos.fecha })
          .from(movimientos)
          .where(and(eq(movimientos.id, activo.movimientoId), eq(movimientos.aprId, apr.id)))
          .limit(1);
        if (mov && (await diaCerrado(tx, apr.id, mov.fecha))) return { ok: false as const, error: mensajeDiaCerrado(mov.fecha) };
        await tx.delete(movimientos).where(and(eq(movimientos.id, activo.movimientoId), eq(movimientos.aprId, apr.id)));
      }
      await tx.delete(activosFijos).where(and(eq(activosFijos.id, id), eq(activosFijos.aprId, apr.id)));
      return { ok: true as const };
    });
    if (!r.ok) return r;
  } catch (e) {
    console.error("Activos: no se pudo borrar:", e);
    return { ok: false, error: mensajeError(e, "No pudimos borrar el bien. Inténtalo de nuevo en un momento.") };
  }

  revalidatePath("/panel/activos");
  revalidatePath("/panel/caja");
  return { ok: true };
}

/** Cambia solo el estado de un bien (por ejemplo, lo manda a reparación o lo vuelve a dejar operativo), sin tocar el resto. */
export async function cambiarEstadoActivo(id: string, estado: "OPERATIVO" | "EN_REPARACION" | "FUERA" | "BAJA", motivo?: string): Promise<ResultadoActivos> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "activos")) return { ok: false, error: "Activos fijos está disponible desde el plan Estándar." };
  if (!["OPERATIVO", "EN_REPARACION", "FUERA", "BAJA"].includes(estado)) return { ok: false, error: "El estado no es válido." };

  try {
    const cambiados = await db
      .update(activosFijos)
      .set(
        estado === "EN_REPARACION"
          ? { estado, reparacionDesde: hoyEnChile(), reparacionMotivo: (motivo ?? "").trim().slice(0, 200) || null }
          : { estado, reparacionDesde: null, reparacionMotivo: null }
      )
      .where(and(eq(activosFijos.id, id), eq(activosFijos.aprId, apr.id)))
      .returning({ id: activosFijos.id });
    if (cambiados.length === 0) return { ok: false, error: "No encontramos ese bien." };
  } catch (e) {
    console.error("Activos: no se pudo cambiar el estado:", e);
    return { ok: false, error: mensajeError(e, "No pudimos cambiar el estado. Inténtalo de nuevo en un momento.") };
  }

  revalidatePath("/panel/activos");
  return { ok: true };
}

/** Convierte la próxima mantención de un bien en una labor programada (Labores) y dice qué número quedó. */
export async function programarLaborMantencion(id: string): Promise<{ ok: true; numero: number } | { ok: false; error: string }> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "activos")) return { ok: false, error: "Activos fijos está disponible desde el plan Estándar." };
  if (!puede(apr.plan as Plan, "inventario")) return { ok: false, error: "Labores está disponible desde el plan Estándar." };

  try {
    const r = await db.transaction(async (tx) => {
      const [a] = await tx
        .select({ nombre: activosFijos.nombre, ubicacion: activosFijos.ubicacion, responsable: activosFijos.responsable, fecha: activosFijos.proximaMantencion })
        .from(activosFijos)
        .where(and(eq(activosFijos.id, id), eq(activosFijos.aprId, apr.id)))
        .limit(1);
      if (!a) return { ok: false as const, error: "No encontramos ese bien." };
      if (!a.fecha) return { ok: false as const, error: "Este bien no tiene fecha de próxima mantención." };

      const [{ m }] = await tx
        .select({ m: sql<number>`coalesce(max(${labores.numero}), 0)::int` })
        .from(labores)
        .where(eq(labores.aprId, apr.id));
      const numero = m + 1;
      await tx.insert(labores).values({
        aprId: apr.id,
        numero,
        titulo: `Mantención de ${a.nombre}`.slice(0, 140),
        tipo: "MANTENCION",
        lugar: a.ubicacion,
        estado: "PROGRAMADA",
        fecha: a.fecha,
        responsable: a.responsable,
      });
      return { ok: true as const, numero };
    });
    if (r.ok) revalidatePath("/panel/labores");
    return r;
  } catch (e) {
    console.error("Activos: no se pudo programar la labor:", e);
    return { ok: false, error: mensajeError(e, "No pudimos programar la labor. Inténtalo de nuevo en un momento.") };
  }
}

/** Los primeros bytes de cada tipo de archivo: no se confía en el tipo que declara el navegador. */
function tipoReal(b: Buffer): (typeof DOC_TIPOS)[number] | null {
  if (b.length >= 5 && b.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}

/** Adjunta un archivo (PDF, PNG o JPG de hasta 3 MB) a un bien. Hasta 10 por bien. Solo la directiva. */
export async function adjuntarDocumentoActivo(activoId: string, formData: FormData): Promise<ResultadoActivos> {
  const { apr } = await requireAdmin();
  if (!puede(apr.plan as Plan, "activos")) return { ok: false, error: "Activos fijos está disponible desde el plan Estándar." };

  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: "Elige un archivo." };
  if (archivo.size > DOC_MAX_BYTES) return { ok: false, error: "El archivo pesa más de 3 MB. Prueba con una versión más liviana." };

  const bytes = Buffer.from(await archivo.arrayBuffer());
  const tipo = tipoReal(bytes);
  if (!tipo) return { ok: false, error: "Solo se pueden adjuntar PDF, PNG o JPG." };

  const nombre = archivo.name.replace(/[\\/\r\n]+/g, " ").trim().slice(0, 120) || "Documento";

  try {
    const [bien] = await db.select({ id: activosFijos.id }).from(activosFijos).where(and(eq(activosFijos.id, activoId), eq(activosFijos.aprId, apr.id))).limit(1);
    if (!bien) return { ok: false, error: "No encontramos ese bien." };

    const [{ n }] = await db.select({ n: count() }).from(activoDocumentos).where(eq(activoDocumentos.activoId, activoId));
    if (n >= DOC_MAX_POR_BIEN) return { ok: false, error: `Un bien admite hasta ${DOC_MAX_POR_BIEN} archivos. Quita alguno para adjuntar otro.` };

    await db.insert(activoDocumentos).values({ aprId: apr.id, activoId, nombre, tipo, tamano: bytes.length, contenido: bytes.toString("base64") });
  } catch (e) {
    console.error("Activos: no se pudo adjuntar el documento:", e);
    return { ok: false, error: mensajeError(e, "No pudimos adjuntar el archivo. Inténtalo de nuevo en un momento.") };
  }

  revalidatePath("/panel/activos");
  return { ok: true };
}

/** Quita un archivo adjunto de un bien del comité. */
export async function quitarDocumentoActivo(id: string): Promise<ResultadoActivos> {
  const { apr } = await requireAdmin();

  try {
    const quitados = await db.delete(activoDocumentos).where(and(eq(activoDocumentos.id, id), eq(activoDocumentos.aprId, apr.id))).returning({ id: activoDocumentos.id });
    if (quitados.length === 0) return { ok: false, error: "No encontramos ese archivo." };
  } catch (e) {
    console.error("Activos: no se pudo quitar el documento:", e);
    return { ok: false, error: mensajeError(e, "No pudimos quitar el archivo. Inténtalo de nuevo en un momento.") };
  }

  revalidatePath("/panel/activos");
  return { ok: true };
}

// ─── La pantalla de Instalaciones y Equipos ───

const SIN_PLAN = "Activos fijos está disponible desde el plan Estándar.";
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** La directiva de un comité con Activos en su plan. */
async function directiva() {
  const { user, apr } = await requireAdmin();
  return { user, apr, permitido: puede(apr.plan as Plan, "activos") };
}

const delComite = (aprId: string, id: string) => and(eq(activosFijos.id, id), eq(activosFijos.aprId, aprId));

async function intentar(que: string, hacer: () => Promise<ResultadoActivos>): Promise<ResultadoActivos> {
  try {
    const r = await hacer();
    if (r.ok) {
      revalidatePath("/panel/activos");
      revalidatePath("/panel/caja");
    }
    return r;
  } catch (e) {
    console.error(`Activos: ${que}:`, e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar. Inténtalo de nuevo en un momento.") };
  }
}

const bienSchema = z.object({
  id: z.string().optional(),
  nombre: z.string().trim().min(1, "Escribe el nombre.").max(140),
  categoria: z.string().refine((c) => CATEGORIAS_ACTIVO.some((x) => x.valor === c), "La categoría no es válida."),
  estado: z.enum(["OPERATIVO", "EN_REPARACION", "FUERA"]),
  ubicacion: z.string().trim().max(160).nullable(),
  guardadoEnId: z.string().nullable(),
  responsable: z.string().trim().max(120).nullable(),
});

/** Agrega una instalación o un equipo, o corrige sus datos (la compra se guarda aparte). Devuelve el id. */
export async function guardarBien(datos: z.input<typeof bienSchema>): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const { apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  const parsed = bienSchema.safeParse(datos);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { id, ...d } = parsed.data;

  try {
    if (d.guardadoEnId) {
      const [lugar] = await db.select({ id: activosFijos.id }).from(activosFijos).where(delComite(apr.id, d.guardadoEnId)).limit(1);
      if (!lugar) return { ok: false, error: "Esa instalación ya no existe." };
    }
    const reparacion = d.estado === "EN_REPARACION" ? {} : { reparacionDesde: null, reparacionMotivo: null };
    let nuevoId = id ?? "";
    if (id) {
      const r = await db.update(activosFijos).set({ ...d, ...reparacion }).where(delComite(apr.id, id)).returning({ id: activosFijos.id });
      if (!r.length) return { ok: false, error: "No encontramos ese bien." };
    } else {
      // Los equipos llevan un código correlativo para reconocerlos en terreno.
      const [{ n }] = await db.select({ n: count() }).from(activosFijos).where(eq(activosFijos.aprId, apr.id));
      const [creado] = await db
        .insert(activosFijos)
        .values({
          ...d,
          aprId: apr.id,
          codigo: CATEGORIAS_INSTALACION.includes(d.categoria) ? null : `AF-${String(n + 1).padStart(3, "0")}`,
          fechaAdquisicion: hoyEnChile(),
          costo: 0,
          vidaUtilAnios: CATEGORIAS_ACTIVO.find((c) => c.valor === d.categoria)?.vida ?? 5,
        })
        .returning({ id: activosFijos.id });
      nuevoId = creado.id;
    }
    revalidatePath("/panel/activos");
    return { ok: true, id: nuevoId };
  } catch (e) {
    console.error("Activos: no se pudo guardar el bien:", e);
    return { ok: false, error: mensajeError(e, "No pudimos guardar. Inténtalo de nuevo en un momento.") };
  }
}

/** Marca (o mueve) el punto de una instalación en el mapa. */
export async function ubicarBien(id: string, lat: number, lng: number): Promise<ResultadoActivos> {
  const { apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return { ok: false, error: "Ese punto no es válido." };
  return intentar("no se pudo ubicar", async () => {
    const r = await db.update(activosFijos).set({ lat, lng }).where(delComite(apr.id, id)).returning({ id: activosFijos.id });
    return r.length ? { ok: true } : { ok: false, error: "No encontramos ese bien." };
  });
}

/** Cambia dónde se guarda un equipo y quién lo tiene a cargo. */
export async function moverBien(id: string, guardadoEnId: string | null, responsable: string | null): Promise<ResultadoActivos> {
  const { apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  return intentar("no se pudo mover", async () => {
    if (guardadoEnId) {
      const [lugar] = await db.select({ id: activosFijos.id }).from(activosFijos).where(delComite(apr.id, guardadoEnId)).limit(1);
      if (!lugar) return { ok: false, error: "Esa instalación ya no existe." };
    }
    const r = await db.update(activosFijos).set({ guardadoEnId, responsable: responsable?.slice(0, 120) || null }).where(delComite(apr.id, id)).returning({ id: activosFijos.id });
    return r.length ? { ok: true } : { ok: false, error: "No encontramos ese bien." };
  });
}

const compraSchema = z.object({
  origen: z.enum(["COMPRA", "APORTE"]),
  fecha: z.string().regex(FECHA, "Indica la fecha."),
  valor: z.number().int().min(1, "Escribe el valor en pesos.").max(10_000_000_000),
  proveedor: z.string().trim().max(160),
  vida: z.number().int().min(1).max(100),
  /** Anotar además el egreso en la Caja (solo compras sin egreso vinculado). */
  crearEgreso: z.boolean(),
});

/** Los datos de compra de un bien. No toca el egreso ya vinculado (es un movimiento real de la Caja); si fue un aporte, se desvincula. */
export async function guardarCompra(id: string, datos: z.input<typeof compraSchema>): Promise<ResultadoActivos> {
  const { user, apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  const parsed = compraSchema.safeParse(datos);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.fecha > hoyEnChile()) return { ok: false, error: "La fecha no puede ser futura." };

  return intentar("no se pudo guardar la compra", () =>
    db.transaction(async (tx) => {
      const [bien] = await tx.select({ nombre: activosFijos.nombre, movimientoId: activosFijos.movimientoId }).from(activosFijos).where(delComite(apr.id, id)).limit(1);
      if (!bien) return { ok: false as const, error: "No encontramos ese bien." };
      const movimientoId = d.origen === "APORTE" ? null : bien.movimientoId;
      let nuevoMovimiento = movimientoId;
      if (!movimientoId && d.origen === "COMPRA" && d.crearEgreso) {
        if (await diaCerrado(tx, apr.id, d.fecha)) return { ok: false as const, error: mensajeDiaCerrado(d.fecha) };
        const [egreso] = await tx
          .insert(movimientos)
          .values({ aprId: apr.id, tipo: "EGRESO", fecha: d.fecha, monto: d.valor, categoria: "ACTIVOS", concepto: `${PREFIJO_CONCEPTO_ACTIVO}${bien.nombre}`.slice(0, 200), medio: "EFECTIVO", registradoPorId: user.id })
          .returning({ id: movimientos.id });
        nuevoMovimiento = egreso.id;
      }
      await tx
        .update(activosFijos)
        .set({ origen: d.origen, fechaAdquisicion: d.fecha, costo: d.valor, proveedor: d.proveedor || null, vidaUtilAnios: d.vida, movimientoId: nuevoMovimiento })
        .where(delComite(apr.id, id));
      return { ok: true as const };
    })
  );
}

/** Une la compra de un bien con un egreso que ya está en la Caja. */
export async function vincularEgreso(id: string, movimientoId: string): Promise<ResultadoActivos> {
  const { apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  return intentar("no se pudo vincular", async () => {
    const [mov] = await db.select({ id: movimientos.id }).from(movimientos).where(and(eq(movimientos.id, movimientoId), eq(movimientos.aprId, apr.id), eq(movimientos.tipo, "EGRESO"))).limit(1);
    if (!mov) return { ok: false, error: "No encontramos ese egreso." };
    const [otro] = await db.select({ id: activosFijos.id }).from(activosFijos).where(and(eq(activosFijos.aprId, apr.id), eq(activosFijos.movimientoId, movimientoId))).limit(1);
    if (otro && otro.id !== id) return { ok: false, error: "Ese egreso ya está vinculado a otro bien." };
    const r = await db.update(activosFijos).set({ movimientoId }).where(delComite(apr.id, id)).returning({ id: activosFijos.id });
    return r.length ? { ok: true } : { ok: false, error: "No encontramos ese bien." };
  });
}

const bajaSchema = z.object({
  motivo: z.string().trim().min(1, "Elige por qué sale del comité.").max(80),
  fecha: z.string().regex(FECHA, "La fecha no es válida."),
  nota: z.string().trim().max(400),
  venta: z.number().int().min(0).max(10_000_000_000),
  libro: z.number().int().min(0).max(10_000_000_000).nullable(),
});

/** Da de baja un bien: sale de las listas y queda en el historial. Si se vendió, el monto entra como ingreso en la Caja. */
export async function darDeBajaBien(id: string, datos: z.input<typeof bajaSchema>): Promise<ResultadoActivos> {
  const { user, apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  const parsed = bajaSchema.safeParse(datos);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const d = parsed.data;
  if (d.fecha > hoyEnChile()) return { ok: false, error: "La fecha no puede ser futura." };

  return intentar("no se pudo dar de baja", () =>
    db.transaction(async (tx) => {
      const [bien] = await tx.select({ nombre: activosFijos.nombre, estado: activosFijos.estado }).from(activosFijos).where(delComite(apr.id, id)).limit(1);
      if (!bien || bien.estado === "BAJA") return { ok: false as const, error: "No encontramos ese bien." };
      const guardados = await tx.select({ id: activosFijos.id }).from(activosFijos).where(and(eq(activosFijos.aprId, apr.id), eq(activosFijos.guardadoEnId, id), ne(activosFijos.estado, "BAJA"))).limit(1);
      if (guardados.length) return { ok: false as const, error: "Primero mueve los equipos que se guardan aquí." };
      const venta = d.motivo === "Vendido" && d.venta > 0 ? d.venta : null;
      if (venta) {
        if (await diaCerrado(tx, apr.id, d.fecha)) return { ok: false as const, error: mensajeDiaCerrado(d.fecha) };
        await tx.insert(movimientos).values({ aprId: apr.id, tipo: "INGRESO", fecha: d.fecha, monto: venta, categoria: "OTROS", concepto: `Venta de activo · ${bien.nombre}`.slice(0, 200), medio: "EFECTIVO", registradoPorId: user.id });
      }
      await tx
        .update(activosFijos)
        .set({ estado: "BAJA", bajaMotivo: d.motivo, bajaFecha: d.fecha, bajaNota: d.nota || null, bajaVenta: venta, bajaLibro: d.libro, reparacionDesde: null, reparacionMotivo: null })
        .where(delComite(apr.id, id));
      return { ok: true as const };
    })
  );
}

/** Vuelve a dejar activo un bien dado de baja. El ingreso de una venta, si lo hubo, queda en Caja. */
export async function reactivarBien(id: string): Promise<ResultadoActivos> {
  const { apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  return intentar("no se pudo reactivar", async () => {
    const r = await db.update(activosFijos).set({ estado: "OPERATIVO", bajaMotivo: null, bajaFecha: null, bajaNota: null, bajaVenta: null, bajaLibro: null }).where(delComite(apr.id, id)).returning({ id: activosFijos.id });
    return r.length ? { ok: true } : { ok: false, error: "No encontramos ese bien." };
  });
}

/** Crea una labor de mantención de hoy para el operador sobre una instalación. */
export async function crearLaborBien(id: string): Promise<{ ok: true; numero: number } | { ok: false; error: string }> {
  const { apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  if (!puede(apr.plan as Plan, "inventario")) return { ok: false, error: "Labores está disponible desde el plan Estándar." };
  try {
    const r = await db.transaction(async (tx) => {
      const [a] = await tx.select({ nombre: activosFijos.nombre, ubicacion: activosFijos.ubicacion }).from(activosFijos).where(delComite(apr.id, id)).limit(1);
      if (!a) return { ok: false as const, error: "No encontramos ese bien." };
      const [{ m }] = await tx.select({ m: sql<number>`coalesce(max(${labores.numero}), 0)::int` }).from(labores).where(eq(labores.aprId, apr.id));
      await tx.insert(labores).values({ aprId: apr.id, numero: m + 1, titulo: `Mantención de ${a.nombre}`.slice(0, 140), tipo: "MANTENCION", lugar: a.ubicacion, estado: "PROGRAMADA", fecha: hoyEnChile() });
      return { ok: true as const, numero: m + 1 };
    });
    if (r.ok) revalidatePath("/panel/labores");
    return r;
  } catch (e) {
    console.error("Activos: no se pudo crear la labor:", e);
    return { ok: false, error: mensajeError(e, "No pudimos crear la labor. Inténtalo de nuevo en un momento.") };
  }
}

/** Quita el vínculo con el egreso. El egreso sigue en la Caja: la plata salió igual, solo no era de este bien. */
export async function desvincularEgreso(id: string): Promise<ResultadoActivos> {
  const { apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  return intentar("no se pudo desvincular", async () => {
    const r = await db.update(activosFijos).set({ movimientoId: null }).where(delComite(apr.id, id)).returning({ id: activosFijos.id });
    return r.length ? { ok: true } : { ok: false, error: "No encontramos ese bien." };
  });
}

/** Registra en la Caja un egreso nuevo con el valor y la fecha de la compra, y deja ese como el vinculado. */
export async function crearEgresoCompra(id: string): Promise<ResultadoActivos> {
  const { user, apr, permitido } = await directiva();
  if (!permitido) return { ok: false, error: SIN_PLAN };
  return intentar("no se pudo registrar el egreso", () =>
    db.transaction(async (tx) => {
      const [bien] = await tx
        .select({ nombre: activosFijos.nombre, costo: activosFijos.costo, fecha: activosFijos.fechaAdquisicion, origen: activosFijos.origen })
        .from(activosFijos)
        .where(delComite(apr.id, id))
        .limit(1);
      if (!bien) return { ok: false as const, error: "No encontramos ese bien." };
      if (bien.costo <= 0) return { ok: false as const, error: "Anota primero el valor y la fecha de compra." };
      if (bien.origen === "APORTE") return { ok: false as const, error: "Fue un aporte: no salió plata de la caja." };
      if (await diaCerrado(tx, apr.id, bien.fecha)) return { ok: false as const, error: mensajeDiaCerrado(bien.fecha) };
      const [egreso] = await tx
        .insert(movimientos)
        .values({ aprId: apr.id, tipo: "EGRESO", fecha: bien.fecha, monto: bien.costo, categoria: "ACTIVOS", concepto: `${PREFIJO_CONCEPTO_ACTIVO}${bien.nombre}`.slice(0, 200), medio: "EFECTIVO", registradoPorId: user.id })
        .returning({ id: movimientos.id });
      await tx.update(activosFijos).set({ movimientoId: egreso.id }).where(delComite(apr.id, id));
      return { ok: true as const };
    })
  );
}
