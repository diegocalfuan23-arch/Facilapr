import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { user as userTable } from "@/lib/db/auth-schema";
import { socios, solicitudesAcceso, solicitudesClave } from "@/lib/db/schema";
import type { AccesoFila, EstadoAcceso } from "@/lib/solicitudes-comun";

const ESTADO_CLAVE: Record<string, EstadoAcceso> = { PENDIENTE: "pendiente", ATENDIDA: "enviada", DESCARTADA: "descartada" };
const ESTADO_ACCESO = { PENDIENTE: "pendiente", APROBADA: "aprobada", RECHAZADA: "rechazada" } as const;

const DEL_SOCIO = {
  socioId: socios.id,
  nombre: socios.nombre,
  rut: socios.rut,
  medidor: socios.medidor,
  direccion: socios.direccion,
  telefono: socios.telefono,
};

/** Los accesos y las claves nuevas que han pedido los socios del comité: lo pendiente y su historial, lo más nuevo primero. */
export async function listarSolicitudes(aprId: string): Promise<AccesoFila[]> {
  const [accesos, claves] = await Promise.all([
    db
      .select({
        ...DEL_SOCIO,
        id: solicitudesAcceso.id,
        estado: solicitudesAcceso.estado,
        motivoRechazo: solicitudesAcceso.motivoRechazo,
        createdAt: solicitudesAcceso.createdAt,
        updatedAt: solicitudesAcceso.updatedAt,
      })
      .from(solicitudesAcceso)
      .innerJoin(socios, eq(solicitudesAcceso.socioId, socios.id))
      .where(eq(socios.aprId, aprId))
      .orderBy(desc(solicitudesAcceso.createdAt)),
    db
      .select({
        ...DEL_SOCIO,
        id: solicitudesClave.id,
        estado: solicitudesClave.estado,
        por: userTable.name,
        createdAt: solicitudesClave.createdAt,
        updatedAt: solicitudesClave.updatedAt,
      })
      .from(solicitudesClave)
      .innerJoin(socios, eq(solicitudesClave.socioId, socios.id))
      .leftJoin(userTable, eq(userTable.id, solicitudesClave.atendidaPorId))
      .where(eq(solicitudesClave.aprId, aprId))
      .orderBy(desc(solicitudesClave.createdAt)),
  ]);

  return [
    ...accesos.map((s) => ({ ...s, tipo: "acceso" as const, estado: ESTADO_ACCESO[s.estado], por: null })),
    ...claves.map((s) => ({ ...s, tipo: "clave" as const, estado: ESTADO_CLAVE[s.estado] ?? "descartada", motivoRechazo: null })),
  ];
}
