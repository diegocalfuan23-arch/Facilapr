import type { Metadata } from "next";
import Link from "next/link";
import { Bell } from "lucide-react";
import { requireApr } from "@/lib/apr-session";
import { datosCampana, type Rol } from "@/lib/campana";
import { ultimasNotificaciones } from "@/lib/notificaciones";

export const metadata: Metadata = { title: "Notificaciones" };

const FECHA = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago" });

export default async function NotificacionesPage() {
  const { user, apr } = await requireApr({ tesorero: true });
  const rol: Rol = user.rol === "OPERADOR" || user.rol === "TESORERO" || user.rol === "REVISOR" || user.rol === "SECRETARIO" ? user.rol : "ADMIN";
  const { pendientes } = await datosCampana({ apr, rol, userId: user.id });
  const verEventos = rol === "ADMIN" || rol === "TESORERO" || rol === "SECRETARIO";
  const eventos = verEventos ? await ultimasNotificaciones(apr.id, user.id, 100) : [];

  const filas = [
    ...pendientes.map((p) => ({ id: `p:${p.id}`, titulo: p.titulo, detalle: p.detalle, href: p.href, cuando: (p.cuando ?? null) as number | null })),
    ...eventos.map((e) => ({ id: e.id, titulo: e.titulo, detalle: e.detalle ?? "", href: e.href, cuando: e.cuando as number | null })),
  ];

  return (
    <div className="mx-auto w-full max-w-[720px]">
      <h1 className="text-[24px] font-bold tracking-[-0.02em] text-[#1f1d33]">Notificaciones</h1>
      <ul className="mt-4 divide-y divide-[#f0eef8] rounded-[20px] border border-[#ebe9f5] bg-white p-1.5 shadow-[0_1px_2px_rgb(29_15_134/0.04)]">
        {filas.length === 0 && (
          <li className="flex flex-col items-center gap-2 px-4 py-14 text-center text-[13.5px] text-[#8f8bab]">
            <Bell className="size-6" />
            Estás al día.
          </li>
        )}
        {filas.map((f) => {
          const contenido = (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold text-[#1f1d33]">{f.titulo}</span>
                {f.detalle && <span className="block truncate text-[12.5px] text-[#8f8bab]">{f.detalle}</span>}
              </span>
              {f.cuando && <span className="flex-none text-[12px] text-[#a19eba] tabular-nums">{FECHA.format(new Date(f.cuando))}</span>}
            </>
          );
          const clase = "flex items-center gap-3 rounded-xl px-3 py-3 no-underline transition-colors";
          return (
            <li key={f.id}>
              {f.href ? (
                <Link href={f.href} className={`${clase} hover:bg-[#f6f5fc]`}>
                  {contenido}
                </Link>
              ) : (
                <div className={clase}>{contenido}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
