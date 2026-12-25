import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { user as userTable } from "@/lib/db/auth-schema";
import { pedidosAcceso, socios, solicitudesAcceso, solicitudesClave } from "@/lib/db/schema";
import { sociosPorRut } from "@/lib/pedidos-acceso";
import { crearCuentaSocio, type ResultadoAprobacion } from "@/lib/socios-acceso";

/** Hasta cuándo se puede deshacer lo que se acaba de resolver. */
const MINUTOS_PARA_DESHACER = 15;

type Quien = { aprId: string; userId: string };
const error = (texto: string) => ({ ok: false as const, error: texto });
const YA_RESUELTA = "Esta solicitud ya fue resuelta.";

/** Aprueba el pedido de alguien que no estaba en el padrón y ya fue inscrito: su cuenta nace con la clave que eligió al pedirla. */
export async function aprobarPedido(id: string, { aprId, userId }: Quien): Promise<ResultadoAprobacion> {
  const pedido = await db.query.pedidosAcceso.findFirst({ where: and(eq(pedidosAcceso.id, id), eq(pedidosAcceso.aprId, aprId)) });
  if (!pedido || pedido.tipo !== "acceso" || !pedido.claveHash) return error("Solicitud no encontrada.");
  if (pedido.estado !== "PENDIENTE") return error(YA_RESUELTA);

  const socio = (await sociosPorRut(aprId, [pedido.rut])).get(pedido.rut);
  if (!socio) return error("Ese RUT no está en el padrón. Inscríbelo primero.");
  if (socio.userId) return error("Este socio ya tiene una cuenta.");

  await crearCuentaSocio({ id: socio.id, nombre: socio.nombre, rut: pedido.rut, aprId }, pedido.claveHash);
  await db.update(pedidosAcceso).set({ estado: "APROBADA", resueltaPorId: userId, updatedAt: new Date() }).where(eq(pedidosAcceso.id, id));
  return { ok: true };
}

/** Cierra un pedido sin crear cuenta: rechazado, descartado, o atendido con un enlace. */
export async function cerrarPedido(id: string, estado: "RECHAZADA" | "ATENDIDA" | "DESCARTADA", { aprId, userId }: Quien): Promise<ResultadoAprobacion> {
  const r = await db
    .update(pedidosAcceso)
    .set({ estado, resueltaPorId: userId, updatedAt: new Date() })
    .where(and(eq(pedidosAcceso.id, id), eq(pedidosAcceso.aprId, aprId), eq(pedidosAcceso.estado, "PENDIENTE"), isNull(pedidosAcceso.solicitudClaveId)))
    .returning({ id: pedidosAcceso.id });
  return r.length > 0 ? { ok: true } : error(YA_RESUELTA);
}

/** Borra la cuenta que creó una aprobación (con sus sesiones) y deja al socio sin acceso, como estaba. */
async function quitarCuenta(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], aprId: string, cuentaId: string) {
  await tx.update(socios).set({ userId: null }).where(and(eq(socios.aprId, aprId), eq(socios.userId, cuentaId)));
  await tx.delete(userTable).where(and(eq(userTable.id, cuentaId), eq(userTable.aprId, aprId), eq(userTable.rol, "SOCIO")));
}

/** Deshace lo que se acaba de resolver: vuelve a quedar pendiente y, si se había aprobado, se quita la cuenta. */
export async function deshacerAcceso(origen: "solicitud" | "clave" | "pedido", id: string, aprId: string): Promise<ResultadoAprobacion> {
  const aTiempo = (fecha: Date) => Date.now() - fecha.getTime() < MINUTOS_PARA_DESHACER * 60_000;
  const TARDE = `Solo se puede deshacer durante ${MINUTOS_PARA_DESHACER} minutos.`;
  // Vuelve con la fecha en que se pidió: deshacer no es un aviso nuevo.
  const pendiente = { estado: "PENDIENTE" as const };

  try {
    if (origen === "clave") {
      const s = await db.query.solicitudesClave.findFirst({ where: and(eq(solicitudesClave.id, id), eq(solicitudesClave.aprId, aprId)) });
      if (!s) return error("Solicitud no encontrada.");
      if (s.estado === "PENDIENTE") return { ok: true };
      if (!aTiempo(s.updatedAt)) return error(TARDE);
      await db.update(solicitudesClave).set({ ...pendiente, updatedAt: s.createdAt, atendidaPorId: null }).where(eq(solicitudesClave.id, id));
      return { ok: true };
    }

    if (origen === "pedido") {
      const p = await db.query.pedidosAcceso.findFirst({ where: and(eq(pedidosAcceso.id, id), eq(pedidosAcceso.aprId, aprId), isNull(pedidosAcceso.solicitudClaveId)) });
      if (!p) return error("Solicitud no encontrada.");
      if (p.estado === "PENDIENTE") return { ok: true };
      if (!aTiempo(p.updatedAt)) return error(TARDE);
      const cuentaId = p.estado === "APROBADA" ? (await sociosPorRut(aprId, [p.rut])).get(p.rut)?.userId : null;
      await db.transaction(async (tx) => {
        await tx.update(pedidosAcceso).set({ ...pendiente, updatedAt: p.createdAt, resueltaPorId: null }).where(eq(pedidosAcceso.id, id));
        if (cuentaId) await quitarCuenta(tx, aprId, cuentaId);
      });
      return { ok: true };
    }

    const s = await db.query.solicitudesAcceso.findFirst({ where: eq(solicitudesAcceso.id, id), with: { socio: { columns: { aprId: true, userId: true } } } });
    if (!s || s.socio.aprId !== aprId) return error("Solicitud no encontrada.");
    if (s.estado === "PENDIENTE") return { ok: true };
    if (!aTiempo(s.updatedAt)) return error(TARDE);
    await db.transaction(async (tx) => {
      await tx.update(solicitudesAcceso).set({ ...pendiente, updatedAt: s.createdAt, revisadaPorId: null, motivoRechazo: null }).where(and(eq(solicitudesAcceso.id, id), inArray(solicitudesAcceso.estado, ["APROBADA", "RECHAZADA"])));
      if (s.estado === "APROBADA" && s.socio.userId) await quitarCuenta(tx, aprId, s.socio.userId);
    });
    return { ok: true };
  } catch (e) {
    const texto = `${e instanceof Error ? e.message : ""} ${(e as { cause?: Error }).cause?.message ?? ""}`;
    // Los índices únicos: mientras tanto, el socio volvió a pedirlo.
    if (/pendiente_key|duplicate key/.test(texto)) return error("Ya hay otra solicitud pendiente de ese socio.");
    console.error("Accesos: no se pudo deshacer:", e);
    return error("No se pudo deshacer. Inténtalo de nuevo.");
  }
}
