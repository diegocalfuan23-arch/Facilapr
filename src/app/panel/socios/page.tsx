import type { Metadata } from "next";
import { requireAdmin } from "@/lib/apr-session";
import { datosSocios } from "@/lib/socios-datos";
import { rutValido } from "@/lib/formato";
import { siiHabilitado } from "@/lib/sii/seguridad";
import { SociosTabla } from "@/components/panel/socios-tabla";
import { ConsultasProvider } from "@/components/panel/consultas-provider";

export const metadata: Metadata = {
  title: "Socios",
};

export default async function SociosPage({ searchParams }: { searchParams: Promise<{ inscribir?: string | string[] }> }) {
  const { apr } = await requireAdmin();
  // Desde Accesos: abre el formulario de socio nuevo con el RUT de quien pidió entrar.
  const { inscribir } = await searchParams;
  const rutInicial = typeof inscribir === "string" && rutValido(inscribir) ? inscribir : undefined;

  const dominio = process.env.NEXT_PUBLIC_DOMINIO_RAIZ ?? "facilapr.cl";

  return (
    <ConsultasProvider>
      <SociosTabla
        socios={await datosSocios(apr)}
        comite={{ nombre: apr.nombre, slug: apr.slug }}
        urlSolicitud={apr.slug ? `https://${dominio}/${apr.slug}/cuenta/solicitar` : null}
        rutInicial={rutInicial}
        conSii={siiHabilitado(apr.slug, apr.plan)}
      />
    </ConsultasProvider>
  );
}
