"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, asc, eq, inArray, lt, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, lineasCartola, lineasCartolaPagos, movimientos, pagos, repactaciones, socios } from "@/lib/db/schema";
import { estadoQueCorresponde, type EstadoBoleta } from "@/lib/boletas";
import { enviarComprobanteAuto } from "@/lib/whatsapp-comprobante";
import { requireFinanzas } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { leerTabla } from "@/lib/tabla";
import { leerCartola } from "@/lib/cartola";
import { leerPdfCartola } from "@/lib/cartola-pdf";
import { diaCerrado, diaVecino, hoyEnChile, mensajeDiaCerrado } from "@/lib/finanzas";
import { clavesDe, libroBanco } from "@/lib/conciliacion";
import { datosConciliacion, type DatosConciliacion } from "@/lib/conciliacion";
import { mesValido } from "@/lib/finanzas";

export type ResultadoConciliacion = { ok: true; mensaje?: string; mes?: string } | { ok: false; error: string; pideClave?: boolean };

const refrescar = () => revalidatePath("/panel/conciliacion");

/** Los datos del mes, para que la pantalla los vuelva a pedir sin recargar (TanStack Query). */
export async function consultarConciliacion(mes: string): Promise<DatosConciliacion> {
  const { apr } = await requireFinanzas({ lectura: true });
  if (!puede(apr.plan as Plan, "finanzas")) throw new Error("La conciliación bancaria está disponible desde el plan Estándar.");
  return datosConciliacion(apr.id, mesValido(mes));
}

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

/**
 * Revisa que lo elegido sea del comité, haya pasado por el banco y sume lo mismo que la línea. `clave` es «pago:<id>»,
 * «mov:<id>» o «pagos:<id>,<id>» (varios pagos de una misma transferencia). Devuelve los ids a enlazar.
 */
async function enlaceValido(aprId: string, clave: string, linea: { monto: number; fecha: string }): Promise<{ pagoIds: string[]; movimientoId: string | null } | null> {
  const claves = clavesDe(clave);
  if (claves.length === 0 || claves.length > 24) return null;
  // El libro de hasta un año antes o después de la línea: confirma que existen, que son del comité y su monto con signo.
  const libro = await libroBanco(aprId, diaVecino(linea.fecha, -366), diaVecino(linea.fecha, 367));
  const porClave = new Map(libro.map((i) => [i.clave, i]));
  const items = claves.map((c) => porClave.get(c));
  if (items.some((i) => !i)) return null;
  if (items.reduce((a, i) => a + i!.monto, 0) !== linea.monto) return null;
  const movs = claves.filter((c) => c.startsWith("mov:"));
  if (movs.length > 1 || (movs.length === 1 && claves.length > 1)) return null;
  return movs.length ? { pagoIds: [], movimientoId: movs[0].slice(4) } : { pagoIds: claves.map((c) => c.slice(5)), movimientoId: null };
}

async function conciliarUna(aprId: string, userId: string, lineaId: string, clave: string): Promise<ResultadoConciliacion> {
  const linea = await db.query.lineasCartola.findFirst({ where: and(eq(lineasCartola.id, lineaId), eq(lineasCartola.aprId, aprId)) });
  if (!linea) return { ok: false, error: "Esa línea ya no existe." };
  if (linea.estado === "CONCILIADA") return { ok: false, error: "Esa línea ya está conciliada." };
  const enlace = await enlaceValido(aprId, clave, linea);
  if (!enlace) return { ok: false, error: "El monto no coincide o el registro ya no existe." };
  try {
    await db.transaction(async (tx) => {
      // Un pago ya enlazado a otra línea (por el camino antiguo) no se puede volver a usar.
      if (enlace.pagoIds.length) {
        const [ocupado] = await tx.select({ id: lineasCartola.id }).from(lineasCartola).where(inArray(lineasCartola.pagoId, enlace.pagoIds)).limit(1);
        if (ocupado) throw new Error("ocupado");
        await tx.insert(lineasCartolaPagos).values(enlace.pagoIds.map((pagoId) => ({ lineaId: linea.id, pagoId })));
      }
      await tx
        .update(lineasCartola)
        .set({ pagoId: null, movimientoId: enlace.movimientoId, estado: "CONCILIADA", conciliadaPorId: userId, conciliadaAt: new Date() })
        .where(eq(lineasCartola.id, linea.id));
    });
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
  const linea = await db.query.lineasCartola.findFirst({ where: and(eq(lineasCartola.id, lineaId), eq(lineasCartola.aprId, p.apr.id)), columns: { id: true } });
  if (!linea) return { ok: false, error: "Esa línea ya no existe." };
  await db.transaction(async (tx) => {
    await tx.delete(lineasCartolaPagos).where(eq(lineasCartolaPagos.lineaId, linea.id));
    await tx
      .update(lineasCartola)
      .set({ estado: "PENDIENTE", pagoId: null, movimientoId: null, conciliadaPorId: null, conciliadaAt: null })
      .where(eq(lineasCartola.id, linea.id));
  });
  refrescar();
  return { ok: true };
}

/** Una línea que no va en el libro (un traspaso entre cuentas propias, un error del banco ya reversado). */
export async function ignorar(lineaId: string): Promise<ResultadoConciliacion> {
  const p = await permiso();
  if (!p.ok) return p;
  const linea = await db.query.lineasCartola.findFirst({ where: and(eq(lineasCartola.id, lineaId), eq(lineasCartola.aprId, p.apr.id)), columns: { id: true } });
  if (!linea) return { ok: false, error: "Esa línea ya no existe." };
  await db.transaction(async (tx) => {
    await tx.delete(lineasCartolaPagos).where(eq(lineasCartolaPagos.lineaId, linea.id));
    await tx
      .update(lineasCartola)
      .set({ estado: "IGNORADA", pagoId: null, movimientoId: null, conciliadaPorId: p.user.id, conciliadaAt: new Date() })
      .where(eq(lineasCartola.id, linea.id));
  });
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

/**
 * Un abono de un socio que nadie registró: se registra el pago desde la cartola, con su fecha y su n.º de operación,
 * repartido en las boletas impagas del socio de la más antigua a la más nueva, y la línea queda conciliada con esos
 * pagos. Si el socio tiene un acuerdo de pago, se registra desde Pagos (la cuota sigue las reglas del acuerdo).
 */
export async function registrarPagoDesdeLinea(lineaId: string, socioId: string): Promise<ResultadoConciliacion> {
  const p = await permiso();
  if (!p.ok) return p;
  const linea = await db.query.lineasCartola.findFirst({ where: and(eq(lineasCartola.id, lineaId), eq(lineasCartola.aprId, p.apr.id)) });
  if (!linea) return { ok: false, error: "Esa línea ya no existe." };
  if (linea.estado === "CONCILIADA") return { ok: false, error: "Esa línea ya está conciliada." };
  if (linea.monto <= 0) return { ok: false, error: "Solo un abono puede ser el pago de un socio." };

  const socio = await db.query.socios.findFirst({ where: and(eq(socios.id, socioId), eq(socios.aprId, p.apr.id)), columns: { id: true, nombre: true } });
  if (!socio) return { ok: false, error: "No encontramos a ese socio." };
  const acuerdo = await db.query.repactaciones.findFirst({ where: and(eq(repactaciones.socioId, socio.id), eq(repactaciones.estado, "ACTIVA")), columns: { id: true } });
  if (acuerdo) return { ok: false, error: `${socio.nombre} tiene un acuerdo de pago: registra la cuota desde Pagos y después concilia la línea.` };

  const abiertas = await db
    .select({ id: boletas.id, montoTotal: boletas.montoTotal, montoPagado: boletas.montoPagado, fechaVencimiento: boletas.fechaVencimiento, estado: boletas.estado })
    .from(boletas)
    .where(and(eq(boletas.socioId, socio.id), ne(boletas.estado, "ANULADA"), lt(boletas.montoPagado, boletas.montoTotal)))
    .orderBy(asc(boletas.periodo));
  const deuda = abiertas.reduce((a, b) => a + (b.montoTotal - b.montoPagado), 0);
  if (deuda === 0) return { ok: false, error: `${socio.nombre} no tiene boletas por pagar.` };
  if (linea.monto > deuda) return { ok: false, error: `El abono (${linea.monto.toLocaleString("es-CL")}) es más de lo que debe ${socio.nombre} (${deuda.toLocaleString("es-CL")}).` };

  const fecha = new Date(`${linea.fecha}T12:00:00`);
  let pagoIds: string[] = [];
  try {
    pagoIds = await db.transaction(async (tx) => {
      const ids: string[] = [];
      let porAplicar = linea.monto;
      for (const b of abiertas) {
        if (porAplicar <= 0) break;
        const parte = Math.min(porAplicar, b.montoTotal - b.montoPagado);
        const [pago] = await tx
          .insert(pagos)
          .values({ boletaId: b.id, socioId: socio.id, concepto: "BOLETA", monto: parte, fecha, medio: "TRANSFERENCIA", referencia: linea.documento, registradoPorId: p.user.id })
          .returning({ id: pagos.id });
        ids.push(pago.id);
        const nuevoPagado = b.montoPagado + parte;
        await tx
          .update(boletas)
          .set({ montoPagado: nuevoPagado, estado: estadoQueCorresponde(b.montoTotal, nuevoPagado, b.fechaVencimiento, b.estado as EstadoBoleta), updatedAt: new Date() })
          .where(eq(boletas.id, b.id));
        porAplicar -= parte;
      }
      await tx.insert(lineasCartolaPagos).values(ids.map((pagoId) => ({ lineaId: linea.id, pagoId })));
      await tx
        .update(lineasCartola)
        .set({ estado: "CONCILIADA", pagoId: null, movimientoId: null, conciliadaPorId: p.user.id, conciliadaAt: new Date() })
        .where(eq(lineasCartola.id, linea.id));
      return ids;
    });
  } catch (e) {
    console.error("Conciliación: no se pudo registrar el pago:", e instanceof Error ? e.message : "error");
    return { ok: false, error: "No pudimos registrar el pago. Inténtalo de nuevo." };
  }

  // Si el comité lo prendió, el comprobante sale solo por WhatsApp. Con varias boletas no se mandan varios mensajes
  // (cada uno se cobra): esos comprobantes se envían desde Pagos si hace falta.
  if (pagoIds.length === 1) after(() => enviarComprobanteAuto(pagoIds[0]));
  refrescar();
  revalidatePath("/panel/pagos");
  revalidatePath("/panel/boletas");
  revalidatePath("/panel");
  return { ok: true, mensaje: `Pago de ${socio.nombre} registrado.` };
}
