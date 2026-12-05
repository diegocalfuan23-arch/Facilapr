import { recordarEventosDeManana } from "@/lib/calendario-avisos";

export const maxDuration = 300;

/**
 * Manda por WhatsApp el recordatorio «un día antes» de los eventos de mañana que lo tienen pedido. Corre una vez al día
 * desde un cron y va protegido con el mismo secreto que los demás procesos programados.
 */
async function ejecutar(request: Request) {
  const secreto = process.env.CRON_SECRET;

  // Sin secreto configurado el endpoint queda apagado.
  if (!secreto) {
    return Response.json({ error: "Proceso no configurado." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secreto}`) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  const recordados = await recordarEventosDeManana();
  return Response.json({ ok: true, recordados });
}

export async function GET(request: Request) {
  return ejecutar(request);
}

export async function POST(request: Request) {
  return ejecutar(request);
}
