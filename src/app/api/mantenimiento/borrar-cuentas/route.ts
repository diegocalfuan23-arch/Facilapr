import { and, isNotNull, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs } from "@/lib/db/schema";
import { DIAS_HASTA_BORRADO } from "@/lib/retencion";
import { borrarComite } from "@/lib/borrar-comite";

/**
 * Elimina las cuentas cuyo cierre se solicitó hace más de 90 días, que es lo
 * que promete la política de privacidad. Sin este proceso esa promesa sería
 * falsa: los datos se quedarían para siempre.
 *
 * Pensado para ejecutarse una vez al día desde un cron. Protegido con un
 * secreto porque borra datos de forma irreversible.
 */

async function ejecutar(request: Request) {
  const secreto = process.env.CRON_SECRET;

  // Sin secreto configurado el endpoint queda apagado: es preferible que no
  // borre nada a que quede abierto a cualquiera.
  if (!secreto) {
    return Response.json(
      { error: "Mantenimiento no configurado." },
      { status: 503 }
    );
  }

  if (request.headers.get("authorization") !== `Bearer ${secreto}`) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  const limite = new Date(
    Date.now() - DIAS_HASTA_BORRADO * 24 * 60 * 60 * 1000
  );

  const vencidas = await db.query.aprs.findMany({
    where: and(
      isNotNull(aprs.cierreSolicitadoEn),
      lt(aprs.cierreSolicitadoEn, limite)
    ),
    columns: { id: true, nombre: true },
  });

  const borradas: string[] = [];

  for (const apr of vencidas) {
    const r = await borrarComite(apr.id);
    if (r.ok) borradas.push(r.nombre);
    else console.warn("Mantenimiento: no se borró un comité", apr.id, r.error);
  }

  return Response.json({
    revisadas: vencidas.length,
    borradas: borradas.length,
    nombres: borradas,
  });
}

// Vercel invoca los crons con GET; POST queda para ejecutarlo a mano.
export const GET = ejecutar;
export const POST = ejecutar;
