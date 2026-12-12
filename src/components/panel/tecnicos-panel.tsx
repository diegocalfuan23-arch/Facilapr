"use client";

import { toast } from "sonner";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, Copy, Crown, Eye, Link2, Loader2, MessageCircle, MoreHorizontal, NotebookPen, RotateCcw, Search, ShieldCheck, UserPlus, Wallet, Wrench, type LucideIcon } from "lucide-react";
import { generarInvitacionOperador } from "@/app/panel/lecturas/actions";
import { cambiarRolEquipo, cancelarInvitacion, desactivarOperador, reactivarOperador, renovarInvitacion } from "@/app/panel/tecnicos/actions";
import { iniciales, normalizarTelefono } from "@/lib/formato";
import { enlaceWhatsApp, mensajeInvitacionTecnico, telefonoValidoParaWhatsApp } from "@/lib/whatsapp";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type RolEquipo = "OPERADOR" | "TESORERO" | "REVISOR" | "SECRETARIO";

/** Los roles que se pueden dar según el plan: el tesorero y el revisor solo con Finanzas. */
const rolesDisponibles = (conFinanzas: boolean): RolEquipo[] => (conFinanzas ? ["OPERADOR", "SECRETARIO", "TESORERO", "REVISOR"] : ["OPERADOR", "SECRETARIO"]);

const ROL: Record<RolEquipo, { nombre: string; alcance: string; icono: LucideIcon; tono: string; puede: string }> = {
  OPERADOR: { nombre: "Operador", alcance: "App en terreno", icono: Wrench, tono: "bg-[#ECE8FD] text-[#2A07A8]", puede: "Lecturas en terreno, rutas y ubicación de socios, órdenes (cortes, reposiciones y reparaciones) y labores del comité" },
  SECRETARIO: { nombre: "Secretario", alcance: "Panel web", icono: NotebookPen, tono: "bg-[#e3f2fd] text-[#0b4f86]", puede: "Resumen, calendario y conversaciones, pagos y boletas, lecturas e inventario" },
  TESORERO: { nombre: "Tesorero", alcance: "Panel web", icono: Wallet, tono: "bg-[#e7f8ef] text-[#0b7a46]", puede: "Pagos, caja y giros, compras, rendiciones y reportes, bodega e inventario" },
  REVISOR: { nombre: "Revisor de cuentas", alcance: "Solo lectura", icono: Eye, tono: "bg-muted text-muted-foreground", puede: "Ve pagos, caja, compras, rendiciones y reportes. No puede modificar nada" },
};

const fechaCorta = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" });

export type Tecnico = {
  id: string;
  nombre: string;
  correo: string | null;
  /** Su cargo en la ficha de Personal, si tiene ficha. */
  cargo: string | null;
  /** Cuándo se creó su cuenta (ISO). */
  desde: string | null;
  /** «hace 25 min», «ayer»…; null si nunca entró. */
  acceso: string | null;
  /** false = desactivado por la directiva: no puede entrar. */
  activo: boolean;
  /** null = tiene ficha en Personal pero no tiene cuenta: no entra al panel. */
  rol: RolEquipo | null;
};

export type InvitacionPendiente = {
  id: string;
  enlace: string;
  /** Días que le quedan; 0 o menos si ya venció. */
  quedan: number;
  expira: string;
  creada: string;
  rol: RolEquipo;
};

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function InsigniaRol({ rol, className }: { rol: RolEquipo; className?: string }) {
  const R = ROL[rol];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap", R.tono, className)}>
      <R.icono className="size-3.5" aria-hidden />
      {R.nombre}
    </span>
  );
}

const ROJO = "text-[#c8102e] focus:text-[#c8102e]";

export function TecnicosPanel({
  yo,
  tecnicos,
  invitacionesPendientes,
  puedeTesorero,
}: {
  yo: { nombre: string; correo: string };
  tecnicos: Tecnico[];
  invitacionesPendientes: InvitacionPendiente[];
  /** El plan incluye Finanzas: solo entonces se puede invitar a un tesorero. */
  puedeTesorero: boolean;
}) {
  const router = useRouter();
  const [pestana, setPestana] = useState<"activos" | "inactivos">("activos");
  const [filtroRol, setFiltroRol] = useState<"todos" | RolEquipo>("todos");
  const [q, setQ] = useState("");
  const [invitar, setInvitar] = useState<RolEquipo | null>(null);
  const [cambiando, setCambiando] = useState<Tecnico | null>(null);
  const [desactivando, setDesactivando] = useState<Tecnico | null>(null);
  const [verRoles, setVerRoles] = useState(false);
  const [trabajando, iniciar] = useTransition();

  const cuentas = tecnicos.filter((t) => t.rol !== null);
  const fichas = tecnicos.filter((t) => t.rol === null);
  const conteo = { activos: cuentas.filter((t) => t.activo).length + 1 + invitacionesPendientes.length, inactivos: cuentas.filter((t) => !t.activo).length };

  const buscado = sinTildes(q.trim());
  const coincide = (texto: string) => !buscado || sinTildes(texto).includes(buscado);
  const delRol = (rol: RolEquipo | null) => filtroRol === "todos" || rol === filtroRol;

  const miembros = cuentas.filter((t) => (pestana === "activos" ? t.activo : !t.activo) && delRol(t.rol) && coincide(`${t.nombre} ${t.correo ?? ""}`));
  const invitaciones = pestana === "activos" ? invitacionesPendientes.filter((i) => delRol(i.rol) && coincide(ROL[i.rol].nombre)) : [];
  const sinAcceso = pestana === "activos" && filtroRol === "todos" ? fichas.filter((t) => coincide(`${t.nombre} ${t.correo ?? ""} ${t.cargo ?? ""}`)) : [];
  const yoVisible = pestana === "activos" && filtroRol === "todos" && coincide(`${yo.nombre} ${yo.correo}`);
  const hayAlgo = miembros.length + invitaciones.length + sinAcceso.length > 0 || yoVisible;
  const rolSugerido: RolEquipo = filtroRol === "todos" ? "OPERADOR" : filtroRol;

  const roles = useMemo(() => rolesDisponibles(puedeTesorero), [puedeTesorero]);

  function hacer(accion: () => Promise<{ ok: boolean; error?: string }>, aviso: string, despues?: () => void) {
    iniciar(async () => {
      const r = await accion();
      if (r.ok) {
        toast.success(aviso);
        router.refresh();
        despues?.();
      } else toast.error(r.error ?? "No pudimos completar la acción.");
    });
  }

  async function copiar(enlace: string) {
    try {
      await navigator.clipboard.writeText(enlace);
      toast.success("Enlace de invitación copiado");
    } catch {
      toast.error("No se pudo copiar. Selecciona el enlace y cópialo a mano.");
    }
  }

  return (
    <div className="w-full pb-28 sm:pb-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] sm:text-[32px]">Equipo</h1>
          <p className="mt-1 text-[15px] text-muted-foreground">Quién trabaja en el comité y a qué tiene acceso. Solo entra quien tú invitas.</p>
        </div>
        <Button data-tour="tec-invitar" className="h-11 rounded-xl px-5 max-sm:hidden" onClick={() => setInvitar("OPERADOR")}>
          <UserPlus /> Invitar persona
        </Button>
      </div>

      <div data-tour="tec-tabla" className="mt-6 overflow-hidden rounded-2xl border border-border bg-white shadow-[0_24px_60px_-44px_rgb(29_15_134/.45)]">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center">
          <Tabs value={pestana} onValueChange={(v) => setPestana(v as typeof pestana)}>
            <TabsList className="h-10 w-full sm:w-auto">
              <TabsTrigger value="activos" className="flex-1 px-4">
                Activos <span className="ml-1 text-muted-foreground tabular-nums">{conteo.activos}</span>
              </TabsTrigger>
              <TabsTrigger value="inactivos" className="flex-1 px-4">
                Inactivos <span className="ml-1 text-muted-foreground tabular-nums">{conteo.inactivos}</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex flex-1 gap-2">
            <Select value={filtroRol} onValueChange={(v) => setFiltroRol(v as typeof filtroRol)}>
              <SelectTrigger className="h-10 w-[160px] flex-none" aria-label="Filtrar por rol">
                <SelectValue>{(v: string | null) => (v && v !== "todos" ? ROL[v as RolEquipo].nombre : "Todos los roles")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos los roles</SelectItem>
                {roles.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROL[r].nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="relative flex-1 sm:ml-auto sm:max-w-md">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o correo" className="h-10 pl-9" aria-label="Buscar persona" />
            </div>
          </div>
        </div>

        {!hayAlgo && (
          <p className="px-6 py-14 text-center text-sm text-muted-foreground">
            {q || filtroRol !== "todos" ? "Nadie coincide con la búsqueda." : pestana === "inactivos" ? "No hay personas desactivadas." : "Aún no hay nadie aquí."}
          </p>
        )}

        {(miembros.length > 0 || yoVisible) && (
          <Grupo titulo={pestana === "activos" ? "Con acceso" : "Desactivados"} n={miembros.length + (yoVisible ? 1 : 0)}>
            {yoVisible && (
              <Fila
                nombre={yo.nombre}
                sub={yo.correo}
                tu
                rol={
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff1d6] px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-[#8a5a00]">
                    <Crown className="size-3.5" aria-hidden />
                    Administrador
                  </span>
                }
                actividad="Dueño de la cuenta"
                accion={<span className="size-9" />}
              />
            )}
            {miembros.map((t) => (
              <Fila
                key={t.id}
                nombre={t.nombre}
                sub={[t.cargo, t.correo].filter(Boolean).join(" · ") || "Sin correo"}
                activo={t.activo}
                rol={t.activo && t.rol ? <InsigniaRol rol={t.rol} /> : <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">Inactivo</span>}
                actividad={t.acceso ? `Último acceso ${t.acceso}` : "Aún no entra"}
                detalle={t.desde ? `En el equipo desde ${fechaCorta.format(new Date(t.desde))}` : undefined}
                accion={
                  t.activo ? (
                    <Menu nombre={t.nombre}>
                      <DropdownMenuItem onClick={() => setCambiando(t)}>Cambiar rol</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setDesactivando(t)} className={ROJO}>
                        Desactivar acceso
                      </DropdownMenuItem>
                    </Menu>
                  ) : (
                    <Button variant="outline" size="sm" className="rounded-full" disabled={trabajando} onClick={() => hacer(() => reactivarOperador(t.id), `${t.nombre} fue reactivado`)}>
                      <RotateCcw /> Reactivar
                    </Button>
                  )
                }
              />
            ))}
          </Grupo>
        )}

        {invitaciones.length > 0 && (
          <div data-tour="tec-invitaciones">
            <Grupo titulo="Invitaciones pendientes" n={invitaciones.length}>
              {invitaciones.map((i) => {
                const vencida = i.quedan <= 0;
                return (
                  <Fila
                    key={i.id}
                    nombre={ROL[i.rol].nombre}
                    sub="Enlace para compartir · sirve una sola vez"
                    invitacion
                    activo={!vencida}
                    rol={<InsigniaRol rol={i.rol} className={vencida ? "bg-muted text-muted-foreground" : undefined} />}
                    actividad={vencida ? `Venció el ${fechaCorta.format(new Date(i.expira))}` : `Vence en ${i.quedan} ${i.quedan === 1 ? "día" : "días"}`}
                    detalle={`Creada el ${fechaCorta.format(new Date(i.creada))}`}
                    accion={
                      <Menu nombre={`la invitación de ${ROL[i.rol].nombre.toLowerCase()}`}>
                        {vencida ? (
                          <DropdownMenuItem onClick={() => hacer(() => renovarInvitacion(i.id), "Invitación renovada por 7 días")}>Renovar 7 días</DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => void copiar(i.enlace)}>Copiar enlace</DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onClick={() => hacer(() => cancelarInvitacion(i.id), "Invitación cancelada")} className={ROJO}>
                          Cancelar invitación
                        </DropdownMenuItem>
                      </Menu>
                    }
                  />
                );
              })}
            </Grupo>
          </div>
        )}

        {sinAcceso.length > 0 && (
          <Grupo titulo="Personal sin acceso" n={sinAcceso.length} pista="Tienen ficha en Personal, pero no entran al sistema">
            {sinAcceso.map((t) => (
              <Fila
                key={t.id}
                nombre={t.nombre}
                sub={[t.cargo, t.correo].filter(Boolean).join(" · ")}
                activo={false}
                rol={<span className="text-xs text-muted-foreground">Sin acceso</span>}
                actividad="Tiene ficha en Personal"
                accion={
                  <Button variant="outline" size="sm" className="rounded-full" onClick={() => setInvitar("OPERADOR")}>
                    <UserPlus /> Dar acceso
                  </Button>
                }
              />
            ))}
          </Grupo>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-xs text-muted-foreground">
          <span>Desactivar a alguien le quita el acceso al instante. Su historial se mantiene.</span>
          <button type="button" onClick={() => setVerRoles(true)} className="flex items-center gap-1 font-semibold text-primary">
            <ShieldCheck className="size-3.5" aria-hidden /> Qué puede hacer cada rol
          </button>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-white/90 p-3 backdrop-blur sm:hidden">
        <Button className="h-12 w-full rounded-xl text-[15px]" onClick={() => setInvitar(rolSugerido)}>
          <UserPlus /> Invitar persona
        </Button>
      </div>

      {invitar ? <Invitar rolInicial={invitar} roles={roles} onCerrar={() => setInvitar(null)} /> : null}

      <Dialog open={cambiando !== null} onOpenChange={(v) => !v && setCambiando(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          {cambiando ? (
            <CambiarRol
              t={cambiando}
              roles={roles}
              trabajando={trabajando}
              onGuardar={(rol) =>
                hacer(() => cambiarRolEquipo(cambiando.id, rol), `${cambiando.nombre.split(" ")[0]} ahora es ${ROL[rol].nombre.toLowerCase()}`, () => setCambiando(null))
              }
              onCerrar={() => setCambiando(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={desactivando !== null} onOpenChange={(v) => !v && setDesactivando(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Desactivar a {desactivando?.nombre}?</DialogTitle>
            <DialogDescription>No podrá entrar al panel ni a la app, y se cierra su sesión. Sus lecturas, pagos y labores se mantienen y puedes reactivarla cuando quieras.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDesactivando(null)} disabled={trabajando}>
              Cancelar
            </Button>
            <Button
              className="bg-[#c8102e] text-white hover:bg-[#a50d26]"
              disabled={trabajando}
              onClick={() => desactivando && hacer(() => desactivarOperador(desactivando.id), `${desactivando.nombre} fue desactivado`, () => setDesactivando(null))}
            >
              {trabajando ? <Loader2 className="animate-spin" /> : null}
              Desactivar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={verRoles} onOpenChange={setVerRoles}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Qué puede hacer cada rol</DialogTitle>
            <DialogDescription>El administrador tiene acceso completo. Los demás ven solo lo de su rol.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            {roles.map((r) => (
              <TarjetaRol key={r} rol={r} />
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Grupo({ titulo, n, pista, children }: { titulo: string; n: number; pista?: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="flex items-baseline gap-2 border-b border-border bg-muted/40 px-5 py-2">
        <h2 className="text-[13px] font-bold">{titulo}</h2>
        <span className="text-xs text-muted-foreground tabular-nums">{n}</span>
        {pista ? <span className="ml-auto text-xs text-muted-foreground max-sm:hidden">{pista}</span> : null}
      </div>
      <ul className="divide-y divide-border">{children}</ul>
    </section>
  );
}

function Menu({ nombre, children }: { nombre: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-9" aria-label={`Acciones para ${nombre}`} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Fila({
  nombre,
  sub,
  tu,
  activo = true,
  invitacion,
  rol,
  actividad,
  detalle,
  accion,
}: {
  nombre: string;
  sub?: string;
  tu?: boolean;
  activo?: boolean;
  invitacion?: boolean;
  rol: React.ReactNode;
  actividad: string;
  detalle?: string;
  accion: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 px-5 py-3.5 sm:grid sm:grid-cols-[minmax(0,1.3fr)_190px_minmax(0,1fr)_128px] sm:gap-4 xl:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar className="size-10 flex-none">
          <AvatarFallback className={cn("text-xs font-bold", tu ? "bg-primary text-white" : activo ? "bg-[#ECE8FD] text-[#2A07A8]" : "bg-muted text-muted-foreground")}>
            {invitacion ? <Link2 className="size-4" aria-hidden /> : iniciales(nombre)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[15px] font-semibold">
            <span className={cn("truncate", !activo && !invitacion && "text-muted-foreground")}>{nombre}</span>
            {tu ? <span className="flex-none rounded-full bg-[#ECE8FD] px-2 py-0.5 text-[11px] font-bold text-primary">Tú</span> : null}
          </p>
          {sub ? <p className="truncate text-[13px] text-muted-foreground">{sub}</p> : null}
          <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:hidden">
            {rol}
            <span className="text-xs text-muted-foreground">{actividad}</span>
          </div>
        </div>
      </div>
      <div className="max-sm:hidden">{rol}</div>
      <div className="min-w-0 text-[13px] text-muted-foreground max-sm:hidden">
        <span className="block truncate">{actividad}</span>
        {detalle ? <span className="block truncate text-xs">{detalle}</span> : null}
      </div>
      <div className="flex flex-none justify-end">{accion}</div>
    </li>
  );
}

function TarjetaRol({ rol, opcion }: { rol: RolEquipo; opcion?: boolean }) {
  const R = ROL[rol];
  return (
    <label
      htmlFor={opcion ? `rol-${rol}` : undefined}
      className={cn("flex gap-3 rounded-xl border border-border p-3.5 transition-colors", opcion && "cursor-pointer hover:bg-muted/40 has-[[data-checked]]:border-primary has-[[data-checked]]:bg-accent/60")}
    >
      <span className={cn("grid size-9 flex-none place-items-center rounded-lg", R.tono)}>
        <R.icono className="size-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5">
          <span className="text-sm font-bold">{R.nombre}</span>
          <span className="text-xs text-muted-foreground">{R.alcance}</span>
        </span>
        <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{R.puede}</span>
      </span>
      {opcion ? <RadioGroupItem id={`rol-${rol}`} value={rol} className="mt-1" /> : null}
    </label>
  );
}

function ElegirRol({ valor, roles, onCambio }: { valor: RolEquipo; roles: RolEquipo[]; onCambio: (r: RolEquipo) => void }) {
  return (
    <RadioGroup value={valor} onValueChange={(v) => onCambio(v as RolEquipo)} className="gap-2" aria-label="Rol">
      {roles.map((r) => (
        <TarjetaRol key={r} rol={r} opcion />
      ))}
    </RadioGroup>
  );
}

/** Cambiar el rol de alguien que ya tiene cuenta. */
function CambiarRol({ t, roles, trabajando, onGuardar, onCerrar }: { t: Tecnico; roles: RolEquipo[]; trabajando: boolean; onGuardar: (r: RolEquipo) => void; onCerrar: () => void }) {
  const [rol, setRol] = useState<RolEquipo>(t.rol ?? "OPERADOR");
  return (
    <>
      <DialogHeader>
        <DialogTitle>Cambiar rol de {t.nombre}</DialogTitle>
        <DialogDescription>El cambio aplica desde su próximo ingreso.</DialogDescription>
      </DialogHeader>
      <ElegirRol valor={rol} roles={roles} onCambio={setRol} />
      <DialogFooter>
        <Button variant="outline" onClick={onCerrar} disabled={trabajando}>
          Cancelar
        </Button>
        <Button disabled={trabajando || rol === t.rol} onClick={() => onGuardar(rol)}>
          {trabajando ? <Loader2 className="animate-spin" /> : null}
          Guardar
        </Button>
      </DialogFooter>
    </>
  );
}

/** Invitar: se elige el rol, se crea el enlace y se comparte por WhatsApp o copiándolo. */
function Invitar({ rolInicial, roles, onCerrar }: { rolInicial: RolEquipo; roles: RolEquipo[]; onCerrar: () => void }) {
  const router = useRouter();
  const [rol, setRol] = useState<RolEquipo>(rolInicial);
  const [url, setUrl] = useState<string | null>(null);
  const [comite, setComite] = useState("");
  const [telefono, setTelefono] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [generando, iniciar] = useTransition();

  function crear() {
    iniciar(async () => {
      const r = await generarInvitacionOperador(rol);
      if (r.ok) {
        setUrl(r.url);
        setComite(r.comite);
      } else toast.error(r.error);
    });
  }

  // Con teléfono se abre el chat de esa persona; sin él, WhatsApp deja elegir a quién.
  const telefonoNormalizado = telefono.trim() ? normalizarTelefono(telefono) : "";
  const telefonoMalo = telefonoNormalizado !== "" && !telefonoValidoParaWhatsApp(telefonoNormalizado);

  async function copiar() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Enlace de invitación copiado");
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast.error("No se pudo copiar. Selecciona el enlace y cópialo a mano.");
    }
  }

  function cerrar() {
    if (url) router.refresh();
    onCerrar();
  }

  return (
    <Dialog open onOpenChange={(v) => !v && cerrar()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-2xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{url ? "Invitación lista" : "Invitar persona"}</DialogTitle>
          <DialogDescription>{url ? "Compártela. Sirve una sola vez y vence en 7 días." : "La persona crea su cuenta y su contraseña con un enlace. Solo entra quien tú invitas."}</DialogDescription>
        </DialogHeader>

        {!url ? (
          <div className="grid gap-2">
            <Label>Rol</Label>
            <ElegirRol valor={rol} roles={roles} onCambio={setRol} />
          </div>
        ) : (
          <div className="grid gap-4">
            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-muted/50 px-3 py-2.5 ring-1 ring-border">
              <Link2 className="size-4 shrink-0 text-primary" aria-hidden />
              <span title={url} className="min-w-0 flex-1 truncate font-mono text-[13px]">
                {url}
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={copiar} className="shrink-0 font-semibold text-primary">
                {copiado ? <Check /> : <Copy />}
                {copiado ? "Copiado" : "Copiar"}
              </Button>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor="inv-tel">
                Celular con WhatsApp <span className="font-normal text-muted-foreground">(opcional)</span>
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">+56 9</span>
                <Input id="inv-tel" type="tel" inputMode="numeric" autoComplete="tel-national" value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder="5550 3380" aria-invalid={telefonoMalo} className="pl-14 tabular-nums" />
              </div>
              <p className={cn("text-xs", telefonoMalo ? "font-medium text-[#c8102e]" : "text-muted-foreground")}>{telefonoMalo ? "Revisa el número: no parece un teléfono válido." : "Sin teléfono, WhatsApp te deja elegir el contacto."}</p>
            </div>

            <div className="rounded-xl bg-[#efe7de] p-3">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#54656f]">
                <MessageCircle className="size-3.5 text-[#1faa63]" aria-hidden /> Así le llegará
              </p>
              <div className="max-w-[92%] rounded-lg rounded-tl-none bg-white px-3 py-2 text-[13px] leading-snug whitespace-pre-line text-[#111] shadow-xs">
                {mensajeInvitacionTecnico(comite, url, rol)}
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          {url ? (
            <>
              <Button type="button" variant="outline" onClick={cerrar}>
                Listo
              </Button>
              <Button
                type="button"
                disabled={telefonoMalo}
                onClick={() => window.open(enlaceWhatsApp(telefonoNormalizado, mensajeInvitacionTecnico(comite, url, rol)), "_blank", "noopener")}
                className="bg-[#1faa63] text-white hover:bg-[#178f53]"
              >
                <MessageCircle /> Enviar por WhatsApp
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={cerrar} disabled={generando}>
                Cancelar
              </Button>
              <Button type="button" onClick={crear} disabled={generando}>
                {generando ? <Loader2 className="animate-spin" /> : <Clock />}
                Crear enlace
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
