import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { socios } from "@/lib/db/schema";
import { EntrarSocioForm } from "@/components/socio/entrar-form";
import { basePortal } from "@/lib/portal-socio";
import { comitePortal } from "@/lib/comite-portal";
import { MarcoAcceso } from "@/components/socio/acceso/marco";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { robots: { index: false, follow: false }, title: `Mi cuenta — ${slug}` };
}

export default async function EntrarSocioPage({ params }: Props) {
  const { slug } = await params;
  const base = await basePortal(slug);

  const apr = await comitePortal(slug);
  if (!apr) notFound();

  // La PWA abre siempre en /socio/entrar: con sesión activa el socio debe caer
  // directo en su cuenta, no volver a escribir RUT y clave.
  const session = await auth.api.getSession({ headers: await headers() });
  if (session?.user.rol === "SOCIO") {
    const socio = await db.query.socios.findFirst({
      where: eq(socios.userId, session.user.id),
      with: { apr: { columns: { slug: true } } },
    });
    if (socio?.apr.slug === slug) redirect(base);
  }

  return (
    <MarcoAcceso comite={apr} slug={slug}>
      <EntrarSocioForm slug={slug} base={base} />
    </MarcoAcceso>
  );
}
