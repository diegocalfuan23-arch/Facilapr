import Link from "next/link";
import { Plus_Jakarta_Sans } from "next/font/google";
import { ClipboardList, Droplets } from "lucide-react";
import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisosTransferencia, lecturas, mensajesSocio, ordenes, rutas, socios, solicitudesAcceso, solicitudesClave } from "@/lib/db/schema";
import { requireApr } from "@/lib/apr-session";
import { PanelSidebar } from "@/components/panel/panel-sidebar";
import { Notificaciones, type Pendiente } from "@/components/panel/notificaciones";
import { ultimasNotificaciones } from "@/lib/notificaciones";
import { BuscadorModulos } from "@/components/panel/buscador-modulos";
import { Logo } from "@/components/marca/logo";
import { cn } from "@/lib/utils";
import { SignOutButton } from "@/components/auth/sign-out-button";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { Recorrido } from "@/components/panel/recorrido";
import { NOMBRE_PLAN, puede, type Plan } from "@/lib/planes";
import { diasDePrueba } from "@/lib/prueba";
import { PrimerosPasosFlotante } from "@/components/panel/primeros-pasos-flotante";
import { TooltipProvider } from "@/components/ui/tooltip";

// La tipografía del panel (la de los diseños nuevos). La portada y el acceso siguen con Geist.
const fuente = Plus_Jakarta_Sans({ subsets: ["latin"] });

export default async function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, apr } = await requireApr({ tesorero: true });
  const diasPrueba = diasDePrueba(apr.pruebaHasta);
  const rol = user.rol === "OPERADOR" || user.rol === "TESORERO" || user.rol === "REVISOR" || user.rol === "SECRETARIO" ? user.rol : "ADMIN";
  const revisor = rol === "REVISOR";
  // El operador trabaja desde el teléfono en terreno: en pantalla chica el
  // marco se vuelve una app (encabezado compacto fijo, sin menú lateral); en
  // escritorio (md:) queda el panel de siempre.
  const esOperador = rol === "OPERADOR";

  // El tesorero no tiene cortes ni solicitudes: sin números en su menú.
  // Lo que espera acción: el operador, órdenes por hacer; la directiva, solicitudes por
  // resolver y evidencias por dar de alta. Si la consulta falla, simplemente no hay número.
  const insignias: Record<string, number> = {};
  if (rol !== "TESORERO" && !revisor) try {
    const [f] = await db
      .select({ n: count() })
      .from(ordenes)
      .where(
        and(
          eq(ordenes.aprId, apr.id),
          inArray(ordenes.estado, esOperador ? ["EN_TRAMITE"] : ["SOLICITADA", "POR_CONFIRMAR"])
        )
      );
    insignias[esOperador ? "/panel/ordenes" : "/panel/cortes"] = f?.n ?? 0;
  } catch {
    // Sin número en el menú.
  }

  // Rutas que propuso un operador y esperan la autorización del administrador.
  if (rol === "ADMIN") {
    try {
      const [r] = await db
        .select({ n: count() })
        .from(rutas)
        .where(and(eq(rutas.aprId, apr.id), eq(rutas.aprobada, false)));
      insignias["/panel/rutas"] = r?.n ?? 0;
    } catch {
      // Sin número en el menú.
    }
  }

  // Solicitudes que esperan a la directiva: pedidos de acceso y de clave nueva.
  if (rol === "ADMIN") {
    try {
      const [acceso] = await db
        .select({ n: count() })
        .from(solicitudesAcceso)
        .innerJoin(socios, eq(solicitudesAcceso.socioId, socios.id))
        .where(and(eq(socios.aprId, apr.id), eq(solicitudesAcceso.estado, "PENDIENTE")));
      const [clave] = await db
        .select({ n: count() })
        .from(solicitudesClave)
        .where(and(eq(solicitudesClave.aprId, apr.id), eq(solicitudesClave.estado, "PENDIENTE")));
      insignias["/panel/socios/solicitudes"] = (acceso?.n ?? 0) + (clave?.n ?? 0);
    } catch {
      // Sin número en el menú.
    }
  }

  // La campana junta lo que espera una acción, con los mismos números del menú lateral.
  const pendientes: Pendiente[] = [];
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  if ((insignias["/panel/socios/solicitudes"] ?? 0) > 0) {
    const n = insignias["/panel/socios/solicitudes"];
    pendientes.push({ id: "solicitudes", tipo: "solicitudes", titulo: plural(n, "solicitud por resolver", "solicitudes por resolver"), detalle: "Pedidos de acceso y de clave de los socios", href: "/panel/socios/solicitudes" });
  }
  if ((insignias["/panel/cortes"] ?? 0) > 0) {
    const n = insignias["/panel/cortes"];
    pendientes.push({ id: "cortes", tipo: "cortes", titulo: plural(n, "orden por resolver", "órdenes por resolver"), detalle: "Cortes y reposiciones", href: "/panel/cortes" });
  }
  if ((insignias["/panel/ordenes"] ?? 0) > 0) {
    const n = insignias["/panel/ordenes"];
    pendientes.push({ id: "ordenes", tipo: "ordenes", titulo: plural(n, "orden por hacer", "órdenes por hacer"), detalle: "Trabajos de terreno", href: "/panel/ordenes" });
  }
  if ((insignias["/panel/rutas"] ?? 0) > 0) {
    const n = insignias["/panel/rutas"];
    pendientes.push({ id: "rutas", tipo: "rutas", titulo: plural(n, "ruta por autorizar", "rutas por autorizar"), detalle: "Propuestas de un operador", href: "/panel/rutas" });
  }

  // Más cosas que esperan a la directiva, para la campana (no se muestran en el menú): lecturas por aprobar, mensajes
  // sin leer y transferencias por revisar. Si una consulta falla, simplemente no aparece.
  const extras: Pendiente[] = [];
  const cuenta = async (q: Promise<{ n: number }[]>) => {
    try {
      return (await q)[0]?.n ?? 0;
    } catch {
      return 0;
    }
  };
  if (rol === "ADMIN" || rol === "SECRETARIO") {
    const nLecturas = await cuenta(
      db.select({ n: count() }).from(lecturas).innerJoin(socios, eq(lecturas.socioId, socios.id)).where(and(eq(socios.aprId, apr.id), eq(lecturas.estado, "PENDIENTE")))
    );
    if (nLecturas > 0) extras.push({ id: "lecturas", tipo: "lecturas", titulo: `${nLecturas} ${nLecturas === 1 ? "lectura por aprobar" : "lecturas por aprobar"}`, detalle: "Cargadas desde terreno", href: "/panel/lecturas" });
    if (puede(apr.plan as Plan, "chat")) {
      const nMensajes = await cuenta(
        db.select({ n: count() }).from(mensajesSocio).innerJoin(socios, eq(mensajesSocio.socioId, socios.id)).where(and(eq(socios.aprId, apr.id), eq(mensajesSocio.remitente, "SOCIO"), eq(mensajesSocio.leidoPorDirectiva, false)))
      );
      if (nMensajes > 0) extras.push({ id: "mensajes", tipo: "mensajes", titulo: `${nMensajes} ${nMensajes === 1 ? "mensaje nuevo" : "mensajes nuevos"}`, detalle: "De socios, sin leer", href: "/panel/conversaciones" });
    }
  }
  if (rol === "ADMIN" || rol === "SECRETARIO" || rol === "TESORERO") {
    const nTransf = await cuenta(db.select({ n: count() }).from(avisosTransferencia).where(and(eq(avisosTransferencia.aprId, apr.id), eq(avisosTransferencia.estado, "PENDIENTE"))));
    if (nTransf > 0) extras.push({ id: "transferencias", tipo: "transferencias", titulo: `${nTransf} ${nTransf === 1 ? "transferencia por revisar" : "transferencias por revisar"}`, detalle: "Comprobantes que enviaron los socios", href: "/panel/pagos" });
  }
  pendientes.push(...extras);

  // Lo que ya pasó (un pago en línea…), con si esta persona ya lo vio. Lo ven quienes trabajan con los pagos.
  const verEventos = rol === "ADMIN" || rol === "TESORERO" || rol === "SECRETARIO";
  const eventos = verEventos ? await ultimasNotificaciones(apr.id, user.id) : [];

  return (
    <TooltipProvider>
      {/* Cambia la fuente de todo el panel, también la de los diálogos, que se dibujan fuera de él. Se quita sola al salir del panel. */}
      <style>{`html:root{--font-sans:${fuente.style.fontFamily},system-ui,sans-serif}`}</style>
      {/* El revisor de cuentas solo mira: se esconden los botones de crear, editar y borrar (también en los
          diálogos, que se dibujan fuera del panel). El servidor igual rechaza cualquier cambio suyo. */}
      {revisor && (
        <style>{`body button:has(>[class*="lucide-plus"]),body button:has(>[class*="lucide-pencil"]),body button:has(>[class*="lucide-pen"]),body button:has(>[class*="lucide-square-pen"]),body button:has(>[class*="lucide-trash"]),body a:has(>[class*="lucide-plus"]),body a[href$="/nueva"],body [data-solo-edicion]{display:none!important}`}</style>
      )}
      <SidebarProvider>
        <PanelSidebar
          apr={apr.nombre}
          comuna={apr.comuna}
          rol={rol}
          insignias={insignias}
          plan={NOMBRE_PLAN[apr.plan as Plan]}
          usuario={{ nombre: user.name, correo: user.email }}
          chat={puede(apr.plan as Plan, "chat")}
          conFinanzas={puede(apr.plan as Plan, "finanzas")}
          conRrhh={puede(apr.plan as Plan, "personal")}
          conOperacion={puede(apr.plan as Plan, "incidentes")}
          conSubsidios={apr.usaSubsidios}
        />
        <Recorrido usuarioId={user.id} automatico={rol === "ADMIN"} />
        {rol === "ADMIN" && <PrimerosPasosFlotante />}

        {/* El gradiente va en el contenedor, no en el área de contenido: así
            cubre también el header. Centrado en 50% 50% para que el velo quede
            al medio de la pantalla y se desvanezca hacia los bordes. */}
        <SidebarInset className="min-w-0 max-w-full overflow-x-clip bg-[radial-gradient(90%_70%_at_50%_50%,color-mix(in_oklch,var(--primary),transparent_90%),transparent_75%)]">
          <header
            className={cn(
              "flex h-14 shrink-0 items-center gap-2 px-4 md:h-[68px] md:gap-3 md:px-6",
              esOperador &&
                "sticky top-0 z-30 border-b border-border/60 bg-background/90 backdrop-blur md:static md:border-b-0 md:bg-transparent md:backdrop-blur-none"
            )}
          >
            {esOperador && (
              <div className="flex min-w-0 flex-1 items-center gap-3 md:hidden">
                <Logo className="size-8" />
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="truncate text-[0.95rem] font-semibold">
                    {apr.nombre}
                  </div>
                  <div className="text-[0.75rem] text-muted-foreground">
                    Operador de terreno
                  </div>
                </div>
                <Link
                  href="/panel/lecturas"
                  aria-label="Lecturas"
                  className="flex size-10 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                >
                  <Droplets className="size-5" />
                </Link>
                <Link
                  href="/panel/ordenes"
                  aria-label="Órdenes de terreno"
                  className="flex size-10 items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-foreground"
                >
                  <ClipboardList className="size-5" />
                </Link>
                <SignOutButton compacto />
              </div>
            )}

            <div
              className={cn(
                "flex min-w-0 flex-1 items-center gap-2",
                esOperador && "hidden md:flex"
              )}
            >
              <SidebarTrigger className="-ml-1" />
              <span className="truncate text-[15.5px] font-semibold text-[#1f1d33]">{apr.nombre}</span>
              {/* Mientras dura la prueba gratuita, los días que quedan van siempre a la vista. */}
              {rol === "ADMIN" && diasPrueba > 0 && (
                <Link
                  href="/panel/plan"
                  title="Prueba gratuita con todas las funciones. Toca para ver los planes."
                  className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[0.75rem] font-semibold whitespace-nowrap text-primary hover:bg-primary/15"
                >
                  Prueba · {diasPrueba} {diasPrueba === 1 ? "día" : "días"}
                </Link>
              )}
            </div>

            {/* El buscador de módulos va desde el plan Estándar. */}
            {rol === "ADMIN" && puede(apr.plan as Plan, "buscador") && (
              <BuscadorModulos
                rol={rol}
                chat={puede(apr.plan as Plan, "chat")}
                conFinanzas={puede(apr.plan as Plan, "finanzas")}
                conRrhh={puede(apr.plan as Plan, "personal")}
                conOperacion={puede(apr.plan as Plan, "incidentes")}
                conSubsidios={apr.usaSubsidios}
              />
            )}
            {rol !== "REVISOR" && <div className={cn(esOperador && "hidden md:block")}><Notificaciones pendientes={pendientes} eventos={eventos} /></div>}
          </header>

          <div
            className={cn(
              "flex w-full min-w-0 max-w-full flex-1 flex-col gap-5 p-4 pb-28 sm:p-6",
              esOperador && "p-4 pb-28 md:p-6"
            )}
          >
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
