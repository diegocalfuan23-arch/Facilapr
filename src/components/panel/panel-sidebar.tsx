"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronsUpDown, CreditCard, LayoutDashboard, LogOut, UserRound } from "lucide-react";
import { gruposDelMenu, type Enlace, type RolMenu } from "@/lib/menu-panel";
import { Logo } from "@/components/marca/logo";
import { cerrarSesionPanel } from "@/components/auth/sign-out-button";
import { iniciales } from "@/lib/formato";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/**
 * Marca el ítem apenas se hace clic, sin esperar a que termine la navegación.
 *
 * `usePathname()` solo cambia cuando la página nueva ya respondió, y las del
 * panel consultan la base: durante esa espera el ítem clickeado seguía
 * apagado y el anterior encendido. `useLinkStatus` expone que la navegación
 * está en curso, así que lo pintamos de inmediato.
 */
function EnlaceMenu({
  label,
  icon: Icon,
  activo,
}: Omit<Enlace, "href"> & { activo: boolean }) {
  const { pending } = useLinkStatus();

  return (
    <SidebarMenuButton
      isActive={activo || pending}
      tooltip={label}
      className="hover:bg-muted hover:text-foreground data-active:hover:bg-sidebar-accent data-active:hover:text-sidebar-accent-foreground"
    >
      <Icon />
      <span>{label}</span>
    </SidebarMenuButton>
  );
}

/**
 * El componente base usa `sidebar-accent` tanto para hover como para el ítem
 * activo. Como el activo va en índigo, dejamos el hover en un gris neutro
 * para que pasar el mouse no se confunda con estar seleccionado.
 */
function GrupoEnlaces({
  titulo,
  icono: IconoGrupo,
  enlaces,
  pathname,
  insignias = {},
}: {
  titulo: string;
  icono: typeof LayoutDashboard;
  enlaces: Enlace[];
  pathname: string;
  /** Cuántas cosas esperan en cada pantalla (por dirección): se ven como un número al lado. */
  insignias?: Record<string, number>;
}) {
  const { state, isMobile } = useSidebar();

  // Colapsado, el menú muestra un solo ícono por grupo (Gestión, Atención) y
  // sus enlaces salen en un menú al lado. Así la barra angosta no se llena de
  // íconos sueltos.
  if (state === "collapsed" && !isMobile) {
    const algunoActivo = enlaces.some((e) => e.href === pathname);
    return (
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarMenuItem>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <SidebarMenuButton
                      isActive={algunoActivo}
                      aria-label={titulo}
                      className="hover:bg-muted hover:text-foreground data-active:hover:bg-sidebar-accent data-active:hover:text-sidebar-accent-foreground"
                    />
                  }
                >
                  <IconoGrupo />
                  <span>{titulo}</span>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="right" align="start" className="w-52">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>{titulo}</DropdownMenuLabel>
                    {enlaces.map((e) => (
                      <DropdownMenuItem
                        key={e.href}
                        render={<Link href={e.href} />}
                        className={pathname === e.href ? "bg-muted font-medium" : undefined}
                      >
                        <e.icon />
                        {e.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  }

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{titulo}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {enlaces.map((enlace) => (
            <SidebarMenuItem key={enlace.href} data-tour={enlace.href}>
              {/* useLinkStatus solo funciona dentro de un <Link>. */}
              <Link href={enlace.href}>
                <EnlaceMenu {...enlace} activo={pathname === enlace.href} />
              </Link>
              {(insignias[enlace.href] ?? 0) > 0 && (
                <SidebarMenuBadge className="top-1/2 -translate-y-1/2 bg-primary text-primary-foreground">
                  {insignias[enlace.href]}
                </SidebarMenuBadge>
              )}
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/**
 * Tarjeta del comité al pie del menú: al tocarla se abre lo de la cuenta (plan,
 * configuración, ayuda y cerrar sesión). Colapsado el menú, queda solo el avatar.
 */
function TarjetaComite({
  apr,
  comuna,
  plan,
  usuario,
  rol,
}: {
  apr: string;
  comuna: string;
  plan: string;
  usuario: { nombre: string; correo: string };
  rol: RolMenu;
}) {
  const router = useRouter();
  const { isMobile } = useSidebar();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                aria-label="Menú del comité"
                className="text-foreground hover:bg-muted hover:text-foreground data-open:bg-muted data-open:text-foreground data-open:hover:bg-muted data-open:hover:text-foreground data-popup-open:bg-muted data-popup-open:text-foreground"
              />
            }
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-[0.72rem] font-semibold text-primary">
              {iniciales(apr)}
            </span>
            <span className="grid min-w-0 flex-1 text-left text-xs leading-tight">
              <span className="truncate font-medium">{apr}</span>
              <span className="truncate text-muted-foreground">
                {rol === "ADMIN" ? `Plan ${plan}` : comuna}
              </span>
            </span>
            <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
          </DropdownMenuTrigger>

          <DropdownMenuContent
            side={isMobile ? "bottom" : "right"}
            align="end"
            className="w-60"
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
                <span className="truncate text-[0.85rem] font-medium text-foreground">
                  {usuario.nombre}
                </span>
                <span className="truncate text-[0.75rem] font-normal text-muted-foreground">
                  {usuario.correo}
                </span>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />

            <DropdownMenuGroup>
              <DropdownMenuItem render={<Link href="/panel/perfil" />}>
                <UserRound />
                Mi perfil
              </DropdownMenuItem>
              {rol === "ADMIN" && (
                <DropdownMenuItem render={<Link href="/panel/plan" />}>
                  <CreditCard />
                  Mi plan
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
            </DropdownMenuGroup>

            <DropdownMenuItem
              variant="destructive"
              onClick={() => cerrarSesionPanel(router)}
            >
              <LogOut />
              Cerrar sesión
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

export function PanelSidebar({
  apr,
  comuna,
  rol,
  plan,
  usuario,
  insignias,
  chat = false,
  conFinanzas = false,
  conRrhh = false,
  conOperacion = false,
  conSubsidios = true,
}: {
  apr: string;
  comuna: string;
  rol: RolMenu;
  /** Nombre comercial del plan (Pequeño, Estándar, Grande). */
  plan: string;
  usuario: { nombre: string; correo: string };
  insignias?: Record<string, number>;
  /** El plan incluye el chat en tiempo real: sin él, Conversaciones no aparece. */
  chat?: boolean;
  /** El plan incluye Finanzas (Estándar y Grande): aparece su grupo y Pagos se muda a él. */
  conFinanzas?: boolean;
  /** El plan incluye RR.HH. (Grande). */
  conRrhh?: boolean;
  /** El plan incluye Operación: incidentes y activos fijos (Grande). Sin él, Labores va en Gestión. */
  conOperacion?: boolean;
  /** El comité trabaja con subsidios (Configuración). */
  conSubsidios?: boolean;
}) {
  const pathname = usePathname();
  const inicio = rol === "ADMIN" || rol === "SECRETARIO" ? "/panel" : rol === "TESORERO" || rol === "REVISOR" ? "/panel/caja" : "/panel/lecturas";

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      {/* Un enlace simple en vez de SidebarMenuButton: ese componente alinea
          su contenido a la izquierda y no deja centrar la marca. */}
      <SidebarHeader className="py-4">
        <Link
          href={inicio}
          aria-label="Ir al inicio"
          className="flex justify-center transition-opacity hover:opacity-80"
        >
          {/* Al colapsar el sidebar el ancho se reduce, así que el logo baja
              de tamaño para no tocar los bordes. */}
          <Logo className="size-12 group-data-[collapsible=icon]:size-8" />
        </Link>
        {/* El plan, centrado bajo la marca. Colapsado no cabe, así que se oculta. */}
        {rol === "ADMIN" && (
          <Link
            href="/panel/plan"
            title="Ver mi plan"
            className="mx-auto rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground group-data-[collapsible=icon]:hidden"
          >
            Plan {plan}
          </Link>
        )}
      </SidebarHeader>

      <SidebarContent>
        {gruposDelMenu({ rol, chat, conFinanzas, conRrhh, conOperacion, conSubsidios }).map((g) => (
          <GrupoEnlaces
            key={g.titulo}
            titulo={g.titulo}
            icono={g.icono}
            enlaces={g.enlaces}
            pathname={pathname}
            // Atención nunca ha mostrado números: se mantiene así.
            insignias={g.titulo === "Atención" ? undefined : insignias}
          />
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <TarjetaComite apr={apr} comuna={comuna} plan={plan} usuario={usuario} rol={rol} />
      </SidebarFooter>

      {/* Por fuera del borde: centrada en él, tapaba la barra de desplazamiento del sidebar y no dejaba agarrarla. */}
      <SidebarRail className="ltr:translate-x-0" />
    </Sidebar>
  );
}
