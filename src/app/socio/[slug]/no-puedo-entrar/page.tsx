import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NoPuedoEntrarForm } from "@/components/socio/no-puedo-entrar-form";
import { basePortal } from "@/lib/portal-socio";
import { comitePortal } from "@/lib/comite-portal";
import { MarcoAcceso } from "@/components/socio/acceso/marco";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { robots: { index: false, follow: false }, title: `No puedo entrar — ${slug}` };
}

export default async function NoPuedoEntrarPage({ params }: Props) {
  const { slug } = await params;
  const base = await basePortal(slug);

  const apr = await comitePortal(slug);
  if (!apr) notFound();

  return (
    <MarcoAcceso comite={apr} slug={slug}>
      <NoPuedoEntrarForm slug={slug} base={base} comite={apr.nombre} />
    </MarcoAcceso>
  );
}
