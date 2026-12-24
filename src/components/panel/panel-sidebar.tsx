"use client";

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronRight, ChevronsUpDown, CreditCard, Gem, LayoutDashboard, LogOut, Pin, PinOff, UserRound } from "lucide-react";
import { gruposDelMenu, type Enlace, type RolMenu } from "@/lib/menu-panel";
import { cerrarSesionPanel } from "@/components/auth/sign-out-button";
import { Logo } from "@/components/marca/logo";
import { iniciales } from "@/lib/formato";
import { cn } from "@/lib/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Índigo → azul de la marca, para el avatar del comité. */
const DEGRADADO = "linear-gradient(90deg,#22078F 0%,#3A0CE3 38%,#2B5BF5 78%,#3B82F6 100%)";
const SOMBRA_MENU = "shadow-[0_1px_2px_rgb(29_15_134/0.06),0_18px_40px_-14px_rgb(29_15_134/0.3)]";

/** Guarda una preferencia del usuario en este navegador (sin tocar el servidor): arranca en `inicial` y se lee ya en el cliente. */
function usePreferencia<T>(clave: string) {
  const suscribir = useCallback(
    (aviso: () => void) => {
      const alCambiar = (e: Event) => {
        if (e.type === "storage" && (e as StorageEvent).key !== clave) return;
        aviso();
      };
      window.addEventListener("storage", alCambiar);
      window.addEventListener(`pref:${clave}`, alCambiar);
      return () => {
        window.removeEventListener("storage", alCambiar);
        window.removeEventListener(`pref:${clave}`, alCambiar);
      };
    },
    [clave]
  );
  const crudo = useSyncExternalStore(
    suscribir,
    () => {
      try {
        return localStorage.getItem(clave);
      } catch {
        return null;
      }
    },
    () => null
  );
  const valor = useMemo<T | null>(() => {
    try {
      return crudo ? (JSON.parse(crudo) as T) : null;
    } catch {
      return null;
    }
  }, [crudo]);
  const guardar = useCallback(
    (nuevo: T) => {
      try {
        localStorage.setItem(clave, JSON.stringify(nuevo));
      } catch {}
      window.dispatchEvent(new Event(`pref:${clave}`));
    },
    [clave]
  );
  return [valor, guardar] as const;
}

const FIJADOS_INICIALES = ["/panel", "/panel/socios", "/panel/boletas", "/panel/pagos"];
const MAXIMO_FIJADOS = 6;

/**
 * Marca el ítem apenas se hace clic, sin esperar a que termine la navegación.
 *
 * `usePathname()` solo cambia cuando la página nueva ya respondió, y las del
 * panel consultan la base: durante esa espera el ítem clickeado seguía
 * apagado y el anterior encendido. `useLinkStatus` expone que la navegación
 * está en curso, así que lo pintamos de inmediato.
 */
function EnlaceMenu({ label, icon: Icon, activo, conAccion }: Omit<Enlace, "href"> & { activo: boolean; conAccion: boolean }) {
  const { pending } = useLinkStatus();

  return (
    // Un span y no un botón: va dentro de un <Link>, y useLinkStatus solo funciona ahí dentro.
    <SidebarMenuButton render={<span />} isActive={activo || pending} tooltip={label} className={cn(conAccion && "pr-9")}>
      <Icon />
      <span>{label}</span>
    </SidebarMenuButton>
  );
}

function Item({
  enlace,
  pathname,
  insignia = 0,
  accion,
}: {
  enlace: Enlace;
  pathname: string;
  /** Cuántas cosas esperan en esta pantalla. */
  insignia?: number;
  accion?: React.ReactNode;
}) {
  return (
    <SidebarMenuItem data-tour={enlace.href}>
      <Link href={enlace.href} className="block rounded-[10px] outline-none">
        <EnlaceMenu label={enlace.label} icon={enlace.icon} activo={pathname === enlace.href} conAccion={insignia > 0 || Boolean(accion)} />
      </Link>
      {insignia > 0 && <SidebarMenuBadge className={cn(accion && "group-hover/menu-item:opacity-0")}>{insignia}</SidebarMenuBadge>}
      {accion}
    </SidebarMenuItem>
  );
}

/** Modo compacto: un ícono por grupo; al pasar el mouse muestra sus páginas. */
function GrupoFlotante({ titulo, icono: IconoGrupo, enlaces, pathname, insignias }: { titulo: string; icono: typeof LayoutDashboard; enlaces: Enlace[]; pathname: string; insignias: Record<string, number> }) {
  const pendientes = enlaces.reduce((s, e) => s + (insignias[e.href] ?? 0), 0);
  return (
    <SidebarMenuItem>
      <Popover>
        <PopoverTrigger openOnHover delay={60} closeDelay={140} render={<SidebarMenuButton isActive={enlaces.some((e) => e.href === pathname)} aria-label={titulo} />}>
          <IconoGrupo />
          <span>{titulo}</span>
        </PopoverTrigger>
        {pendientes > 0 && <SidebarMenuBadge>{pendientes}</SidebarMenuBadge>}
        <PopoverContent side="right" align="start" sideOffset={14} className={cn("w-60 rounded-[14px] border-0 p-1.5 ring-[#ebe9f5]", SOMBRA_MENU)}>
          <p className="flex items-center gap-2 px-2.5 pt-1.5 pb-1.5 text-[12px] font-semibold text-[#8f8bab]">
            <IconoGrupo className="size-3.5" />
            {titulo}
          </p>
          <ul className="grid gap-px">
            {enlaces.map((e) => {
              const activo = e.href === pathname;
              const n = insignias[e.href] ?? 0;
              return (
                <li key={e.href}>
                  <Link
                    href={e.href}
                    aria-current={activo ? "page" : undefined}
                    className={cn(
                      "flex h-9 items-center gap-2.5 rounded-[9px] px-2.5 text-[13.5px] font-medium text-[#45415f] no-underline transition-colors outline-none hover:bg-[#f5f4fb] hover:text-[#1f1d33] focus-visible:bg-[#f5f4fb] [&>svg]:size-4 [&>svg]:stroke-[1.75] [&>svg]:text-[#9a97b5]",
                      activo && "bg-[#f1eefe] font-semibold text-primary hover:bg-[#f1eefe] hover:text-primary [&>svg]:text-primary"
                    )}
                  >
                    <e.icon />
                    {e.label}
                    {n > 0 && <span className="ml-auto grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#ebe7ff] px-1.5 text-[10.5px] font-bold text-primary tabular-nums">{n}</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </PopoverContent>
      </Popover>
    </SidebarMenuItem>
  );
}

/** Un grupo del menú que se pliega; el de la página actual siempre se abre. */
function GrupoPlegable({
  titulo,
  enlaces,
  pathname,
  insignias,
  abierto,
  onAbrir,
  fijados,
  onFijar,
}: {
  titulo: string;
  enlaces: Enlace[];
  pathname: string;
  insignias: Record<string, number>;
  abierto: boolean;
  onAbrir: (v: boolean) => void;
  fijados: string[];
  onFijar: (href: string) => void;
}) {
  const pendientes = enlaces.reduce((s, e) => s + (insignias[e.href] ?? 0), 0);
  return (
    <SidebarGroup>
      <SidebarGroupLabel
        render={
          <button type="button" aria-expanded={abierto} onClick={() => onAbrir(!abierto)} className="group/label cursor-pointer hover:text-[#5f5a85]" />
        }
      >
        {titulo}
        {!abierto && pendientes > 0 && <span className="size-1.5 rounded-full bg-primary" aria-label={`${pendientes} pendientes`} />}
        <ChevronRight className={cn("ml-auto opacity-50 transition-[transform,opacity] duration-200 group-hover/label:opacity-100", abierto && "rotate-90")} />
      </SidebarGroupLabel>
      <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out", abierto ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden" inert={!abierto}>
          <SidebarMenu className="pt-0.5 pb-1.5">
            {enlaces.map((e) => {
              const fijado = fijados.includes(e.href);
              return (
                <Item
                  key={e.href}
                  enlace={e}
                  pathname={pathname}
                  insignia={insignias[e.href]}
                  accion={
                    <SidebarMenuAction
                      onClick={() => onFijar(e.href)}
                      aria-label={fijado ? `Quitar ${e.label} de fijados` : `Fijar ${e.label}`}
                      title={fijado ? "Quitar de fijados" : "Fijar arriba"}
                      className={cn(fijado && "text-primary")}
                    >
                      {fijado ? <PinOff /> : <Pin />}
                    </SidebarMenuAction>
                  }
                />
              );
            })}
          </SidebarMenu>
        </div>
      </div>
    </SidebarGroup>
  );
}

/** El avatar cuadrado del comité, con el degradado de la marca. */
function AvatarComite({ apr, className }: { apr: string; className: string }) {
  return (
    <span className={cn("flex flex-none items-center justify-center font-bold text-white", className)} style={{ backgroundImage: DEGRADADO }}>
      {iniciales(apr)}
    </span>
  );
}

/**
 * Tarjeta del comité al pie del menú: al tocarla se abre lo de la cuenta (plan,
 * perfil y cerrar sesión). Colapsado el menú, queda solo el avatar.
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
  const { isMobile, state } = useSidebar();
  const compacto = state === "collapsed" && !isMobile;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Menú del comité"
        className="mt-0.5 flex w-full items-center gap-2.5 rounded-[12px] border border-[#efedf8] bg-[#fbfbfe] p-2 text-left outline-none transition-[background-color,border-color] hover:border-[#e2def3] hover:bg-white focus-visible:ring-2 focus-visible:ring-primary/30 data-popup-open:border-[#e2def3] data-popup-open:bg-white group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0"
      >
        <AvatarComite apr={apr} className="size-9 rounded-[10px] text-[12.5px]" />
        {!compacto && (
          <>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-semibold text-[#1f1d33]">{apr}</span>
              <span className="block truncate text-[11.5px] text-[#8f8bab]">{rol === "ADMIN" ? `Plan ${plan}` : comuna}</span>
            </span>
            <ChevronsUpDown className="size-4 flex-none text-[#a19eba]" />
          </>
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent side={isMobile ? "bottom" : compacto ? "right" : "top"} align={compacto ? "end" : "start"} sideOffset={8} className={cn("w-60 min-w-60 rounded-[14px] border-0 p-1.5 ring-[#ebe9f5]", SOMBRA_MENU)}>
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2.5 px-2 py-1.5 text-[#1f1d33]">
            <AvatarComite apr={apr} className="size-8 rounded-[9px] text-[12px]" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-[13.5px] font-semibold text-[#1f1d33]">{usuario.nombre}</span>
              <span className="block truncate text-[12px] font-normal text-[#8f8bab]">{usuario.correo}</span>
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
        </DropdownMenuGroup>
        <DropdownMenuSeparator />

        <DropdownMenuItem variant="destructive" onClick={() => cerrarSesionPanel(router)}>
          <LogOut />
          Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Configuración y Ayuda no son un módulo más: van al pie, sobre la tarjeta del comité. */
const DEL_PIE = ["/panel/configuracion", "/panel/ayuda"];

export function PanelSidebar({
  apr,
  comuna,
  rol,
  plan,
  usuario,
  insignias = {},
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
  /** Cuántas cosas esperan en cada pantalla (por dirección): se ven como un número al lado. */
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
  const { state, isMobile } = useSidebar();
  const compacto = state === "collapsed" && !isMobile;
  const inicio = rol === "ADMIN" || rol === "SECRETARIO" ? "/panel" : rol === "TESORERO" || rol === "REVISOR" ? "/panel/caja" : "/panel/lecturas";

  // Atención nunca ha mostrado números: se mantiene así.
  const todos = gruposDelMenu({ rol, chat, conFinanzas, conRrhh, conOperacion, conSubsidios });
  const grupos = todos
    .map((g) => ({ ...g, enlaces: g.enlaces.filter((e) => !DEL_PIE.includes(e.href)), insignias: g.titulo === "Atención" ? {} : insignias }))
    .filter((g) => g.enlaces.length > 0);
  const delPie = todos.flatMap((g) => g.enlaces).filter((e) => DEL_PIE.includes(e.href));
  const disponibles = grupos.flatMap((g) => g.enlaces);

  const [fijadosGuardados, guardarFijados] = usePreferencia<string[]>("facilapr:fijados");
  const [abiertosGuardados, guardarAbiertos] = usePreferencia<string[]>("facilapr:grupos");
  const fijados = (fijadosGuardados ?? FIJADOS_INICIALES).filter((h) => disponibles.some((e) => e.href === h));
  const itemsFijados = fijados.map((h) => disponibles.find((e) => e.href === h)!);

  const grupoActual = grupos.find((g) => g.enlaces.some((e) => e.href === pathname))?.titulo;
  const abiertos = abiertosGuardados ?? [];
  // El grupo de la página actual siempre queda abierto al llegar a ella.
  useEffect(() => {
    if (grupoActual && !abiertos.includes(grupoActual)) guardarAbiertos([...abiertos, grupoActual]);
    // Solo al cambiar de página: el usuario puede plegarlo después.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grupoActual]);

  const fijar = (href: string) => guardarFijados(fijados.includes(href) ? fijados.filter((f) => f !== href) : [...fijados, href].slice(-MAXIMO_FIJADOS));
  const abrir = (titulo: string, v: boolean) => guardarAbiertos(v ? [...abiertos, titulo] : abiertos.filter((a) => a !== titulo));

  return (
    <Sidebar collapsible="icon" className="border-r border-[#ebe9f5] bg-white">
      <SidebarHeader className="relative">
        <Link
          href={inicio}
          aria-label="Ir al inicio"
          className="flex h-9 items-center gap-2.5 px-1 outline-none transition-opacity hover:opacity-80 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
        >
          <Logo className="size-[30px] rounded-[9px] shadow-[0_4px_10px_-4px_rgb(58_12_227/0.55)]" />
          <span className="text-[16.5px] font-extrabold tracking-[-0.03em] text-[#1f1d33] group-data-[collapsible=icon]:hidden">Facilapr</span>
        </Link>
        {rol === "ADMIN" && (
          <Link
            href="/panel/plan"
            title="Ver mi plan"
            className="absolute top-1/2 right-3 inline-flex h-6 -translate-y-1/2 items-center gap-1 rounded-full bg-[#f1eefe] px-2.5 text-[11.5px] font-semibold whitespace-nowrap text-primary no-underline ring-1 ring-[#e3ddfd] ring-inset outline-none hover:bg-[#ebe7ff] group-data-[collapsible=icon]:hidden"
          >
            <Gem className="size-3" strokeWidth={2.2} />
            Plan {plan}
          </Link>
        )}
      </SidebarHeader>

      <SidebarContent>
        {itemsFijados.length > 0 && (
          <SidebarGroup className="pt-1">
            <SidebarGroupLabel>Fijados</SidebarGroupLabel>
            <SidebarMenu className="group-data-[collapsible=icon]:items-center">
              {itemsFijados.map((e) => (
                <Item
                  key={e.href}
                  enlace={e}
                  pathname={pathname}
                  insignia={grupos.find((g) => g.enlaces.includes(e))?.insignias[e.href]}
                  accion={
                    <SidebarMenuAction onClick={() => fijar(e.href)} aria-label={`Quitar ${e.label} de fijados`} title="Quitar de fijados">
                      <PinOff />
                    </SidebarMenuAction>
                  }
                />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        )}

        {itemsFijados.length > 0 && <SidebarSeparator className="group-data-[collapsible=icon]:mx-0 group-data-[collapsible=icon]:w-8" />}

        {compacto ? (
          <SidebarMenu className="items-center gap-1">
            {grupos.map((g) => (
              <GrupoFlotante key={g.titulo} titulo={g.titulo} icono={g.icono} enlaces={g.enlaces} pathname={pathname} insignias={g.insignias} />
            ))}
          </SidebarMenu>
        ) : (
          grupos.map((g) => (
            <GrupoPlegable
              key={g.titulo}
              titulo={g.titulo}
              enlaces={g.enlaces}
              pathname={pathname}
              insignias={g.insignias}
              abierto={abiertos.includes(g.titulo)}
              onAbrir={(v) => abrir(g.titulo, v)}
              fijados={fijados}
              onFijar={fijar}
            />
          ))
        )}
      </SidebarContent>

      <SidebarFooter className="group-data-[collapsible=icon]:items-center">
        {delPie.length > 0 && (
          <SidebarMenu className="group-data-[collapsible=icon]:items-center">
            {delPie.map((e) => (
              <Item key={e.href} enlace={e} pathname={pathname} />
            ))}
          </SidebarMenu>
        )}
        <TarjetaComite apr={apr} comuna={comuna} plan={plan} usuario={usuario} rol={rol} />
      </SidebarFooter>

      {/* Por fuera del borde: centrada en él, tapaba la barra de desplazamiento del sidebar y no dejaba agarrarla. */}
      <SidebarRail className="ltr:translate-x-0" />
    </Sidebar>
  );
}
