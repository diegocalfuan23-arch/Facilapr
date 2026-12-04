import { redirect } from "next/navigation";

type Props = { params: Promise<{ periodo: string }> };

/** El talonario ahora es un PDF con la hoja de cada socio; los enlaces viejos llegan ahí. */
export default async function RecibosPeriodoPage({ params }: Props) {
  const { periodo } = await params;
  redirect(`/recibos/periodo/${encodeURIComponent(periodo)}/pdf`);
}
