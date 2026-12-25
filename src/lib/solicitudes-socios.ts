import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { user as userTable } from "@/lib/db/auth-schema";
import { socios, solicitudesAcceso, solicitudesClave } from "@/lib/db/schema";
import { pedidosDelComite, sociosPorRut } from "@/lib/pedidos-acceso";
import { MOTIVOS_ACCESO, type AccesoFila, type EstadoAcceso, type MotivoAcceso } from "@/lib/solicitudes-comun";

const ESTADOS: Record<string, EstadoAcceso> = { PENDIENTE: "pendiente", APROBADA: "aprobada", RECHAZADA: "rechazada", ATENDIDA: "enviada", DESCARTADA: "descartada" };
const estadoDe = (e: string) => ESTADOS[e] ?? "descartada";
const motivoDe = (m: string | null | undefined) => (m ? (MOTIVOS_ACCESO[m as MotivoAcceso] ?? null) : null);

const DEL_SOCIO = { id: socios.id, nombre: socios.nombre, rut: socios.rut, medidor: socios.medidor, direccion: socios.direccion, telefono: socios.telefono, userId: socios.userId };

function socioDe(s: { id: string; nombre: string; medidor: string | null; direccion: string | null; telefono: string | null; userId: string | null }): AccesoFila["socio"] {
  return { id: s.id, nombre: s.nombre, medidor: s.medidor, direccion: s.direccion, telefono: s.telefono, conCuenta: s.userId !== null };
}

/** Los accesos y las claves nuevas que han pedido al comité: lo pendiente y su historial (o solo lo pendiente), lo más nuevo primero. */
export async function listarSolicitudes(aprId: string, soloPendientes = false): Promise<AccesoFila[]> {
  const [accesos, claves, todosPedidos] = await Promise.all([
    db
      .select({ s: solicitudesAcceso, socio: DEL_SOCIO })
      .from(solicitudesAcceso)
      .innerJoin(socios, eq(solicitudesAcceso.socioId, socios.id))
      .where(and(eq(socios.aprId, aprId), soloPendientes ? eq(solicitudesAcceso.estado, "PENDIENTE") : undefined))
      .orderBy(desc(solicitudesAcceso.createdAt)),
    db
      .select({ s: solicitudesClave, socio: DEL_SOCIO })
      .from(solicitudesClave)
      .innerJoin(socios, eq(solicitudesClave.socioId, socios.id))
      .where(and(eq(solicitudesClave.aprId, aprId), soloPendientes ? eq(solicitudesClave.estado, "PENDIENTE") : undefined))
      .orderBy(desc(solicitudesClave.createdAt)),
    pedidosDelComite(aprId, soloPendientes),
  ]);

  const motivos = new Map(todosPedidos.filter((p) => p.solicitudClaveId).map((p) => [p.solicitudClaveId, p.motivo]));
  const pedidos = todosPedidos.filter((p) => !p.solicitudClaveId);

  const autores = [...new Set([...accesos.map((a) => a.s.revisadaPorId), ...claves.map((c) => c.s.atendidaPorId), ...pedidos.map((p) => p.resueltaPorId)].filter((id) => id !== null))];
  const [porRut, usuarios] = await Promise.all([
    sociosPorRut(aprId, pedidos.map((p) => p.rut)),
    autores.length > 0 ? db.select({ id: userTable.id, nombre: userTable.name }).from(userTable).where(inArray(userTable.id, autores)) : [],
  ]);
  const nombres = new Map(usuarios.map((u) => [u.id, u.nombre]));
  const quien = (id: string | null) => (id ? (nombres.get(id) ?? null) : null);

  const filas: AccesoFila[] = [
    ...accesos.map(({ s, socio }) => ({
      id: s.id,
      origen: "solicitud" as const,
      tipo: "acceso" as const,
      estado: estadoDe(s.estado),
      socio: socioDe(socio),
      rut: socio.rut,
      motivo: s.motivoRechazo || null,
      por: quien(s.revisadaPorId),
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    })),
    ...claves.map(({ s, socio }) => ({
      id: s.id,
      origen: "clave" as const,
      tipo: "clave" as const,
      estado: estadoDe(s.estado),
      // Solo se crea para quien ya tiene cuenta; puede estar en otro de sus arranques.
      socio: { ...socioDe(socio)!, conCuenta: true },
      rut: socio.rut,
      motivo: motivoDe(motivos.get(s.id)),
      por: quien(s.atendidaPorId),
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    })),
    ...pedidos.map((p) => {
      const socio = porRut.get(p.rut);
      return {
        id: p.id,
        origen: "pedido" as const,
        tipo: p.tipo,
        estado: estadoDe(p.estado),
        socio: socio ? socioDe(socio) : null,
        rut: p.rut,
        motivo: motivoDe(p.motivo),
        por: quien(p.resueltaPorId),
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      };
    }),
  ];
  return filas.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}
