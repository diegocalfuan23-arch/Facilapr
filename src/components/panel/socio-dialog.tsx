"use client";

import { useEffect, useState, useTransition } from "react";
import { Building2, Check, CircleAlert, Home, Loader2, Store, User, Users } from "lucide-react";
import { toast } from "sonner";
import { crearSocio, editarSocio } from "@/app/panel/socios/actions";
import { consultarFactura } from "@/app/panel/socios/consulta-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { iniciales, rutValido } from "@/lib/formato";
import { cn } from "@/lib/utils";

type Tipo = "SOCIO" | "USUARIO";

export type SocioEditable = {
  id: string;
  nombre: string;
  rut: string | null;
  tipo: Tipo;
  uso: "RESIDENCIAL" | "COMERCIAL";
  telefono: string | null;
  direccion: string | null;
  numeroCliente: string | null;
  /** Aceptó recibir WhatsApp automáticos de su comité. */
  whatsappConsentimiento: boolean;
  /** No se le emite boleta electrónica. */
  pideFactura: boolean;
};

/** El siguiente N.º de arranque libre para cada tipo: el mayor que ya hay, más uno (1 si no hay ninguno con número). */
export function siguientesNumeros(socios: { tipo: Tipo; numeroCliente: string | null }[]): Record<Tipo, string> {
  const siguiente = (tipo: Tipo) => {
    const numeros = socios.filter((s) => s.tipo === tipo && s.numeroCliente && /^\d+$/.test(s.numeroCliente.trim())).map((s) => Number(s.numeroCliente));
    return String((numeros.length ? Math.max(...numeros) : 0) + 1);
  };
  return { SOCIO: siguiente("SOCIO"), USUARIO: siguiente("USUARIO") };
}

/* ─────────── RUT y teléfono mientras se escriben ─────────── */

const limpiarRut = (v: string) => v.replace(/[^0-9kK]/g, "").toUpperCase();

function escribirRut(v: string) {
  const c = limpiarRut(v).slice(0, 9);
  if (c.length < 2) return c;
  return `${c.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, ".")}-${c.slice(-1)}`;
}

/** Un celular chileno se muestra como 9 1234 5678; lo demás (con otro prefijo) se deja como está. */
function escribirTel(v: string) {
  if (v.trim().startsWith("+") && !v.trim().startsWith("+56")) return v;
  let d = v.replace(/\D/g, "");
  if (d.startsWith("56") && d.length > 9) d = d.slice(2);
  d = d.slice(0, 9);
  return [d.slice(0, 1), d.slice(1, 5), d.slice(5)].filter(Boolean).join(" ");
}

/* ─────────── Formulario ─────────── */

type Campos = {
  nombre: string;
  rut: string;
  telefono: string;
  whatsapp: boolean;
  numeroCliente: string;
  direccion: string;
  uso: "RESIDENCIAL" | "COMERCIAL";
  tipo: Tipo;
  pideFactura: boolean;
  razon: string;
  rutEmpresa: string;
  giro: string;
  correo: string;
};

type Props = {
  abierto: boolean;
  onAbiertoChange: (abierto: boolean) => void;
  /** Sin esto el formulario es de socio nuevo. */
  socio?: SocioEditable;
  /** Todos los arranques del comité: para sugerir el N.º libre y avisar si se repite. */
  socios: (SocioEditable & { id: string })[];
  /** El comité emite boletas al SII. */
  conSii: boolean;
  /** Un socio nuevo parte con este RUT. */
  rutInicial?: string;
};

export function SocioDialog({ abierto, onAbiertoChange, socio, socios, conSii, rutInicial }: Props) {
  return (
    <Dialog open={abierto} onOpenChange={onAbiertoChange}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[640px] sm:p-0">
        {abierto && <Formulario socio={socio} socios={socios} conSii={conSii} rutInicial={rutInicial} cerrar={() => onAbiertoChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Formulario({
  socio,
  socios,
  conSii,
  rutInicial,
  cerrar,
}: {
  socio?: SocioEditable;
  socios: Props["socios"];
  conSii: boolean;
  rutInicial?: string;
  cerrar: () => void;
}) {
  const editando = Boolean(socio);
  const vacio = (tipo: Tipo, uso: Campos["uso"], numero: string): Campos => ({
    nombre: "",
    rut: "",
    telefono: "",
    whatsapp: false,
    numeroCliente: numero,
    direccion: "",
    uso,
    tipo,
    pideFactura: false,
    razon: "",
    rutEmpresa: "",
    giro: "",
    correo: "",
  });
  const [base, setBase] = useState<Campos>(() =>
    socio
      ? {
          nombre: socio.nombre,
          rut: socio.rut ? escribirRut(socio.rut) : "",
          telefono: socio.telefono ? escribirTel(socio.telefono) : "",
          whatsapp: socio.whatsappConsentimiento,
          numeroCliente: socio.numeroCliente ?? "",
          direccion: socio.direccion ?? "",
          uso: socio.uso,
          tipo: socio.tipo,
          pideFactura: socio.pideFactura,
          razon: "",
          rutEmpresa: "",
          giro: "",
          correo: "",
        }
      : { ...vacio("SOCIO", "RESIDENCIAL", siguientesNumeros(socios).SOCIO), rut: rutInicial && !socios.some((s) => s.rut && limpiarRut(s.rut) === limpiarRut(rutInicial)) ? escribirRut(rutInicial) : "" }
  );
  const [f, setF] = useState<Campos>(base);
  const [numeroTocado, setNumeroTocado] = useState(false);
  const [intento, setIntento] = useState(false);
  const [errorServidor, setErrorServidor] = useState<string | null>(null);
  /** El RUT que ya se avisó que es de otra persona: al guardar de nuevo con ese mismo RUT, se da por confirmado. */
  const [rutConfirmado, setRutConfirmado] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  /** Los guardados con «Guardar y agregar otro», para no volver a sugerir su N.º antes de que llegue la lista nueva. */
  const [recien, setRecien] = useState<{ tipo: Tipo; numeroCliente: string; nombre: string }[]>([]);

  // Los datos de factura no vienen en la lista: se piden al abrir el formulario.
  const idFactura = socio?.pideFactura ? socio.id : null;
  useEffect(() => {
    if (!idFactura) return;
    let vivo = true;
    void consultarFactura(idFactura).then((d) => {
      if (!vivo || !d) return;
      const datos = { razon: d.razonSocial, rutEmpresa: escribirRut(d.rut), giro: d.giro ?? "", correo: d.correo };
      setBase((b) => ({ ...b, ...datos }));
      setF((p) => ({ ...p, ...datos }));
    });
    return () => {
      vivo = false;
    };
  }, [idFactura]);

  const todos = [...socios, ...recien.map((r) => ({ ...r, id: "" }))];
  const siguientes = siguientesNumeros(todos);
  const set = <K extends keyof Campos>(k: K, v: Campos[K]) => {
    setF((p) => ({ ...p, [k]: v }));
    setErrorServidor(null);
  };

  const cambios = (Object.keys(f) as (keyof Campos)[]).filter((k) => f[k] !== base[k]).length;

  // Socios y usuarios llevan numeración aparte. Al editar solo se revisa lo que se cambió: no se traba un dato antiguo.
  const dueno = f.numeroCliente ? todos.find((s) => s.tipo === f.tipo && s.numeroCliente === f.numeroCliente && s.id !== socio?.id) : undefined;
  const revisar = (k: keyof Campos) => !editando || f[k] !== base[k];
  // Los datos de factura se exigen al pedirla o al cambiarlos, no al tocar otra cosa de un socio antiguo.
  const exigeFactura = f.pideFactura && (["pideFactura", "razon", "rutEmpresa", "giro", "correo"] as const).some(revisar);
  const digitos = f.telefono.replace(/\D/g, "");
  const err = {
    nombre: !f.nombre.trim() || (revisar("nombre") && f.nombre.trim().split(/\s+/).length < 2) ? "Escribe nombre y apellido." : "",
    rut: f.rut && revisar("rut") && !rutValido(f.rut) ? "El RUT no es válido. Revisa el dígito verificador." : "",
    telefono: f.telefono && revisar("telefono") && !f.telefono.startsWith("+") && digitos.length !== 9 ? "Faltan números: el celular tiene 9 dígitos." : "",
    numeroCliente: dueno && (revisar("numeroCliente") || revisar("tipo")) ? `El N.º ${f.numeroCliente} ya es de ${dueno.nombre}.` : "",
    razon: exigeFactura && !f.razon.trim() ? "Escribe la razón social." : "",
    rutEmpresa: exigeFactura && !rutValido(f.rutEmpresa) ? "El RUT de la empresa no es válido." : "",
    correo: exigeFactura && !/^\S+@\S+\.\S+$/.test(f.correo.trim()) ? "Escribe el correo donde llegará la factura." : "",
  };
  const hayError = Object.values(err).some(Boolean);
  // Una persona con varios arranques repite su RUT, pero con otro nombre es casi seguro un error de digitación.
  const mismoNombre = (a: string, b: string) => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");
  const rutDeOtro =
    f.rut && rutValido(f.rut) && revisar("rut")
      ? socios.find((s) => s.id !== socio?.id && s.rut && limpiarRut(s.rut) === limpiarRut(f.rut) && !mismoNombre(s.nombre, f.nombre))
      : undefined;
  // Mientras escribe solo se avisa lo seguro: N.º repetido y RUT completo inválido.
  const ver = (k: keyof typeof err) => (intento || k === "numeroCliente" || (k === "rut" && limpiarRut(f.rut).length >= 9) ? err[k] : "");

  function guardar(otro: boolean) {
    setIntento(true);
    if (hayError || guardando) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-campo-error] input")?.focus());
      return;
    }
    if (rutDeOtro && rutConfirmado !== limpiarRut(f.rut)) {
      setRutConfirmado(limpiarRut(f.rut));
      setErrorServidor(`Ese RUT ya es de ${rutDeOtro.nombre}. Si es otra persona, corrígelo; si es la misma, vuelve a guardar.`);
      requestAnimationFrame(() => document.getElementById("socio-rut")?.focus());
      return;
    }
    const datos = new FormData();
    if (socio) datos.set("socioId", socio.id);
    datos.set("nombre", f.nombre.trim());
    datos.set("rut", f.rut);
    datos.set("telefono", f.telefono);
    datos.set("tipo", f.tipo);
    datos.set("uso", f.uso);
    datos.set("numeroCliente", f.numeroCliente.trim());
    datos.set("direccion", f.direccion.trim());
    if (f.whatsapp) datos.set("whatsappConsentimiento", "on");
    if (f.pideFactura) {
      datos.set("pideFactura", "on");
      datos.set("facturaRazon", f.razon.trim());
      datos.set("facturaRut", f.rutEmpresa);
      datos.set("facturaGiro", f.giro.trim());
      datos.set("facturaCorreo", f.correo.trim());
    }

    iniciar(async () => {
      const r = await (socio ? editarSocio : crearSocio)(null, datos);
      if (!r.ok) {
        setErrorServidor(r.error);
        return;
      }
      if (r.aviso) toast.warning(r.aviso);
      else toast.success(socio ? `Guardamos los cambios de ${f.nombre.trim()}` : `${f.nombre.trim()} quedó registrado`);
      if (!otro) {
        cerrar();
        return;
      }
      const lista = [...recien, { tipo: f.tipo, numeroCliente: f.numeroCliente, nombre: f.nombre.trim() }];
      setRecien(lista);
      setF(vacio(f.tipo, f.uso, siguientesNumeros([...socios, ...lista])[f.tipo]));
      setNumeroTocado(false);
      setIntento(false);
      requestAnimationFrame(() => document.getElementById("socio-nombre")?.focus());
    });
  }

  return (
    <>
      <div className="flex items-start gap-3.5 border-b px-6 pt-6 pb-5">
        <span className="grid size-11 flex-none place-items-center rounded-xl bg-[#efeafe] text-[15px] font-bold text-primary">
          {iniciales(f.nombre) || <User className="size-5" />}
        </span>
        <div className="min-w-0 pr-6">
          <DialogTitle className="text-[19px] font-bold text-[#1d0f86]">{editando ? "Editar socio" : "Nuevo socio"}</DialogTitle>
          <DialogDescription className="mt-0.5 text-[13.5px]">
            {editando
              ? [base.numeroCliente ? `Arranque N.º ${base.numeroCliente}` : null, "los cambios se ven al tiro en su ficha y en el portal."].filter(Boolean).join(" · ")
              : "Solo el nombre es obligatorio. Lo demás lo puedes completar después."}
          </DialogDescription>
        </div>
      </div>

      <form
        id="socio-form"
        onSubmit={(e) => {
          e.preventDefault();
          guardar(false);
        }}
        className="min-h-0 flex-1 space-y-7 overflow-y-auto px-6 py-6"
        noValidate
      >
        <Seccion titulo="Datos del socio">
          <Campo id="socio-nombre" label="Nombre completo" req error={ver("nombre")} className="sm:col-span-2">
            <Input id="socio-nombre" autoFocus value={f.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="María Huenchuñir Paillal" autoComplete="off" aria-invalid={!!ver("nombre")} />
          </Campo>
          <Campo id="socio-rut" label="RUT" error={ver("rut")} ok={!!f.rut && rutValido(f.rut)}>
            <Input id="socio-rut" value={f.rut} onChange={(e) => set("rut", escribirRut(e.target.value))} placeholder="12.345.678-9" aria-invalid={!!ver("rut")} className="pr-9" />
          </Campo>
          <Campo id="socio-tel" label="Celular" error={ver("telefono")}>
            <div className="relative">
              {!f.telefono.startsWith("+") && (
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[14px] text-muted-foreground">+56</span>
              )}
              <Input
                id="socio-tel"
                value={f.telefono}
                onChange={(e) => set("telefono", escribirTel(e.target.value))}
                placeholder="9 1234 5678"
                inputMode="tel"
                aria-invalid={!!ver("telefono")}
                className={cn(!f.telefono.startsWith("+") && "pl-12")}
              />
            </div>
          </Campo>
          <label htmlFor="socio-whatsapp" className="flex items-center gap-3 text-[13.5px] font-medium sm:col-span-2">
            <Switch id="socio-whatsapp" checked={f.whatsapp} onCheckedChange={(v) => set("whatsapp", v)} />
            Acepta recibir WhatsApp automáticos
          </label>
        </Seccion>

        <Seccion titulo="Arranque">
          <Campo id="socio-n" label="N.º de arranque" error={ver("numeroCliente")}>
            <div className="relative">
              <Input
                id="socio-n"
                value={f.numeroCliente}
                onChange={(e) => {
                  set("numeroCliente", e.target.value.slice(0, 12));
                  setNumeroTocado(true);
                }}
                inputMode="numeric"
                placeholder="Sin número"
                aria-invalid={!!ver("numeroCliente")}
              />
              {!editando && f.numeroCliente === siguientes[f.tipo] && (
                <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded-md bg-[#efeafe] px-1.5 py-0.5 text-[11px] font-semibold text-primary">
                  Siguiente libre
                </span>
              )}
            </div>
          </Campo>
          <Campo id="socio-dir" label="Dirección">
            <Input id="socio-dir" value={f.direccion} onChange={(e) => set("direccion", e.target.value)} placeholder="Sector El Canelo 30" />
          </Campo>

          <Opciones
            label="Tarifa"
            value={f.uso}
            onChange={(v) => set("uso", v as Campos["uso"])}
            items={[
              { v: "RESIDENCIAL", l: "Residencial", d: "Vivienda", i: Home },
              { v: "COMERCIAL", l: "Comercial", d: "Negocio o local", i: Store },
            ]}
          />
          <Opciones
            label="Calidad"
            value={f.tipo}
            onChange={(v) => {
              const tipo = v as Tipo;
              setF((p) => ({ ...p, tipo, numeroCliente: !editando && !numeroTocado ? siguientes[tipo] : p.numeroCliente }));
              setErrorServidor(null);
            }}
            items={[
              { v: "SOCIO", l: "Socio", d: "Vota en asamblea", i: Users },
              { v: "USUARIO", l: "Usuario", d: "Solo recibe el agua", i: User },
            ]}
          />
        </Seccion>

        <Seccion titulo="Documento tributario">
          <label htmlFor="socio-factura" className="flex items-center gap-3 rounded-xl border p-3.5 sm:col-span-2">
            <span className="grid size-9 flex-none place-items-center rounded-lg bg-muted text-muted-foreground">
              <Building2 className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold">Pide factura</span>
              {(f.pideFactura || conSii) && (
                <span className="block text-[12.5px] text-muted-foreground">
                  {f.pideFactura ? "No se le emite boleta: haz su factura con estos datos." : "Si no, se le emite boleta electrónica."}
                </span>
              )}
            </span>
            <Switch id="socio-factura" checked={f.pideFactura} onCheckedChange={(v) => set("pideFactura", v)} />
          </label>
          {f.pideFactura && (
            <div className="grid animate-in gap-4 fade-in slide-in-from-top-1 sm:col-span-2 sm:grid-cols-2">
              <Campo id="socio-razon" label="Razón social" req error={ver("razon")} className="sm:col-span-2">
                <Input id="socio-razon" value={f.razon} onChange={(e) => set("razon", e.target.value)} placeholder="Almacén Los Boldos SpA" aria-invalid={!!ver("razon")} />
              </Campo>
              <Campo id="socio-rutemp" label="RUT de la empresa" req error={ver("rutEmpresa")} ok={rutValido(f.rutEmpresa)}>
                <Input id="socio-rutemp" value={f.rutEmpresa} onChange={(e) => set("rutEmpresa", escribirRut(e.target.value))} placeholder="76.123.456-7" aria-invalid={!!ver("rutEmpresa")} className="pr-9" />
              </Campo>
              <Campo id="socio-giro" label="Giro">
                <Input id="socio-giro" value={f.giro} onChange={(e) => set("giro", e.target.value)} placeholder="Venta de abarrotes" />
              </Campo>
              <Campo id="socio-correo" label="Correo para la factura" req error={ver("correo")} className="sm:col-span-2">
                <Input id="socio-correo" type="email" value={f.correo} onChange={(e) => set("correo", e.target.value)} placeholder="contacto@almacen.cl" aria-invalid={!!ver("correo")} />
              </Campo>
            </div>
          )}
        </Seccion>
      </form>

      <div className="flex flex-col-reverse gap-2 border-t bg-[#fbfaff] px-6 py-4 sm:flex-row sm:items-center">
        <p className="min-w-0 text-[12.5px] text-muted-foreground max-sm:text-center sm:mr-auto" role={errorServidor ? "alert" : undefined}>
          {errorServidor ? (
            <span className="font-medium text-[#b3122e]">{errorServidor}</span>
          ) : intento && hayError ? (
            <span className="flex items-center gap-1.5 font-medium text-[#b3122e]">
              <CircleAlert className="size-4" />
              Revisa lo marcado en rojo.
            </span>
          ) : editando ? (
            cambios ? (
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <span className="size-2 rounded-full bg-[#e0a100]" />
                {cambios} {cambios === 1 ? "cambio" : "cambios"} sin guardar
              </span>
            ) : (
              "Sin cambios"
            )
          ) : (
            <span className="max-sm:hidden">
              <kbd className="rounded border bg-white px-1 text-[11px]">Enter</kbd> para guardar
            </span>
          )}
        </p>
        <Button type="button" variant="ghost" className="h-10 rounded-xl max-sm:w-full" onClick={cerrar}>
          Cancelar
        </Button>
        {!editando && (
          <Button type="button" variant="outline" className="h-10 rounded-xl bg-white max-sm:w-full" disabled={guardando} onClick={() => guardar(true)}>
            Guardar y agregar otro
          </Button>
        )}
        <Button type="submit" form="socio-form" className="h-10 rounded-xl px-5 max-sm:w-full" disabled={guardando}>
          {guardando && <Loader2 className="animate-spin" />}
          {editando ? "Guardar cambios" : "Guardar socio"}
        </Button>
      </div>
    </>
  );
}

/* ─────────── Piezas ─────────── */

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-3 text-[13.5px] font-bold text-[#1d0f86]">{titulo}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Campo({
  id,
  label,
  req,
  error,
  ok,
  className,
  children,
}: {
  id: string;
  label: string;
  req?: boolean;
  error?: string;
  ok?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("relative", className)} data-campo-error={error ? "" : undefined}>
      <Label htmlFor={id} className="mb-1.5 text-[13px] font-semibold">
        {label}
        {req ? (
          <span className="text-[#b3122e]" aria-hidden="true">
            *
          </span>
        ) : (
          <span className="font-normal text-muted-foreground">(opcional)</span>
        )}
      </Label>
      <div className="relative [&_input]:h-10 [&_input]:rounded-lg [&_input[aria-invalid=true]]:border-[#e7a3ae] [&_input[aria-invalid=true]]:bg-[#fffafb]">
        {children}
        {ok && !error && <Check className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-[#1faa63]" />}
      </div>
      {error && (
        <p className="mt-1.5 flex items-center gap-1 text-[12.5px] text-[#b3122e]" role="alert">
          <CircleAlert className="size-3.5 flex-none" />
          {error}
        </p>
      )}
    </div>
  );
}

function Opciones({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: { v: string; l: string; d: string; i: React.ElementType }[];
}) {
  return (
    <div role="radiogroup" aria-label={label}>
      <p className="mb-1.5 text-[13px] font-semibold">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        {items.map(({ v, l, d, i: I }) => {
          const on = value === v;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(v)}
              className={cn(
                "flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                on ? "border-primary bg-[#f6f3ff]" : "bg-white hover:bg-muted/50"
              )}
            >
              <I className={cn("mt-0.5 size-4 flex-none", on ? "text-primary" : "text-muted-foreground")} />
              <span className="min-w-0">
                <span className={cn("block text-[13.5px] font-semibold", on && "text-[#1d0f86]")}>{l}</span>
                <span className="block text-[11.5px] leading-tight text-muted-foreground">{d}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
