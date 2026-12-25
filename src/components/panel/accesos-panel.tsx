"use client";

import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardList, Gauge, KeyRound, Loader2, MessageCircle, Phone, Search, UserCheck, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { aprobarSolicitud, consultarSolicitudes, rechazarSolicitud, resolverSolicitudClave } from "@/app/panel/socios/solicitudes/actions";
import { Modal } from "@/components/panel/boletas/dialogos";
import { RestablecerClaveDialog } from "@/components/panel/restablecer-clave-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INTERVALO_RAPIDO } from "@/lib/avisos-datos";
import { formatearRut, iniciales, tiempoRelativo } from "@/lib/formato";
import type { AccesoFila, EstadoAcceso } from "@/lib/solicitudes-comun";
import { cn } from "@/lib/utils";

type Pestana = "acceso" | "clave" | "historial";

const PESTANAS: { id: Pestana; texto: string; icono: LucideIcon }[] = [
  { id: "acceso", texto: "Piden acceso", icono: UserCheck },
  { id: "clave", texto: "Clave nueva", icono: KeyRound },
  { id: "historial", texto: "Historial", icono: ClipboardList },
];

const RESULTADO: Record<Exclude<EstadoAcceso, "pendiente">, { texto: string; clase: string }> = {
  aprobada: { texto: "Aprobada", clase: "bg-[#e3f9ee] text-[#0b7a46]" },
  rechazada: { texto: "Rechazada", clase: "bg-[#fdecef] text-[#b3122e]" },
  enviada: { texto: "Enlace enviado", clase: "bg-[#eef4ff] text-[#1d4b85]" },
  descartada: { texto: "Descartada", clase: "bg-[#f1effe] text-[#5f5a85]" },
};

const VACIO: Record<Pestana, string> = { acceso: "Nadie pide acceso", clave: "Nadie pide clave nueva", historial: "Sin historial todavía" };

const COLUMNAS = "lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_252px]";
const BOTON = "h-9 rounded-xl px-3.5 text-[13px] font-semibold";
const PILDORA = "inline-flex items-center rounded-full px-2.5 py-1 text-[12.5px] leading-4 font-semibold whitespace-nowrap";
const SIN_CONEXION = "No pudimos conectarnos. Inténtalo de nuevo.";

const sinTildes = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const soloRut = (s: string) => s.replace(/[.\-\s]/g, "").toLowerCase();

/** «+56 9 •••• 4821»: alcanza para reconocerlo sin dejar el número a la vista. */
function telefonoOculto(telefono: string) {
  const n = telefono.replace(/\D/g, "");
  return `${/^569\d{8}$/.test(n) ? "+56 9 " : ""}•••• ${n.slice(-4)}`;
}

const DIA_MES = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" });
function fechaCorta(fecha: Date) {
  return Date.now() - fecha.getTime() < 86_400_000 ? tiempoRelativo(fecha) : DIA_MES.format(fecha).replace(".", "");
}

/** Los socios que piden entrar al portal o una clave nueva, y lo que ya se resolvió. */
export function AccesosPanel({ inicial, comite }: { inicial: AccesoFila[]; comite: { nombre: string } }) {
  const cliente = useQueryClient();
  // Parte con lo que trajo el servidor y se actualiza sola: lo nuevo aparece sin recargar.
  const { data } = useQuery({ queryKey: ["accesos"], queryFn: () => consultarSolicitudes(), initialData: inicial, refetchInterval: INTERVALO_RAPIDO });

  const pendientes = {
    acceso: data.filter((s) => s.tipo === "acceso" && s.estado === "pendiente"),
    clave: data.filter((s) => s.tipo === "clave" && s.estado === "pendiente"),
  };

  // Abre donde hay algo que resolver.
  const [pestana, setPestana] = useState<Pestana>(pendientes.acceso.length === 0 && pendientes.clave.length > 0 ? "clave" : "acceso");
  const [busqueda, setBusqueda] = useState("");
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [rechazando, setRechazando] = useState<AccesoFila | null>(null);
  const [enviando, setEnviando] = useState<AccesoFila | null>(null);
  const [ocupadas, setOcupadas] = useState<string[]>([]);
  const [trabajando, iniciar] = useTransition();

  const base = pestana === "historial" ? data.filter((s) => s.estado !== "pendiente").sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()) : pendientes[pestana];
  const q = sinTildes(busqueda.trim());
  const qRut = soloRut(busqueda);
  const lista = q ? base.filter((s) => sinTildes(s.nombre).includes(q) || (qRut !== "" && soloRut(s.rut ?? "").includes(qRut))) : base;

  // Si otra persona de la directiva resolvió una marcada, deja de contar.
  const marcadas = pestana === "acceso" ? lista.filter((s) => elegidas.includes(s.id)).map((s) => s.id) : [];
  const todas = lista.length > 0 && marcadas.length === lista.length;

  /** El cambio se ve al instante; enseguida se vuelve a pedir la lista para confirmarlo. */
  function resuelta(id: string, estado: EstadoAcceso, motivoRechazo: string | null = null) {
    cliente.setQueryData<AccesoFila[]>(["accesos"], (d) => d?.map((s) => (s.id === id ? { ...s, estado, motivoRechazo, updatedAt: new Date() } : s)));
  }

  function aprobar(ids: string[]) {
    setOcupadas(ids);
    iniciar(async () => {
      const listas: string[] = [];
      let error: string | null = null;
      for (const id of ids) {
        const r = await aprobarSolicitud(id).catch(() => ({ ok: false as const, error: SIN_CONEXION }));
        if (r.ok) {
          listas.push(id);
          resuelta(id, "aprobada");
        } else {
          error = r.error;
        }
      }
      setOcupadas([]);
      setElegidas((e) => e.filter((id) => !listas.includes(id)));
      void cliente.invalidateQueries({ queryKey: ["accesos"] });
      if (listas.length === 1) toast.success("Acceso aprobado", { description: `${data.find((s) => s.id === listas[0])?.nombre ?? "El socio"} ya puede entrar.` });
      else if (listas.length > 1) toast.success(`${listas.length} accesos aprobados`);
      if (error) toast.error(ids.length > 1 ? `${ids.length - listas.length} sin aprobar. ${error}` : error);
    });
  }

  function rechazar(s: AccesoFila, motivo: string) {
    setOcupadas([s.id]);
    iniciar(async () => {
      const r = await rechazarSolicitud(s.id, motivo).catch(() => ({ ok: false as const, error: SIN_CONEXION }));
      setOcupadas([]);
      if (!r.ok) return void toast.error(r.error);
      setRechazando(null);
      resuelta(s.id, "rechazada", motivo || null);
      void cliente.invalidateQueries({ queryKey: ["accesos"] });
      toast.success("Solicitud rechazada", { description: s.nombre });
    });
  }

  function cerrarClave(s: AccesoFila, estado: "ATENDIDA" | "DESCARTADA") {
    // Copiar el enlace y además mandarlo por WhatsApp avisa dos veces: basta con cerrarla una.
    if (cliente.getQueryData<AccesoFila[]>(["accesos"])?.find((x) => x.id === s.id)?.estado !== "pendiente") return;
    setOcupadas([s.id]);
    iniciar(async () => {
      const r = await resolverSolicitudClave(s.id, estado).catch(() => ({ ok: false as const, error: SIN_CONEXION }));
      setOcupadas([]);
      if (!r.ok) return void toast.error(r.error);
      resuelta(s.id, estado === "ATENDIDA" ? "enviada" : "descartada");
      void cliente.invalidateQueries({ queryKey: ["accesos"] });
      toast.success(estado === "ATENDIDA" ? "Solicitud atendida" : "Aviso descartado", { description: s.nombre });
    });
  }

  return (
    <div>
      <div className="pb-5">
        <h1 className="text-[24px] leading-tight font-bold tracking-[-0.02em] text-[#1f1d33]">Accesos</h1>
        <p className="mt-0.5 text-[13.5px] text-[#77739a]">Socios que piden entrar al portal.</p>
      </div>

      <section data-tour="sol-tabla" className="overflow-hidden rounded-[20px] border border-[#ebe9f5] bg-white shadow-[0_1px_2px_rgb(29_15_134/0.04)]">
        <div role="tablist" aria-label="Tipo de solicitud" className="flex gap-1 border-b border-[#f0eef8] px-3 pt-1 sm:px-4">
          {PESTANAS.map(({ id, texto, icono: Icono }) => {
            const activa = pestana === id;
            const n = id === "historial" ? 0 : pendientes[id].length;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={activa}
                onClick={() => {
                  setPestana(id);
                  setElegidas([]);
                }}
                className={cn(
                  "-mb-px inline-flex h-11 items-center gap-1.5 border-b-2 px-2 text-[13.5px] font-semibold whitespace-nowrap outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-primary/20 sm:px-2.5",
                  activa ? "border-primary text-primary" : "border-transparent text-[#6f6b8f] hover:text-[#2a2745]"
                )}
              >
                <Icono className="size-4 max-sm:hidden" />
                {texto}
                {n > 0 ? <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums", activa ? "bg-primary text-white" : "bg-[#f1effa] text-[#6f6b8f]")}>{n}</span> : null}
              </button>
            );
          })}
        </div>

        <div className={cn("flex min-h-[60px] flex-wrap items-center gap-2 border-b px-3 py-3 transition-colors sm:px-4", marcadas.length ? "border-[#e4defd] bg-[#f7f5ff]" : "border-[#f0eef8]")}>
          {pestana === "acceso" && lista.length > 0 ? (
            <label className="flex h-9 cursor-pointer items-center gap-2.5 rounded-xl px-2 text-[13.5px] font-medium text-[#5f5a85] hover:bg-[#f1eefe]">
              <Checkbox
                checked={todas}
                indeterminate={marcadas.length > 0 && !todas}
                disabled={trabajando}
                onCheckedChange={() => setElegidas(todas ? [] : lista.map((s) => s.id))}
                aria-label="Marcar todas"
                className="data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-white"
              />
              {marcadas.length ? `${marcadas.length} ${marcadas.length === 1 ? "marcada" : "marcadas"}` : "Todas"}
            </label>
          ) : null}
          {marcadas.length ? (
            <div className="ml-auto flex items-center gap-2 animate-in fade-in">
              <Button variant="ghost" className={cn(BOTON, "text-[#6f6b8f]")} disabled={trabajando} onClick={() => setElegidas([])}>
                Cancelar
              </Button>
              <Button className={BOTON} disabled={trabajando} onClick={() => aprobar(marcadas)}>
                {trabajando ? <Loader2 className="animate-spin" /> : <Check />}
                Aprobar {marcadas.length}
              </Button>
            </div>
          ) : (
            <div className="flex h-9 w-full items-center rounded-xl border border-[#e6e4f1] bg-white pl-3 text-[#a19eba] focus-within:border-primary/60 focus-within:ring-[3px] focus-within:ring-primary/10 sm:ml-auto sm:max-w-72">
              <Search aria-hidden className="size-4 flex-none" />
              <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Nombre o RUT" aria-label="Buscar" className="h-full min-w-0 flex-1 bg-transparent px-2 text-[13.5px] text-[#1f1d33] outline-none placeholder:text-[#a19eba]" />
              {busqueda ? (
                <button type="button" onClick={() => setBusqueda("")} aria-label="Limpiar búsqueda" className="mr-1.5 grid size-6 place-items-center rounded-md text-[#8f8bab] hover:bg-[#f3f1fb]">
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          )}
        </div>

        {lista.length > 0 ? (
          <>
            <div className={cn("hidden gap-4 border-b border-[#f4f2fa] bg-[#fbfaff] px-5 py-2.5 text-[12px] font-semibold text-[#8f8bab] lg:grid", COLUMNAS)}>
              <span className={cn(pestana === "acceso" && "pl-7")}>Socio</span>
              <span>{pestana === "historial" ? "Resultado" : "Padrón"}</span>
              <span className="text-right">{pestana === "historial" ? "Fecha" : "Acción"}</span>
            </div>
            <ul className="divide-y divide-[#f2f0f9]">
              {lista.map((s) => (
                <Fila
                  key={`${s.tipo}-${s.id}`}
                  s={s}
                  marcada={marcadas.includes(s.id)}
                  ocupada={ocupadas.includes(s.id)}
                  bloqueada={trabajando}
                  onMarcar={(v) => setElegidas((e) => (v ? [...e, s.id] : e.filter((id) => id !== s.id)))}
                  onAprobar={() => aprobar([s.id])}
                  onRechazar={() => setRechazando(s)}
                  onEnviar={() => setEnviando(s)}
                  onDescartar={() => cerrarClave(s, "DESCARTADA")}
                />
              ))}
            </ul>
          </>
        ) : (
          <div className="grid place-items-center gap-3 px-6 py-16 text-center">
            <span aria-hidden className="grid size-12 place-items-center rounded-2xl bg-[#f3f1fb] text-[#9a97b5]">
              <UserCheck className="size-5" />
            </span>
            <p className="text-[14px] font-semibold text-[#2a2745]">{q ? "Sin resultados" : VACIO[pestana]}</p>
          </div>
        )}
      </section>

      {rechazando ? <RechazarDialog s={rechazando} guardando={trabajando} onCerrar={() => setRechazando(null)} onRechazar={(motivo) => rechazar(rechazando, motivo)} /> : null}
      {enviando ? (
        <RestablecerClaveDialog
          socio={{ id: enviando.socioId, nombre: enviando.nombre, rut: enviando.rut, telefono: enviando.telefono }}
          comite={comite}
          onEnviado={() => cerrarClave(enviando, "ATENDIDA")}
          onCerrar={() => setEnviando(null)}
        />
      ) : null}
    </div>
  );
}

function Fila({
  s,
  marcada,
  ocupada,
  bloqueada,
  onMarcar,
  onAprobar,
  onRechazar,
  onEnviar,
  onDescartar,
}: {
  s: AccesoFila;
  marcada: boolean;
  /** Esta fila se está guardando. */
  ocupada: boolean;
  /** Hay algo guardándose: no se empieza otra cosa. */
  bloqueada: boolean;
  onMarcar: (v: boolean) => void;
  onAprobar: () => void;
  onRechazar: () => void;
  onEnviar: () => void;
  onDescartar: () => void;
}) {
  const resultado = s.estado === "pendiente" ? null : RESULTADO[s.estado];
  return (
    <li
      className={cn(
        "relative grid grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-3 px-4 py-4 transition-colors sm:px-5 lg:min-h-[76px] lg:py-3",
        COLUMNAS,
        marcada ? "bg-[#f7f5ff]" : "hover:bg-[#fbfaff]"
      )}
    >
      <span aria-hidden className={cn("absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-primary transition-opacity", marcada ? "opacity-100" : "opacity-0")} />

      <div className="flex min-w-0 items-center gap-3">
        {!resultado && s.tipo === "acceso" ? <Checkbox checked={marcada} disabled={bloqueada} onCheckedChange={(v) => onMarcar(Boolean(v))} aria-label={`Marcar a ${s.nombre}`} /> : null}
        <span aria-hidden className={cn("grid size-10 flex-none place-items-center rounded-full text-[13px] font-bold transition-colors", marcada ? "bg-primary text-white" : "bg-[#efebff] text-[#3A0CE3]")}>
          {iniciales(s.nombre)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[14.5px] font-semibold text-[#1f1d33]">{s.nombre}</span>
          <span className="block truncate text-[12.5px] text-[#8f8bab] tabular-nums">
            {formatearRut(s.rut)}
            <span className={cn(resultado && "lg:hidden")}> · {resultado ? fechaCorta(s.updatedAt) : tiempoRelativo(s.createdAt)}</span>
          </span>
        </span>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2 max-lg:pl-[52px]">
        {resultado ? (
          <>
            <span className={cn(PILDORA, "gap-1.5", resultado.clase)}>
              <span aria-hidden className="size-1.5 rounded-full bg-current opacity-80" />
              {resultado.texto}
            </span>
            <span className="min-w-0 truncate text-[12.5px] text-[#8f8bab]" title={s.motivoRechazo ?? undefined}>
              {[s.tipo === "acceso" ? "Acceso" : "Clave nueva", s.por, s.motivoRechazo].filter(Boolean).join(" · ")}
            </span>
          </>
        ) : (
          <>
            <span className={cn(PILDORA, "gap-1 bg-[#e3f9ee] text-[#0b7a46]")}>
              <Check className="size-3.5" strokeWidth={2.6} />
              En el padrón
            </span>
            {s.medidor ? <Dato icono={Gauge}>{s.medidor}</Dato> : null}
            {s.tipo === "clave" ? <Dato icono={Phone}>{s.telefono ? telefonoOculto(s.telefono) : "Sin teléfono"}</Dato> : null}
            {s.tipo === "acceso" && s.direccion ? <span className="max-w-full truncate text-[12.5px] text-[#8f8bab]">{s.direccion}</span> : null}
          </>
        )}
      </div>

      {resultado ? (
        <span className="text-right text-[12.5px] text-[#8f8bab] max-lg:hidden">{fechaCorta(s.updatedAt)}</span>
      ) : (
        <div data-tour="sol-acciones" className="flex items-center justify-end gap-2 max-lg:pl-[52px]">
          <Button variant="outline" className={cn(BOTON, "max-sm:flex-1")} disabled={bloqueada} onClick={s.tipo === "acceso" ? onRechazar : onDescartar}>
            <X />
            {s.tipo === "acceso" ? "Rechazar" : "Descartar"}
          </Button>
          <Button className={cn(BOTON, "max-sm:flex-1 sm:w-[130px]")} disabled={bloqueada} onClick={s.tipo === "acceso" ? onAprobar : onEnviar}>
            {ocupada ? <Loader2 className="animate-spin" /> : s.tipo === "acceso" ? <Check /> : <MessageCircle />}
            {s.tipo === "acceso" ? "Aprobar" : "Enviar enlace"}
          </Button>
        </div>
      )}
    </li>
  );
}

function Dato({ icono: Icono, children }: { icono: LucideIcon; children: React.ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[#f5f4fa] px-2.5 text-[12.5px] font-medium whitespace-nowrap text-[#5f5a85] tabular-nums">
      <Icono aria-hidden className="size-3.5 text-[#a19eba]" />
      {children}
    </span>
  );
}

/** Rechazar no se puede deshacer: se confirma, y de paso queda anotado el motivo. */
function RechazarDialog({ s, guardando, onCerrar, onRechazar }: { s: AccesoFila; guardando: boolean; onCerrar: () => void; onRechazar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState("");
  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Rechazar solicitud"
      detalle={`${s.nombre} · ${formatearRut(s.rut)}`}
      pie={
        <>
          <Button variant="outline" disabled={guardando} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button variant="destructive" disabled={guardando} onClick={() => onRechazar(motivo.trim())}>
            {guardando ? <Loader2 className="animate-spin" /> : null}
            Rechazar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="motivo-rechazo">Motivo (opcional)</Label>
        <Input id="motivo-rechazo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: ya no pertenece al comité" />
      </div>
    </Modal>
  );
}
