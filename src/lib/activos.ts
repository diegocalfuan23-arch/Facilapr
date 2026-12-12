import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { activoDocumentos, activosFijos, movimientos } from "@/lib/db/schema";
import { user } from "@/lib/db/auth-schema";
import { ROLES_EQUIPO } from "@/lib/apr-session";
import type { ActivoFila, DocumentoActivo, EgresoActivo, EstadoActivo, PersonaActivo } from "@/lib/activos-comun";

export * from "@/lib/activos-comun";

function aFila(f: typeof activosFijos.$inferSelect, documentos: DocumentoActivo[] = []): ActivoFila {
  return {
    id: f.id,
    nombre: f.nombre,
    codigo: f.codigo,
    categoria: f.categoria,
    ubicacion: f.ubicacion,
    fechaAdquisicion: f.fechaAdquisicion,
    costo: f.costo,
    vidaUtilAnios: f.vidaUtilAnios,
    estado: f.estado as EstadoActivo,
    responsable: f.responsable,
    notas: f.notas,
    costoEnCaja: f.movimientoId !== null,
    proximaMantencion: f.proximaMantencion,
    reparacionDesde: f.reparacionDesde,
    reparacionMotivo: f.reparacionMotivo,
    documentos,
    lat: f.lat,
    lng: f.lng,
    guardadoEnId: f.guardadoEnId,
    origen: f.origen === "APORTE" ? "APORTE" : "COMPRA",
    proveedor: f.proveedor,
    movimientoId: f.movimientoId,
    bajaMotivo: f.bajaMotivo,
    bajaFecha: f.bajaFecha,
    bajaNota: f.bajaNota,
    bajaVenta: f.bajaVenta,
    bajaLibro: f.bajaLibro,
  };
}

/** Los adjuntos de los bienes del comité, por bien. Nunca lee el contenido de los archivos. Si la tabla no existe, devuelve vacío. */
async function documentosDe(aprId: string): Promise<Map<string, DocumentoActivo[]>> {
  const porBien = new Map<string, DocumentoActivo[]>();
  try {
    const filas = await db
      .select({ id: activoDocumentos.id, activoId: activoDocumentos.activoId, nombre: activoDocumentos.nombre, tipo: activoDocumentos.tipo, tamano: activoDocumentos.tamano })
      .from(activoDocumentos)
      .where(eq(activoDocumentos.aprId, aprId))
      .orderBy(asc(activoDocumentos.createdAt));
    for (const f of filas) porBien.set(f.activoId, [...(porBien.get(f.activoId) ?? []), { id: f.id, nombre: f.nombre, tipo: f.tipo, tamano: f.tamano }]);
  } catch (e) {
    console.error("Activos: no se pudieron leer los documentos:", e);
  }
  return porBien;
}

/** Los activos fijos del comité, los dados de baja al final. Si la tabla no existe, devuelve vacío. */
export async function listarActivos(aprId: string): Promise<ActivoFila[]> {
  try {
    const filas = await db
      .select()
      .from(activosFijos)
      .where(eq(activosFijos.aprId, aprId))
      .orderBy(asc(activosFijos.estado), desc(activosFijos.fechaAdquisicion))
      .limit(1000);
    const documentos = await documentosDe(aprId);
    return filas.map((f) => aFila(f, documentos.get(f.id) ?? []));
  } catch (e) {
    console.error("Activos: no se pudieron leer:", e);
    return [];
  }
}

/** Un activo del comité por su id (el filtro por comité impide leer el de otro). Null si no existe. */
export async function activoPorId(aprId: string, id: string): Promise<ActivoFila | null> {
  try {
    const [fila] = await db
      .select()
      .from(activosFijos)
      .where(and(eq(activosFijos.id, id), eq(activosFijos.aprId, aprId)))
      .limit(1);
    if (!fila) return null;
    return aFila(fila, (await documentosDe(aprId)).get(fila.id) ?? []);
  } catch (e) {
    console.error("Activos: no se pudo leer el bien:", e);
    return null;
  }
}

/** Los egresos de Caja del comité (los últimos 300), con el bien al que ya están vinculados. */
export async function egresosDeCaja(aprId: string): Promise<EgresoActivo[]> {
  const filas = await db
    .select({ id: movimientos.id, fecha: movimientos.fecha, concepto: movimientos.concepto, monto: movimientos.monto, activoId: activosFijos.id })
    .from(movimientos)
    .leftJoin(activosFijos, eq(activosFijos.movimientoId, movimientos.id))
    .where(and(eq(movimientos.aprId, aprId), eq(movimientos.tipo, "EGRESO")))
    .orderBy(desc(movimientos.fecha))
    .limit(300);
  return filas.map((f) => ({ ...f, concepto: f.concepto ?? "Egreso" }));
}

/** Quienes pueden quedar a cargo de un equipo: las cuentas del comité. */
export async function personasDelComite(aprId: string): Promise<PersonaActivo[]> {
  const NOMBRE_ROL: Record<string, string> = { ADMIN: "Directiva", OPERADOR: "Operador", TESORERO: "Tesorería", REVISOR: "Revisor", SECRETARIO: "Secretaría" };
  const filas = await db
    .select({ nombre: user.name, rol: user.rol })
    .from(user)
    .where(and(eq(user.aprId, aprId), inArray(user.rol, ["ADMIN", ...ROLES_EQUIPO])))
    .orderBy(asc(user.name));
  return filas.map((f) => ({ nombre: f.nombre, rol: NOMBRE_ROL[f.rol ?? ""] ?? "Equipo" }));
}
