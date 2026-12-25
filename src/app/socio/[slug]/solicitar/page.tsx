import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SolicitarAccesoForm } from "@/components/socio/solicitar-acceso-form";
import { basePortal } from "@/lib/portal-socio";
import { comitePortal } from "@/lib/comite-portal";
import { MarcoAcceso } from "@/components/socio/acceso/marco";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { robots: { index: false, follow: false }, title: `Crear acceso — ${slug}` };
}

export default async function SolicitarAccesoPage({ params }: Props) {
  const { slug } = await params;
  const base = await basePortal(slug);

  const apr = await comitePortal(slug);
  if (!apr) notFound();

  return (
    <MarcoAcceso comite={apr} slug={slug}>
      <SolicitarAccesoForm slug={slug} base={base} comite={apr.nombre} />
    </MarcoAcceso>
  );
}
