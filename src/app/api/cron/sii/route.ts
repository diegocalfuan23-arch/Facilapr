import { revisarEnvios } from "@/lib/sii/automatico";
import { avisarFoliosBajos } from "@/lib/sii/aviso-folios";

/**
 * Reintenta los envíos al SII que no salieron y recoge las respuestas. Lo llama cada 15 minutos el reloj de GitHub
 * (.github/workflows/reloj-sii.yml) y, de respaldo, el cron diario. El reloj usa un secreto propio
 * (`SII_RELOJ_SECRET`) que solo abre este proceso. Solo la llamada diaria (con `CRON_SECRET`) avisa de los folios bajos,
 * para no repetir el correo cada 15 minutos.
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

  const envios = await revisarEnvios();
  const diaria = Boolean(process.env.CRON_SECRET) && recibido === `Bearer ${process.env.CRON_SECRET}`;
  return Response.json({ ok: true, ...envios, ...(diaria ? { folios: await avisarFoliosBajos() } : {}) });
}

export async function GET(request: Request) {
  return ejecutar(request);
}

export async function POST(request: Request) {
  return ejecutar(request);
}
