import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { huellaDeClave, leerRestablecerClave } from "@/lib/invitacion-socio";
import { cuentaDeSocio } from "@/lib/socios-acceso";
import { basePortal } from "@/lib/portal-socio";
import { comitePortal } from "@/lib/comite-portal";
import { EnlaceNoValido } from "@/components/socio/acceso/enlace-no-valido";
import { Titulo } from "@/components/socio/acceso/piezas";
import { MarcoAcceso } from "@/components/socio/acceso/marco";
import { AceptarInvitacionForm } from "@/components/socio/aceptar-invitacion-form";

type Props = { params: Promise<{ slug: string; codigo: string }> };

export const metadata: Metadata = {
  title: "Elige tu clave nueva",
  robots: { index: false, follow: false },
};

/** El socio abre el enlace que le mandó su comité y elige una clave nueva. */
export default async function RestablecerClavePage({ params }: Props) {
  const { slug, codigo } = await params;
  const base = await basePortal(slug);

  const apr = await comitePortal(slug);
  if (!apr) notFound();

  const dato = leerRestablecerClave(codigo);
  const cuenta = dato ? await cuentaDeSocio(dato.socioId, apr.id) : null;
  const vigente = Boolean(dato && cuenta && huellaDeClave(cuenta.claveHash) === dato.huella);

  if (!cuenta || !vigente) {
    return (
      <MarcoAcceso comite={apr} slug={slug}>
        <EnlaceNoValido base={base} texto="Venció o ya lo usaste. Si todavía necesitas cambiar tu clave, pídele a tu comité uno nuevo." />
      </MarcoAcceso>
    );
  }

  const primerNombre = cuenta.socio.nombre.trim().split(/\s+/)[0];

  return (
    <MarcoAcceso comite={apr} slug={slug}>
      <Titulo titulo={`Hola, ${primerNombre}`} texto="Elige una clave nueva para tu cuenta." />
      <AceptarInvitacionForm slug={slug} codigo={codigo} base={base} modo="restablecer" />
    </MarcoAcceso>
  );
}
