import { revisarEnvios } from "@/lib/sii/automatico";

/**
 * Reintenta los envíos al SII que no salieron y recoge las respuestas. Corre una vez al día desde un cron (se puede
 * llamar más seguido desde fuera) y va protegido con el mismo secreto que los demás procesos programados.
 */
export const maxDuration = 300;

async function ejecutar(request: Request) {
  const secreto = process.env.CRON_SECRET;

  // Sin secreto configurado el endpoint queda apagado.
  if (!secreto) {
    return Response.json({ error: "Proceso no configurado." }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secreto}`) {
    return Response.json({ error: "No autorizado." }, { status: 401 });
  }

  return Response.json({ ok: true, ...(await revisarEnvios()) });
}

export async function GET(request: Request) {
  return ejecutar(request);
}

export async function POST(request: Request) {
  return ejecutar(request);
}
