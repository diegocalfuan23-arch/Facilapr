import type { Metadata } from "next";
import { CentroNotificaciones } from "@/components/panel/notificaciones-centro/centro";
import { requireApr } from "@/lib/apr-session";

export const metadata: Metadata = { title: "Notificaciones" };

export default async function NotificacionesPage() {
  const { user } = await requireApr({ tesorero: true, secretario: true });
  return <CentroNotificaciones correo={user.email} />;
}
