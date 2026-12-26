import { revisarEnvios } from "@/lib/sii/automatico";

/**
 * Reintenta los envíos al SII que no salieron y recoge las respuestas. Vercel lo llama una vez por hora, de 08:00 a
 * 24:00 en Chile (varias líneas en vercel.json: cada una corre una vez al día) y, de respaldo, el reloj de GitHub
 * (.github/workflows/reloj-sii.yml) cuando alcanza a correr, con un secreto propio (`SII_RELOJ_SECRET`) que solo abre
 * este proceso.
 */
export const maxDuration = 300;

async function ejecutar(request: Request) {
  const secretos = [process.env.CRON_SECRET, process.env.SII_RELOJ_SECRET].filter(Boolean);

  // Sin secreto configurado el endpoint queda apagado.
  if (secretos.length === 0) {
    return Response.json({ error: "Proceso no configurado." }, { status: 503 });
  }
  const recibido = request.headers.get("authorization");
  if (!secretos.some((s) => recibido === `Bearer ${s}`)) {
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
