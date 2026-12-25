import type { Metadata } from "next";
import { requireAdmin } from "@/lib/apr-session";
import { AccesosPanel } from "@/components/panel/accesos-panel";
import { ConsultasProvider } from "@/components/panel/consultas-provider";
import { listarSolicitudes } from "@/lib/solicitudes-socios";

export const metadata: Metadata = {
  title: "Accesos",
};

export default async function SolicitudesPage() {
  const { apr } = await requireAdmin();

  const datos = await listarSolicitudes(apr.id);

  return (
    <ConsultasProvider>
      <AccesosPanel inicial={datos} comite={{ nombre: apr.nombre }} sinCorreo={!apr.email?.trim()} />
    </ConsultasProvider>
  );
}
