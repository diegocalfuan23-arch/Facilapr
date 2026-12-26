import { avisarFoliosBajos } from "@/lib/sii/aviso-folios";

export const maxDuration = 300;

/** Avisa por correo a los comités con pocos folios. Una vez al día: el aviso se repite en cada llamada. */
export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return Response.json({ error: "Proceso no configurado." }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secreto}`) return Response.json({ error: "No autorizado." }, { status: 401 });
  return Response.json({ ok: true, ...(await avisarFoliosBajos()) });
}
