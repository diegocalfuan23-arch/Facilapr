"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, lineasCartola, movimientos, pagos, socios } from "@/lib/db/schema";
import { requireFinanzas } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { leerTabla } from "@/lib/tabla";
import { leerCartola } from "@/lib/cartola";
import { leerPdfCartola } from "@/lib/cartola-pdf";
import { diaCerrado, diaVecino, hoyEnChile, mensajeDiaCerrado } from "@/lib/finanzas";
import { libroBanco } from "@/lib/conciliacion";

export type ResultadoConciliacion = { ok: true; mensaje?: string; mes?: string } | { ok: false; error: string; pideClave?: boolean };

const refrescar = () => revalidatePath("/panel/conciliacion");

async function permiso() {
  const { user, apr } = await requireFinanzas();
  if (!puede(apr.plan as Plan, "finanzas")) return { ok: false as const, error: "La conciliación bancaria está disponible desde el plan Estándar." };
  return { ok: true as const, user, apr };
}

/** Sube una cartola: guarda sus líneas, sin repetir las que ya estaban (de una carga anterior que se solapa). */
export async function importarCartola(formData: FormData): Promise<ResultadoConciliacion> {
  const p = await permiso();
  if (!p.ok) return p;
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: "Elige el archivo de la cartola." };
  if (archivo.size > 5 * 1024 * 1024) return { ok: false, error: "El archivo pesa más de 5 MB." };

  // El PDF del banco tiene su propio lector (y puede venir con clave, que se usa para abrirlo y no se guarda).
  let filas: string[][];
  let referencia = hoyEnChile();
  if (archivo.name.toLowerCase().endsWith(".pdf")) {
    const clave = String(formData.get("clave") ?? "").trim() || undefined;
    const pdf = await leerPdfCartola(new Uint8Array(await archivo.arrayBuffer()), clave);
    if (!pdf.ok) return pdf;
    filas = pdf.filas;
    if (pdf.referencia && pdf.referencia < referencia) referencia = pdf.referencia;
  } else {
    const tabla = await leerTabla(archivo);
    if (!tabla.ok) return tabla;
    filas = tabla.filas;
  }
  const leida = leerCartola(filas, referencia);
  if (!leida.ok) return leida;
  if (leida.lineas.length > 3000) return { ok: false, error: "La cartola trae demasiadas líneas. Bájala por mes." };

  const nuevas = await db
    .insert(lineasCartola)
    .values(leida.lineas.map((l) => ({ ...l, aprId: p.apr.id })))
    .onConflictDoNothing({ target: [lineasCartola.aprId, lineasCartola.huella] })
    .returning({ id: lineasCartola.id });

  refrescar();
  const repetidas = leida.lineas.length - nuevas.length;
  // Se abre el mes de la cartola (el de su última línea).
  const mes = leida.lineas[leida.lineas.length - 1].fecha.slice(0, 7);
  return {
    ok: true,
    mes,
    mensaje: `${nuevas.length} ${nuevas.length === 1 ? "línea nueva" : "líneas nuevas"}${repetidas ? `, ${repetidas} ya estaban` : ""}.`,
  };
}

/** Separa «pago:<id>» / «mov:<id>» y revisa que sea del comité y haya pasado por el banco. */
async function enlaceValido(aprId: string, clave: string, linea: { monto: number; fecha: string }): Promise<{ pagoId: string | null; movimientoId: string | null } | null> {
  const [tipo, id] = clave.split(":");
  if (!id) return null;
  if (tipo === "pago") {
    const [f] = await db
      .select({ id: pagos.id })
      .from(pagos)
      .leftJoin(boletas, eq(pagos.boletaId, boletas.id))
      .innerJoin(socios, eq(socios.id, sql`coalesce(${pagos.socioId}, ${boletas.socioId})`))
      .where(and(eq(pagos.id, id), eq(socios.aprId, aprId)))
      .limit(1);
    if (!f) return null;
  } else if (tipo === "mov") {
    const [f] = await db.select({ id: movimientos.id }).from(movimientos).where(and(eq(movimientos.id, id), eq(movimientos.aprId, aprId))).limit(1);
    if (!f) return null;
  } else return null;
  // El monto lo confirma el libro: se busca el ítem con su signo, hasta un año antes o después de la línea.
  const libro = await libroBanco(aprId, diaVecino(linea.fecha, -366), diaVecino(linea.fecha, 367));
  const item = libro.find((i) => i.clave === clave);
  if (!item || item.monto !== linea.monto) return null;
  return tipo === "pago" ? { pagoId: id, movimientoId: null } : { pagoId: null, movimientoId: id };
}

async function conciliarUna(aprId: string, userId: string, lineaId: string, clave: string): Promise<ResultadoConciliacion> {
  const linea = await db.query.lineasCartola.findFirst({ where: and(eq(lineasCartola.id, lineaId), eq(lineasCartola.aprId, aprId)) });
  if (!linea) return { ok: false, error: "Esa línea ya no existe." };
  if (linea.estado === "CONCILIADA") return { ok: false, error: "Esa línea ya está conciliada." };
  const enlace = await enlaceValido(aprId, clave, linea);
  if (!enlace) return { ok: false, error: "El monto no coincide o el registro ya no existe." };
  try {
    await db
      .update(lineasCartola)
      .set({ ...enlace, estado: "CONCILIADA", conciliadaPorId: userId, conciliadaAt: new Date() })
      .where(eq(lineasCartola.id, linea.id));
  } catch {
    return { ok: false, error: "Ese registro ya está conciliado con otra línea." };
  }
  return { ok: true };
}

/** Enlaza una línea de la cartola con un pago o un movimiento del libro. */
export async function conciliar(lineaId: string, clave: string): Promise<ResultadoConciliacion> {
  const p = await permiso();
  if (!p.ok) return p;
  const r = await conciliarUna(p.apr.id, p.user.id, lineaId, clave);
  refrescar();
  return r;
}

/** Acepta de una vez todas las sugerencias que muestra la pantalla. */
export async function conciliarVarias(pares: { lineaId: string; clave: string }[]): Promise<ResultadoConciliacion> {
  const p = await permiso();
  if (!p.ok) return p;
  let hechas = 0;
  for (const par of pares.slice(0, 1000)) {
    const r = await conciliarUna(p.apr.id, p.user.id, par.lineaId, par.clave);
    if (r.ok) hechas++;
  }
  refrescar();
  return { ok: true, mensaje: `${hechas} ${hechas === 1 ? "línea conciliada" : "líneas conciliadas"}.` };
}

/** Vuelve a dejar pendiente una línea conciliada o ignorada. */
export async function desconciliar(lineaId: string): Promise<ResultadoConciliacion> {
  const p = await permiso();
  if (!p.ok) return p;
  await db
    .update(lineasCartola)
    .set({ estado: "PENDIENTE", pagoId: null, movimientoId: null, conciliadaPorId: null, conciliadaAt: null })
    .where(and(eq(lineasCartola.id, lineaId), eq(lineasCartola.aprId, p.apr.id)));
  refrescar();
  return { ok: true };
}

/** Una línea que no va en el libro (un traspaso entre cuentas propias, un error del banco ya reversado). */
export async function ignorar(lineaId: string): Promise<ResultadoConciliacion> {
  const p = await permiso();
  if (!p.ok) return p;
  await db
    .update(lineasCartola)
    .set({ estado: "IGNORADA", pagoId: null, movimientoId: null, conciliadaPorId: p.user.id, conciliadaAt: new Date() })
    .where(and(eq(lineasCartola.id, lineaId), eq(lineasCartola.aprId, p.apr.id)));
  refrescar();
  return { ok: true };
}

/** Borra líneas pendientes (una cartola equivocada). Las conciliadas no se borran: primero se deshacen. */
export async function borrarLineas(ids: string[]): Promise<ResultadoConciliacion> {
  const p = await permiso();
  if (!p.ok) return p;
  if (ids.length === 0) return { ok: true };
  const borradas = await db
    .delete(lineasCartola)
    .where(and(eq(lineasCartola.aprId, p.apr.id), inArray(lineasCartola.id, ids.slice(0, 3000)), eq(lineasCartola.estado, "PENDIENTE")))
    .returning({ id: lineasCartola.id });
  refrescar();
  return { ok: true, mensaje: `${borradas.length} ${borradas.length === 1 ? "línea borrada" : "líneas borradas"}.` };
}

/**
 * Lo que está en el banco y no en el libro (una comisión, un aporte, el pago de la luz que nadie anotó): se anota en
 * Caja como ingreso o egreso por transferencia, con la fecha y el monto de la cartola, y queda conciliado.
 */
export async function registrarEnCaja(lineaId: string, concepto: string): Promise<ResultadoConciliacion> {
  const p = await permiso();
  if (!p.ok) return p;
  const texto = concepto.trim().slice(0, 200);
  if (!texto) return { ok: false, error: "Escribe qué fue." };
  const linea = await db.query.lineasCartola.findFirst({ where: and(eq(lineasCartola.id, lineaId), eq(lineasCartola.aprId, p.apr.id)) });
  if (!linea) return { ok: false, error: "Esa línea ya no existe." };
  if (linea.estado === "CONCILIADA") return { ok: false, error: "Esa línea ya está conciliada." };
  if (await diaCerrado(db, p.apr.id, linea.fecha)) return { ok: false, error: mensajeDiaCerrado(linea.fecha) };

  await db.transaction(async (tx) => {
    const [mov] = await tx
      .insert(movimientos)
      .values({
        aprId: p.apr.id,
        tipo: linea.monto > 0 ? "INGRESO" : "EGRESO",
        fecha: linea.fecha,
        monto: Math.abs(linea.monto),
        categoria: "",
        concepto: texto,
        medio: "TRANSFERENCIA",
        referencia: linea.documento,
        registradoPorId: p.user.id,
      })
      .returning({ id: movimientos.id });
    await tx
      .update(lineasCartola)
      .set({ estado: "CONCILIADA", pagoId: null, movimientoId: mov.id, conciliadaPorId: p.user.id, conciliadaAt: new Date() })
      .where(eq(lineasCartola.id, linea.id));
  });
  refrescar();
  revalidatePath("/panel/caja");
  return { ok: true };
}
