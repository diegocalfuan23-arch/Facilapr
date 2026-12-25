import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { socios } from "@/lib/db/schema";
import { leerInvitacionSocio } from "@/lib/invitacion-socio";
import { basePortal } from "@/lib/portal-socio";
import { comitePortal } from "@/lib/comite-portal";
import { EnlaceNoValido } from "@/components/socio/acceso/enlace-no-valido";
import { Titulo } from "@/components/socio/acceso/piezas";
import { MarcoAcceso } from "@/components/socio/acceso/marco";
import { AceptarInvitacionForm } from "@/components/socio/aceptar-invitacion-form";

type Props = { params: Promise<{ slug: string; codigo: string }> };

export const metadata: Metadata = {
  title: "Crea tu clave",
  robots: { index: false, follow: false },
};

export default async function InvitacionSocioPage({ params }: Props) {
  const { slug, codigo } = await params;
  const base = await basePortal(slug);

  const apr = await comitePortal(slug);
  if (!apr) notFound();

  const socioId = leerInvitacionSocio(codigo);
  const socio = socioId
    ? await db.query.socios.findFirst({
        where: and(eq(socios.id, socioId), eq(socios.aprId, apr.id)),
        columns: { nombre: true, rut: true, aprId: true, userId: true },
      })
    : null;

  if (!socio) {
    return (
      <MarcoAcceso comite={apr} slug={slug}>
        <EnlaceNoValido base={base} texto="Venció o no es válido. Pídele a tu comité que te mande uno nuevo." />
      </MarcoAcceso>
    );
  }

  // Una persona con varios arranques comparte una sola cuenta (por su RUT).
  const conCuenta =
    socio.userId ||
    (socio.rut &&
      (await db.query.socios.findFirst({
        where: and(
          eq(socios.aprId, socio.aprId),
          eq(socios.rut, socio.rut),
          isNotNull(socios.userId)
        ),
        columns: { id: true },
      })));
  if (conCuenta) {
    return (
      <MarcoAcceso comite={apr} slug={slug}>
        <EnlaceNoValido base={base} texto="Tu cuenta ya está creada. Entra con tu RUT y tu clave; si la olvidaste, pídele a tu comité que te la restablezca." />
      </MarcoAcceso>
    );
  }

  const primerNombre = socio.nombre.trim().split(/\s+/)[0];

  return (
    <MarcoAcceso comite={apr} slug={slug}>
      <Titulo titulo={`Hola, ${primerNombre}`} texto="Elige una clave. Después entrarás con tu RUT y esta clave." />
      <AceptarInvitacionForm slug={slug} codigo={codigo} base={base} />
    </MarcoAcceso>
  );
}
