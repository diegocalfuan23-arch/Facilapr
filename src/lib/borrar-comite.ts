import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs, boletas, invitaciones, lecturas, siiDocumentos, socios } from "@/lib/db/schema";
import { user } from "@/lib/db/auth-schema";
import { borrarArchivos, clavesDeSocios } from "@/lib/adjuntos";

export type ResultadoBorrado = { ok: true; nombre: string } | { ok: false; error: string };

/**
 * Borra un comité con todo lo suyo, sin vuelta atrás. Lo usan el cierre de cuentas a los 90 días y el super admin.
 * Las demás tablas caen en cascada al borrar el comité o sus socios; las boletas no (Boleta.socioId no tiene cascada),
 * por eso van antes. Un comité con boletas electrónicas reales no se borra: el SII exige conservarlas 6 años.
 */
export async function borrarComite(aprId: string): Promise<ResultadoBorrado> {
  const apr = await db.query.aprs.findFirst({ where: eq(aprs.id, aprId), columns: { id: true, nombre: true } });
  if (!apr) return { ok: false, error: "Comité no encontrado." };

  const [conservar] = await db
    .select({ id: siiDocumentos.id })
    .from(siiDocumentos)
    .where(and(eq(siiDocumentos.aprId, apr.id), eq(siiDocumentos.ambiente, "produccion"), inArray(siiDocumentos.estado, ["ENVIADA", "ACEPTADA", "ANULADA"])))
    .limit(1);
  if (conservar) return { ok: false, error: "Tiene boletas electrónicas reales: hay que conservarlas 6 años." };

  const idsSocios = (await db.query.socios.findMany({ where: eq(socios.aprId, apr.id), columns: { id: true } })).map((s) => s.id);
  const archivos = await clavesDeSocios(idsSocios);

  await db.transaction(async (tx) => {
    if (idsSocios.length > 0) {
      await tx.delete(lecturas).where(inArray(lecturas.socioId, idsSocios));
      await tx.delete(boletas).where(inArray(boletas.socioId, idsSocios));
    }
    await tx.delete(invitaciones).where(eq(invitaciones.aprId, apr.id));
    await tx.delete(socios).where(eq(socios.aprId, apr.id));
    // Las cuentas de acceso del comité: sin él quedarían huérfanas.
    await tx.delete(user).where(eq(user.aprId, apr.id));
    await tx.delete(aprs).where(eq(aprs.id, apr.id));
  });
  // Los archivos, después: si el borrado fallara, no se pierden adjuntos de un comité que sigue existiendo.
  await borrarArchivos(archivos);
  return { ok: true, nombre: apr.nombre };
}
