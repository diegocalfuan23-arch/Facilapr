import { and, asc, eq, lt, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, pagos, socios } from "@/lib/db/schema";
import { cortadosActuales, ordenesDelComite } from "@/lib/ordenes-datos";
import { urlInvitacionSocio } from "@/lib/invitacion-socio";
import type { SocioFila } from "@/components/panel/socios-tabla";

/** Las cuentas del comité tal como las muestra la pantalla de Socios. La usan la página y la consulta que la mantiene al día. */
export async function datosSocios(apr: { id: string; slug: string | null }): Promise<SocioFila[]> {
  const listado = await db.query.socios.findMany({
    where: eq(socios.aprId, apr.id),
    orderBy: [asc(socios.nombre)],
    columns: {
      id: true,
      nombre: true,
      rut: true,
      tipo: true,
      uso: true,
      telefono: true,
      direccion: true,
      numeroCliente: true,
      activo: true,
      userId: true,
      whatsappConsentimiento: true,
      pideFactura: true,
      medidor: true,
    },
  });

  // Quien tiene varios arranques comparte una sola cuenta (por RUT): todos sus
  // arranques cuentan como "con cuenta", aunque solo uno guarde el userId.
  const rutsConCuenta = new Set(listado.filter((s) => s.userId && s.rut).map((s) => s.rut as string));

  // Quiénes están cortados ahora (último corte completado sin reposición posterior).
  const cortados = new Set(
    cortadosActuales(await ordenesDelComite(apr.id, ["COMPLETADA"]).catch(() => [])).map((o) => o.socioId)
  );

  // Deuda vencida de cada arranque: boletas no anuladas, con saldo y ya pasadas de su vencimiento.
  const vencidas = await db
    .select({
      socioId: boletas.socioId,
      deuda: sql<number>`sum(${boletas.montoTotal} - ${boletas.montoPagado})::int`,
      cantidad: sql<number>`count(*)::int`,
      desde: sql<Date>`min(${boletas.fechaVencimiento})`,
    })
    .from(boletas)
    .innerJoin(socios, eq(boletas.socioId, socios.id))
    .where(and(eq(socios.aprId, apr.id), ne(boletas.estado, "ANULADA"), lt(boletas.montoPagado, boletas.montoTotal), lt(boletas.fechaVencimiento, new Date())))
    .groupBy(boletas.socioId);
  // Último pago de cada arranque (los pagos antiguos pueden traer solo la boleta).
  const socioDelPago = sql<string>`coalesce(${pagos.socioId}, ${boletas.socioId})`;
  const ultimos = await db
    .select({ socioId: socioDelPago, fecha: sql<string>`max(${pagos.fecha})` })
    .from(pagos)
    .leftJoin(boletas, eq(pagos.boletaId, boletas.id))
    .innerJoin(socios, eq(socios.id, socioDelPago))
    .where(eq(socios.aprId, apr.id))
    .groupBy(socioDelPago);
  const ultimoPago = new Map(ultimos.map((u) => [u.socioId, new Date(u.fecha).toISOString()]));

  const ahora = Date.now();
  const morosidad = new Map(
    vencidas.map((v) => [v.socioId, { deudaVencida: v.deuda, boletasVencidas: v.cantidad, diasAtraso: Math.max(0, Math.floor((ahora - new Date(v.desde).getTime()) / 86_400_000)) }])
  );

  return listado.map(({ userId, ...s }) => {
    const conCuenta = Boolean(userId) || (s.rut !== null && rutsConCuenta.has(s.rut));
    return {
      ...s,
      conCuenta,
      cortado: cortados.has(s.id),
      ultimoPago: ultimoPago.get(s.id) ?? null,
      ...(morosidad.get(s.id) ?? { deudaVencida: 0, boletasVencidas: 0, diasAtraso: 0 }),
      // Enlace personal de invitación: solo a quien aún no tiene cuenta, tiene
      // RUT (la cuenta se arma con él) y el comité ya definió su enlace.
      invitacionUrl: apr.slug && !conCuenta && s.rut && s.telefono ? urlInvitacionSocio(apr.slug, s.id) : null,
    };
  });
}
