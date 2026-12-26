"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { ClipboardList, FileText, Home, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { clave: "resumen", sufijo: "", texto: "Inicio", Icono: Home },
  { clave: "boletas", sufijo: "/boletas", texto: "Boletas", Icono: FileText },
  { clave: "pagos", sufijo: "/pagos", texto: "Pagos", Icono: Wallet },
  { clave: "solicitudes", sufijo: "/solicitudes", texto: "Órdenes", Icono: ClipboardList },
] as const;

/**
 * Menú del portal: cada ítem es una pantalla. En escritorio va en vertical dentro del menú lateral; en el celular, como
 * barra de pestañas abajo. La pantalla activa se reconoce por el final de la dirección, que es igual con o sin subdominio
 * (/cuenta/boletas o /quema/cuenta/boletas).
 */
const CLAVE_VISTO = "facilapr-solicitudes-vistas";
const EVENTO_VISTO = "facilapr-solicitudes-vistas-cambio";

/** Cuándo el socio miró por última vez sus solicitudes. Vive en este navegador: no hace falta guardarlo en la base. */
function useVisto() {
  return useSyncExternalStore(
    (avisar) => {
      window.addEventListener("storage", avisar);
      window.addEventListener(EVENTO_VISTO, avisar);
      return () => {
        window.removeEventListener("storage", avisar);
        window.removeEventListener(EVENTO_VISTO, avisar);
      };
    },
    () => {
      try {
        return localStorage.getItem(CLAVE_VISTO) ?? "";
      } catch {
        return "";
      }
    },
    () => ""
  );
}

export function PortalNav({
  base,
  variante = "lateral",
  novedad = null,
  abiertas = 0,
}: {
  base: string;
  variante?: "lateral" | "inferior";
  /** Cuándo cambió por última vez algo en sus solicitudes (ISO); null si no hay. */
  novedad?: string | null;
  /** Cuántas órdenes tiene en curso. */
  abiertas?: number;
}) {
  const visto = useVisto();
  const ruta = usePathname().replace(/\/+$/, "");
  const activa = ruta.endsWith("/boletas") ? "boletas" : ruta.endsWith("/pagos") ? "pagos" : ruta.endsWith("/solicitudes") ? "solicitudes" : "resumen";

  // Al abrir Solicitudes se marca todo como visto; en las demás pantallas, un punto avisa de lo nuevo.
  const hayNovedad = Boolean(novedad) && activa !== "solicitudes" && (visto === "" || novedad! > visto);
  useEffect(() => {
    if (activa !== "solicitudes" || !novedad || visto >= novedad) return;
    try {
      localStorage.setItem(CLAVE_VISTO, novedad);
      window.dispatchEvent(new Event(EVENTO_VISTO));
    } catch {
      // Sin almacenamiento, el punto seguirá apareciendo.
    }
  }, [activa, novedad, visto]);

  if (variante === "inferior") {
    return (
      <nav aria-label="Secciones" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-[#e8e7ef] bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {ITEMS.map(({ clave, sufijo, texto, Icono }) => {
          const on = activa === clave;
          return (
            <Link
              key={clave}
              href={`${base}${sufijo}`}
              aria-current={on ? "page" : undefined}
              className={cn("relative flex h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold no-underline outline-none focus-visible:bg-[#f6f5fe]", on ? "text-primary" : "text-[#8c89a3]")}
            >
              {on && <span aria-hidden className="absolute inset-x-6 top-0 h-0.5 rounded-b-full bg-primary" />}
              <span className="relative">
                <Icono className="size-[19px]" strokeWidth={on ? 2.2 : 1.9} aria-hidden />
                {clave === "solicitudes" && hayNovedad && <span role="img" aria-label="Hay novedades" className="absolute -top-1 -right-1.5 size-2 rounded-full bg-primary ring-2 ring-white" />}
              </span>
              {texto}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav aria-label="Secciones" className="mt-3 grid gap-0.5 px-3">
      {ITEMS.map(({ clave, sufijo, texto, Icono }) => {
        const on = activa === clave;
        return (
          <Link
            key={clave}
            href={`${base}${sufijo}`}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] no-underline outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/40",
              on ? "bg-[#f2f0fd] font-semibold text-primary" : "font-medium text-[#55526f] hover:bg-[#f6f6f9] hover:text-[#17152b]"
            )}
          >
            <Icono className="size-[17px]" strokeWidth={on ? 2.2 : 1.9} aria-hidden />
            {texto}
            {clave === "solicitudes" && (abiertas > 0 || hayNovedad) && (
              // Se llena de color cuando el comité movió algo que el socio no ha visto.
              <span aria-label={`${abiertas} en curso${hayNovedad ? ", hay novedades" : ""}`} className={cn("ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums", hayNovedad ? "bg-primary text-white" : "bg-[#ece8fd] text-primary")}>
                {abiertas || "•"}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
