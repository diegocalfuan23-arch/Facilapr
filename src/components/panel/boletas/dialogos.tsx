"use client";

/** Las ventanas de Boletas: crear o editar, deuda anterior, importar, imprimir y WhatsApp. */

import { useActionState, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, CircleAlert, FileSpreadsheet, Loader2, MessageCircle, Upload } from "lucide-react";
import {
  agregarDeudaAnterior,
  guardarBoleta,
  importarBoletas,
  type ResultadoAccion,
  type ResultadoImportacion,
} from "@/app/panel/boletas/actions";
import type { BoletaFila, SocioOpcion } from "@/components/panel/boletas-tabla";
import { SocioBuscador } from "@/components/panel/socio-buscador";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatearPeriodo, saldo } from "@/lib/boletas";
import { formatearTelefono } from "@/lib/formato";
import { cn } from "@/lib/utils";
import {
  boletaEstaVencida,
  mensajeBoleta,
  PLANTILLA_POR_DEFECTO,
  primerNombre,
  telefonoValidoParaWhatsApp,
  textoBoletaApi,
  textoBoletaVencidaApi,
  VARIABLES_PLANTILLA,
  type DatosComiteWhatsApp,
  type PlantillaBoleta,
} from "@/lib/whatsapp";

export const clp = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(n).toLocaleString("es-CL")}`;

type Tarifas = { cargoFijo: number; valorM3: number } | null;

const soloDigitos = (v: string) => v.replace(/\D/g, "").slice(0, 9);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (anio: number, mes: number, dia: number) => new Date(Date.UTC(anio, mes, dia, 12));
const nombreMes = (d: Date) => d.toLocaleDateString("es-CL", { month: "long", timeZone: "UTC" });

/** Desde el mes que viene hacia atrás, dos años, más los meses que ya tengan boletas. */
function mesesElegibles(extra: string[] = []) {
  const hoy = new Date();
  const claves = new Set(extra);
  for (let i = -1; i < 24; i++) claves.add(iso(utc(hoy.getFullYear(), hoy.getMonth() - i, 1)).slice(0, 7));
  return [...claves].sort().reverse();
}

/** Fechas típicas de vencimiento de un período "AAAA-MM". */
function sugerenciasPara(periodo: string) {
  const [y, m] = periodo.split("-").map(Number);
  if (!y || !m) return [];
  const veinte = utc(y, m, 20);
  return [
    { l: `20 de ${nombreMes(veinte)}`, v: iso(veinte) },
    { l: `Fin de ${nombreMes(veinte)}`, v: iso(utc(y, m + 1, 0)) },
    { l: `Fin de ${nombreMes(utc(y, m - 1, 1))}`, v: iso(utc(y, m, 0)) },
  ];
}

/* ─────────── Piezas comunes ─────────── */

export function Modal({
  abierto,
  onCerrar,
  titulo,
  detalle,
  children,
  pie,
  ancho,
  className,
}: {
  abierto: boolean;
  onCerrar: () => void;
  titulo: string;
  detalle?: string;
  children: React.ReactNode;
  pie?: React.ReactNode;
  ancho?: boolean;
  className?: string;
}) {
  return (
    <Dialog open={abierto} onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className={cn("flex max-h-[92dvh] flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:p-0", ancho ? "sm:max-w-[600px]" : "sm:max-w-[480px]", className)}>
        <div className="px-6 pt-6 pr-12">
          <DialogTitle className="text-[18px] font-bold text-[#1d0f86]">{titulo}</DialogTitle>
          <DialogDescription className={detalle ? "mt-0.5 text-[13.5px]" : "sr-only"}>{detalle ?? titulo}</DialogDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {pie ? (
          <div className="flex flex-col-reverse gap-2 border-t bg-[#fbfaff] px-6 py-4 sm:flex-row sm:items-center sm:justify-end [&_button]:h-10 [&_button]:rounded-xl max-sm:[&_button]:w-full">{pie}</div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Campo({ etiqueta, nota, htmlFor, className, children }: { etiqueta: string; nota?: string; htmlFor?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <Label htmlFor={htmlFor} className="mb-1.5 text-[13px] font-semibold">
        {etiqueta}
        {nota ? <span className="font-normal text-muted-foreground">{nota}</span> : null}
      </Label>
      {children}
    </div>
  );
}

function Segmentos<T extends string>({ valor, onCambio, opciones, etiqueta, className }: { valor: T; onCambio: (v: T) => void; opciones: (readonly [T, string])[]; etiqueta: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className={cn("flex w-full gap-1 rounded-xl bg-muted/60 p-1", className)}>
      {opciones.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          onClick={() => onCambio(v)}
          className={cn("h-9 flex-1 rounded-lg px-3 text-[13px] font-semibold", valor === v ? "bg-white text-[#1d0f86] shadow-sm" : "text-muted-foreground hover:bg-white/60")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

function MesSelect({ nombre, valor, onCambio, meses }: { nombre: string; valor: string; onCambio: (v: string) => void; meses: string[] }) {
  return (
    <Select name={nombre} value={valor || null} onValueChange={(v) => onCambio(String(v ?? ""))} items={meses.map((m) => ({ value: m, label: formatearPeriodo(m) }))}>
      <SelectTrigger className="w-full rounded-lg data-[size=default]:h-10">
        <SelectValue placeholder="Elige el mes" />
      </SelectTrigger>
      <SelectContent>
        {meses.map((m) => (
          <SelectItem key={m} value={m}>
            {formatearPeriodo(m)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Fecha({ nombre, valor, onCambio, sugerencias, requerida }: { nombre: string; valor: string; onCambio: (v: string) => void; sugerencias: { l: string; v: string }[]; requerida?: boolean }) {
  return (
    <div className="space-y-2">
      <Input type="date" name={nombre} value={valor} required={requerida} onChange={(e) => onCambio(e.target.value)} className="h-10 rounded-lg" />
      {sugerencias.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {sugerencias.map((s) => (
            <button
              key={s.v}
              type="button"
              onClick={() => onCambio(s.v)}
              className={cn("h-7 rounded-full border px-3 text-[12.5px]", valor === s.v ? "border-primary bg-[#f6f3ff] font-semibold text-primary" : "text-muted-foreground hover:bg-muted/50")}
            >
              {s.l}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function Fallo({ texto }: { texto: string }) {
  return (
    <p role="alert" className="flex items-center gap-1 text-[12.5px] text-[#b3122e]">
      <CircleAlert className="size-3.5 flex-none" />
      {texto}
    </p>
  );
}

function Pesos({ id, nombre, valor, onCambio, placeholder }: { id: string; nombre: string; valor: string; onCambio: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative">
      <span className="absolute inset-y-0 left-3 flex items-center text-[14px] text-muted-foreground">$</span>
      <Input id={id} name={nombre} inputMode="numeric" value={valor} placeholder={placeholder} onChange={(e) => onCambio(soloDigitos(e.target.value))} className="h-10 rounded-lg pl-7" />
    </div>
  );
}

/* ─────────── Nueva / editar boleta ─────────── */

export function BoletaForm({
  socios,
  tarifas: generales,
  tarifasComercial,
  boleta,
  onCerrar,
}: {
  socios: SocioOpcion[];
  tarifas: Tarifas;
  tarifasComercial: Tarifas;
  boleta?: BoletaFila;
  onCerrar: () => void;
}) {
  const cliente = useQueryClient();
  const [hoy] = useState(() => iso(new Date()));
  const [periodo, setPeriodo] = useState(boleta?.periodo ?? hoy.slice(0, 7));
  const [vence, setVence] = useState(() => (boleta ? iso(new Date(boleta.fechaVencimiento)) : (sugerenciasPara(hoy.slice(0, 7))[0]?.v ?? hoy)));
  const [modo, setModo] = useState<"lecturas" | "fijo">(boleta && boleta.lecturaAnterior === null ? "fijo" : "lecturas");
  const [ant, setAnt] = useState(String(boleta?.lecturaAnterior ?? ""));
  const [act, setAct] = useState(String(boleta?.lecturaActual ?? ""));
  const [monto, setMonto] = useState(String(boleta?.montoTotal ?? ""));
  const [obs, setObs] = useState(boleta?.observacion ?? "");
  const [uso, setUso] = useState<string>(socios.find((s) => s.id === boleta?.socioId)?.uso ?? "RESIDENCIAL");
  const tarifas = uso === "COMERCIAL" && tarifasComercial ? tarifasComercial : generales;
  const m3 = ant !== "" && act !== "" ? Number(act) - Number(ant) : null;
  const calculado = tarifas && m3 !== null && m3 >= 0 ? tarifas.cargoFijo + m3 * tarifas.valorM3 : null;

  // La emisión no se pide: se conserva la que tenía; en una nueva es hoy, o el vencimiento si ese ya pasó.
  const emision = boleta ? iso(new Date(boleta.fechaEmision)) : vence && vence < hoy ? vence : hoy;

  const [estado, accion, pendiente] = useActionState<ResultadoAccion | null, FormData>(async (prev, formData) => {
    const r = await guardarBoleta(prev, formData);
    if (r.ok) {
      toast.success(boleta ? "Boleta actualizada" : "Boleta creada");
      void cliente.invalidateQueries({ queryKey: ["boletas"] });
      onCerrar();
    }
    return r;
  }, null);

  return (
    <Modal abierto onCerrar={onCerrar} titulo={boleta ? "Editar boleta" : "Nueva boleta"} detalle={boleta ? `${boleta.socioNombre} · ${formatearPeriodo(boleta.periodo)}` : "El monto se calcula con las lecturas."} ancho>
      <form action={accion} className="grid gap-4 sm:grid-cols-2">
        {boleta ? <input type="hidden" name="boletaId" value={boleta.id} /> : null}
        <input type="hidden" name="fechaEmision" value={emision} />
        {boleta ? (
          <input type="hidden" name="socioId" value={boleta.socioId} />
        ) : (
          <div className="sm:col-span-2">
            <SocioBuscador
              socios={socios}
              onElegir={(s) => {
                setUso(s?.uso ?? "RESIDENCIAL");
                setAnt(s?.ultimaLectura != null ? String(s.ultimaLectura) : "");
              }}
            />
          </div>
        )}
        <Campo etiqueta="Período">
          <MesSelect
            nombre="periodo"
            valor={periodo}
            meses={mesesElegibles(boleta ? [boleta.periodo] : [])}
            onCambio={(p) => {
              setPeriodo(p);
              if (!boleta) setVence(sugerenciasPara(p)[0]?.v ?? vence);
            }}
          />
        </Campo>
        <Campo etiqueta="Vence">
          <Fecha nombre="fechaVencimiento" valor={vence} onCambio={setVence} sugerencias={sugerenciasPara(periodo).slice(0, 2)} requerida />
        </Campo>

        <Segmentos
          etiqueta="Cómo calcular"
          className="sm:col-span-2"
          valor={modo}
          onCambio={setModo}
          opciones={[
            ["lecturas", "Con lecturas"],
            ["fijo", "Monto fijo"],
          ]}
        />

        {modo === "lecturas" ? (
          <>
            <Campo etiqueta="Lectura anterior" htmlFor="b-ant">
              <Input id="b-ant" name="lecturaAnterior" inputMode="numeric" value={ant} onChange={(e) => setAnt(soloDigitos(e.target.value))} placeholder="1200" className="h-10 rounded-lg" />
            </Campo>
            <Campo etiqueta="Lectura actual" htmlFor="b-act">
              <Input id="b-act" name="lecturaActual" inputMode="numeric" value={act} onChange={(e) => setAct(soloDigitos(e.target.value))} placeholder="1215" className="h-10 rounded-lg" />
            </Campo>
            <div className={cn("flex items-center justify-between rounded-xl border px-4 py-3 sm:col-span-2", calculado !== null ? "border-[#c9eedb] bg-[#f3fcf7]" : "bg-[#fbfaff]")}>
              <span className="text-[13px] text-muted-foreground">
                {m3 === null ? (
                  "Total"
                ) : m3 < 0 ? (
                  <span className="font-medium text-[#b3122e]">La actual es menor que la anterior.</span>
                ) : (
                  <>
                    <b className="text-foreground">{m3} m³</b>
                    {tarifas ? " · cargo fijo + consumo" : ""}
                  </>
                )}
              </span>
              <span className="text-[20px] font-bold">{calculado !== null ? clp(calculado) : "—"}</span>
            </div>
            {tarifas ? null : (
              <Campo etiqueta="Monto" htmlFor="b-monto" className="sm:col-span-2">
                <Pesos id="b-monto" nombre="montoTotal" valor={monto} onCambio={setMonto} placeholder="9250" />
              </Campo>
            )}
          </>
        ) : (
          <Campo etiqueta="Monto" htmlFor="b-monto" className="sm:col-span-2">
            <Pesos id="b-monto" nombre="montoTotal" valor={monto} onCambio={setMonto} placeholder="9250" />
          </Campo>
        )}

        <Campo etiqueta="Observación " nota="(opcional)" htmlFor="b-obs" className="sm:col-span-2">
          <Textarea id="b-obs" name="observacion" rows={2} maxLength={300} value={obs} onChange={(e) => setObs(e.target.value)} className="resize-none rounded-lg" />
        </Campo>

        {estado && !estado.ok ? (
          <div className="sm:col-span-2">
            <Fallo texto={estado.error} />
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" className="h-10 rounded-xl" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pendiente} className="h-10 rounded-xl px-5">
            {pendiente ? <Loader2 className="animate-spin" /> : null}
            {boleta ? "Guardar cambios" : "Crear boleta"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ─────────── Deuda anterior ─────────── */

export function DeudaDialog({ socios, onCerrar }: { socios: SocioOpcion[]; onCerrar: () => void }) {
  const cliente = useQueryClient();
  const [periodo, setPeriodo] = useState("");
  const [vence, setVence] = useState("");
  const [monto, setMonto] = useState("");
  const [estado, accion, pendiente] = useActionState<ResultadoAccion | null, FormData>(async (prev, formData) => {
    const r = await agregarDeudaAnterior(prev, formData);
    if (r.ok) {
      toast.success("Deuda registrada");
      void cliente.invalidateQueries({ queryKey: ["boletas"] });
      onCerrar();
    }
    return r;
  }, null);

  return (
    <Modal abierto onCerrar={onCerrar} titulo="Deuda anterior" detalle="Lo que el socio debía antes de usar Facilapr.">
      <form action={accion} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <SocioBuscador socios={socios} />
        </div>
        <Campo etiqueta="Mes">
          <MesSelect
            nombre="periodo"
            valor={periodo}
            meses={mesesElegibles()}
            onCambio={(p) => {
              setPeriodo(p);
              setVence(sugerenciasPara(p)[0]?.v ?? "");
            }}
          />
        </Campo>
        <Campo etiqueta="Monto" htmlFor="d-monto">
          <Pesos id="d-monto" nombre="montoTotal" valor={monto} onCambio={setMonto} placeholder="15000" />
        </Campo>
        <Campo etiqueta="Venció el " nota="(opcional)" className="sm:col-span-2">
          <Fecha nombre="fechaVencimiento" valor={vence} onCambio={setVence} sugerencias={sugerenciasPara(periodo)} />
        </Campo>
        {estado && !estado.ok ? (
          <div className="sm:col-span-2">
            <Fallo texto={estado.error} />
          </div>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:col-span-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" className="h-10 rounded-xl" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={pendiente} className="h-10 rounded-xl px-5">
            {pendiente ? <Loader2 className="animate-spin" /> : null}
            Registrar deuda
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ─────────── Importar ─────────── */

export function ImportarDialog({ onCerrar }: { onCerrar: () => void }) {
  const cliente = useQueryClient();
  const [archivo, setArchivo] = useState("");
  const [encima, setEncima] = useState(false);
  const [mes, setMes] = useState("");
  const entrada = useRef<HTMLInputElement>(null);
  const [estado, accion, pendiente] = useActionState<ResultadoImportacion | null, FormData>(async (prev, formData) => {
    const r = await importarBoletas(prev, formData);
    if (r.ok) {
      void cliente.invalidateQueries({ queryKey: ["boletas"] });
      // Con filas omitidas la ventana queda abierta para verlas.
      if (r.omitidas.length === 0) {
        toast.success(`${r.creadas} creadas · ${r.actualizadas} actualizadas${r.pagosRegistrados ? ` · ${r.pagosRegistrados} pagos` : ""}`);
        onCerrar();
      }
    }
    return r;
  }, null);

  return (
    <Modal abierto onCerrar={onCerrar} titulo="Importar boletas" detalle="Desde un CSV o Excel.">
      <form action={accion} className="space-y-4">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setEncima(true);
          }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => {
            e.preventDefault();
            setEncima(false);
            const f = e.dataTransfer.files[0];
            if (!f || !/\.(csv|xlsx)$/i.test(f.name) || !entrada.current) return;
            entrada.current.files = e.dataTransfer.files;
            setArchivo(f.name);
          }}
          className={cn(
            "flex w-full cursor-pointer flex-col items-center rounded-xl border-2 border-dashed px-4 py-7 text-center focus-within:border-primary",
            encima ? "border-primary bg-[#f6f3ff]" : archivo ? "border-[#9fdcbd] bg-[#f3fcf7]" : "border-[#d9d4ee] hover:bg-muted/40"
          )}
        >
          {archivo ? <FileSpreadsheet className="size-8 text-[#0b7a46]" /> : <Upload className="size-7 text-primary" />}
          <span className="mt-2 text-[14px] font-semibold break-all">{archivo || "Arrastra el archivo o elígelo"}</span>
          <span className="text-[12.5px] text-muted-foreground">{archivo ? "Toca para cambiarlo" : ".csv o .xlsx"}</span>
          <input ref={entrada} type="file" name="archivo" accept=".csv,.xlsx" className="sr-only" onChange={(e) => setArchivo(e.target.files?.[0]?.name ?? "")} />
        </label>

        <Campo etiqueta="Mes " nota="(opcional)">
          <MesSelect nombre="periodo" valor={mes} onCambio={setMes} meses={mesesElegibles()} />
        </Campo>

        <details className="rounded-xl border px-4 py-3 text-[12.5px] text-muted-foreground">
          <summary className="cursor-pointer text-[13px] font-semibold text-foreground">Columnas del archivo</summary>
          <p className="mt-2">
            <b className="text-foreground">Obligatorias:</b> <code>rut</code> (o <code>numeroCliente</code>) y <code>periodo</code> (si no eliges el mes).
          </p>
          <p className="mt-2">
            <b className="text-foreground">Opcionales:</b> <code>monto</code>, <code>vencimiento</code>, <code>emision</code>, <code>lecturaAnterior</code>, <code>lecturaActual</code>, <code>pagado</code>, <code>fechaPago</code>, <code>medioPago</code>.
          </p>
          <p className="mt-2">Reimportar un mes actualiza sus boletas sin duplicar ni borrar pagos.</p>
        </details>

        {estado && !estado.ok ? <Fallo texto={estado.error} /> : null}
        {estado?.ok ? (
          <div className="rounded-xl border border-[#c9eedb] bg-[#f3fcf7] p-4 text-[13px]">
            <p className="font-semibold text-[#0b7a46]">
              {estado.creadas} creadas · {estado.actualizadas} actualizadas
              {estado.pagosRegistrados ? ` · ${estado.pagosRegistrados} pagos` : ""}
            </p>
            <p className="mt-2 text-muted-foreground">{estado.omitidas.length} filas omitidas</p>
            <ul className="mt-1 max-h-40 overflow-y-auto text-[12.5px] text-muted-foreground">
              {estado.omitidas.map((o) => (
                <li key={o.linea}>
                  Línea {o.linea}: {o.motivo}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="ghost" className="h-10 rounded-xl" onClick={onCerrar}>
            {estado?.ok ? "Cerrar" : "Cancelar"}
          </Button>
          <Button type="submit" disabled={pendiente || !archivo} className="h-10 rounded-xl px-5">
            {pendiente ? <Loader2 className="animate-spin" /> : null}
            Importar
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/* ─────────── Imprimir recibos ─────────── */

export function ImprimirDialog({ boletas, onCerrar }: { boletas: BoletaFila[]; onCerrar: () => void }) {
  const meses = [...new Set(boletas.map((b) => b.periodo))].sort().reverse();
  const [mes, setMes] = useState(meses[0] ?? "");
  const [soloSin, setSoloSin] = useState(false);
  const n = boletas.filter((b) => b.periodo === mes && (!soloSin || !telefonoValidoParaWhatsApp(b.socioTelefono))).length;

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Imprimir recibos"
      detalle="Para entregar en mano."
      pie={
        <>
          <Button variant="ghost" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            className="px-5"
            disabled={n === 0}
            onClick={() => {
              window.open(`/recibos/periodo/${mes}/pdf${soloSin ? "?sinWhatsapp=1" : ""}`, "_blank", "noopener");
              onCerrar();
            }}
          >
            Descargar {n} recibos
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Campo etiqueta="Mes">
          <MesSelect nombre="mes" valor={mes} onCambio={setMes} meses={meses} />
        </Campo>
        <label className="flex items-center gap-3 rounded-xl border p-3.5">
          <span className="flex-1 text-[13.5px]">
            <b className="block">Solo sin WhatsApp</b>
            <span className="text-[12.5px] text-muted-foreground">Socios sin teléfono</span>
          </span>
          <Switch checked={soloSin} onCheckedChange={setSoloSin} />
        </label>
      </div>
    </Modal>
  );
}

/* ─────────── Enviar por WhatsApp ─────────── */

type Envio = {
  enviadas: Set<string>;
  enviando: Set<string>;
  onEnviar: (b: BoletaFila) => void;
};

/** Todas las por cobrar del filtro. */
export function WhatsAppDialog({
  boletas,
  enviadas,
  enviando,
  onEnviar,
  automatico,
  restantes,
  enLote,
  onEnviarTodas,
  onDetener,
  onCerrar,
}: Envio & {
  boletas: BoletaFila[];
  automatico: boolean;
  /** Mensajes que quedan este mes; null si no hay tope. */
  restantes: number | null;
  enLote: boolean;
  onEnviarTodas: (lista: BoletaFila[]) => void;
  onDetener: () => void;
  onCerrar: () => void;
}) {
  const [vista, setVista] = useState<"pendientes" | "enviadas">("pendientes");
  const conTelefono = boletas.filter((b) => telefonoValidoParaWhatsApp(b.socioTelefono));
  const sinTelefono = boletas.length - conTelefono.length;
  const pendientes = conTelefono.filter((b) => !enviadas.has(b.id));
  const hechas = conTelefono.filter((b) => enviadas.has(b.id));
  const lista = vista === "pendientes" ? pendientes : hechas;

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      ancho
      titulo="Enviar por WhatsApp"
      detalle={automatico ? "Con el PDF y un botón para pagar." : "Con el enlace al PDF."}
      pie={
        <>
          {automatico && restantes !== null ? (
            <span className="mr-auto text-[12.5px] text-muted-foreground max-sm:text-center">
              Quedan <b className="text-foreground">{restantes}</b> mensajes
            </span>
          ) : null}
          <Button variant="ghost" onClick={onCerrar}>
            Cerrar
          </Button>
          {enLote ? (
            <Button variant="destructive" onClick={onDetener}>
              Detener
            </Button>
          ) : null}
          {automatico ? (
            <Button className="px-5" disabled={enLote || pendientes.length === 0} onClick={() => onEnviarTodas(conTelefono)}>
              {enLote ? <Loader2 className="animate-spin" /> : <MessageCircle />}
              {enLote ? "Enviando…" : `Enviar ${pendientes.length}`}
            </Button>
          ) : null}
        </>
      }
    >
      <Segmentos
        etiqueta="Vista"
        className="mb-3"
        valor={vista}
        onCambio={setVista}
        opciones={[
          ["pendientes", `Por enviar · ${pendientes.length}`],
          ["enviadas", `Enviadas · ${hechas.length}`],
        ]}
      />
      <ul className="divide-y rounded-xl border">
        {lista.map((b) => (
          <li key={b.id} className="flex items-center gap-3 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-semibold">{b.socioNombre}</p>
              <p className="truncate text-[12px] text-muted-foreground">
                {formatearPeriodo(b.periodo)} · {clp(saldo(b.montoTotal, b.montoPagado))}
              </p>
            </div>
            <Button size="sm" variant={enviadas.has(b.id) ? "outline" : "default"} className="h-8 rounded-lg" disabled={enviando.has(b.id) || (enLote && !enviadas.has(b.id))} onClick={() => onEnviar(b)}>
              {enviando.has(b.id) ? <Loader2 className="animate-spin" /> : enviadas.has(b.id) ? <Check className="text-[#1faa63]" /> : <MessageCircle />}
              {enviadas.has(b.id) ? "Reenviar" : "Enviar"}
            </Button>
          </li>
        ))}
        {lista.length === 0 ? <li className="px-4 py-10 text-center text-[13.5px] text-muted-foreground">{vista === "pendientes" ? "No queda nada por enviar." : "Aún no hay enviadas."}</li> : null}
      </ul>
      {sinTelefono > 0 ? <p className="mt-3 text-[12.5px] text-[#b3122e]">{sinTelefono} sin teléfono válido</p> : null}
    </Modal>
  );
}

/** Una sola boleta, con la vista de cómo le llega al socio. */
export function EnviarUnoDialog({
  boleta: b,
  enviadas,
  enviando,
  onEnviar,
  comite,
  plantilla,
  onPlantilla,
  automatico,
  plantillaBoleta,
  vencidaActiva,
  onCerrar,
}: Envio & {
  boleta: BoletaFila;
  comite: DatosComiteWhatsApp;
  plantilla: string;
  onPlantilla: (texto: string) => void;
  /** Envío por la API: el texto es el de la plantilla aprobada por Meta, no se edita. */
  automatico: boolean;
  plantillaBoleta: PlantillaBoleta;
  vencidaActiva: boolean;
  onCerrar: () => void;
}) {
  const [editar, setEditar] = useState(false);
  const [ahora] = useState(() => Date.now());
  const nombre = primerNombre(b.socioNombre);
  const ya = enviadas.has(b.id);
  const vencida = automatico && vencidaActiva && boletaEstaVencida(b, ahora);

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo={ya ? "Reenviar por WhatsApp" : "Enviar por WhatsApp"}
      detalle={`Así le llega a ${nombre}.`}
      pie={
        <>
          <span className="mr-auto text-[12.5px] text-muted-foreground max-sm:text-center">{b.socioTelefono ? formatearTelefono(b.socioTelefono) : ""}</span>
          <Button variant="ghost" onClick={onCerrar}>
            Cerrar
          </Button>
          <Button className="px-5" disabled={enviando.has(b.id)} onClick={() => onEnviar(b)}>
            {enviando.has(b.id) ? <Loader2 className="animate-spin" /> : ya ? <Check /> : <MessageCircle />}
            {ya ? "Reenviar" : "Enviar"}
          </Button>
        </>
      }
    >
      <div className="rounded-2xl bg-[#efeae2] p-3 sm:p-4">
        <div className="ml-auto max-w-[400px]">
          <div className="rounded-xl rounded-tr-sm bg-[#d9fdd3] px-3.5 py-2.5 text-[13.5px] leading-relaxed break-words whitespace-pre-wrap text-[#111b21] shadow-[0_1px_0.5px_rgb(0_0_0/0.13)]">
            {vencida ? textoBoletaVencidaApi(comite, b) : automatico ? textoBoletaApi(comite, b, plantillaBoleta) : mensajeBoleta(comite, b, plantilla)}
          </div>
          {automatico && !vencida ? <div className="mt-1 rounded-xl bg-white py-2.5 text-center text-[13.5px] font-medium text-[#027eb5] shadow-[0_1px_0.5px_rgb(0_0_0/0.13)]">Ver y pagar mi cuenta</div> : null}
        </div>
      </div>

      {automatico ? null : (
        <div className="mt-3">
          <button type="button" onClick={() => setEditar((v) => !v)} className="text-[12.5px] font-semibold text-primary hover:underline">
            {editar ? "Ocultar editor" : "Editar mensaje"}
          </button>
          {editar ? (
            <div className="mt-2 space-y-2">
              <Textarea aria-label="Mensaje" rows={9} value={plantilla} onChange={(e) => onPlantilla(e.target.value)} className="text-[13px] leading-relaxed" />
              <div className="flex flex-wrap gap-1.5">
                {VARIABLES_PLANTILLA.map((v) => (
                  <button key={v.nombre} type="button" title={v.ayuda} onClick={() => onPlantilla(`${plantilla}{${v.nombre}}`)} className="rounded-full border bg-muted/50 px-2 py-0.5 font-mono text-[11.5px] text-muted-foreground hover:bg-muted">
                    {`{${v.nombre}}`}
                  </button>
                ))}
                {plantilla !== PLANTILLA_POR_DEFECTO ? (
                  <button type="button" onClick={() => onPlantilla(PLANTILLA_POR_DEFECTO)} className="ml-auto text-[12.5px] font-semibold text-primary hover:underline">
                    Restablecer
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
