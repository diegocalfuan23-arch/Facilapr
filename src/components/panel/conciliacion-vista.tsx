"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight, EyeOff, Link2, Loader2, MoreHorizontal, NotebookPen, Trash2, Undo2, Upload, UserCheck } from "lucide-react";
import {
  borrarLineas,
  conciliar,
  conciliarVarias,
  desconciliar,
  ignorar,
  importarCartola,
  registrarEnCaja,
  registrarPagoDesdeLinea,
  type ResultadoConciliacion,
} from "@/app/panel/conciliacion/actions";
import type { DatosConciliacion, ItemLibro, LineaConciliacion, SocioConciliacion } from "@/lib/conciliacion";
import { nombreMes, mesVecino } from "@/lib/finanzas-comun";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirmar } from "@/components/ui/confirmar";
import { cn } from "@/lib/utils";

const GRIS = "text-[#5B5970]";
const clp = (n: number) => `${n < 0 ? "−" : ""}$${Math.abs(Math.round(n)).toLocaleString("es-CL")}`;
const fechaCorta = (f: string) => `${f.slice(8, 10)}-${f.slice(5, 7)}`;
const FILA = "grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-4 sm:grid-cols-[64px_minmax(0,1fr)_120px_minmax(0,260px)] sm:px-6";

/**
 * La cartola del banco contra el libro del comité. Arriba, los saldos de los dos y la diferencia; abajo, cada línea de
 * la cartola con lo que le corresponde en el libro (o la sugerencia de qué podría ser) y, al final, lo anotado como
 * pasado por el banco que la cartola no trae.
 */
export function ConciliacionVista({ datos, soloLectura }: { datos: DatosConciliacion; soloLectura: boolean }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [enlazando, setEnlazando] = useState<LineaConciliacion | null>(null);
  const [anotando, setAnotando] = useState<LineaConciliacion | null>(null);
  const [pagando, setPagando] = useState<LineaConciliacion | null>(null);
  // Un PDF con clave: se guarda el archivo mientras se pide la clave.
  const [conClave, setConClave] = useState<{ archivo: File; error: string } | null>(null);
  const archivoRef = useRef<HTMLInputElement>(null);
  const { confirmar, dialogo } = useConfirmar();

  const { mes, lineas, sinCartola, saldoBanco, saldoLibro, alDia } = datos;
  const sugeridas = lineas.filter((l) => l.estado === "PENDIENTE" && l.sugerencia);
  const pendientes = lineas.filter((l) => l.estado === "PENDIENTE").length;
  const diferencia = saldoBanco !== null && saldoLibro !== null ? saldoBanco - saldoLibro : null;

  function correr(clave: string, accion: () => Promise<ResultadoConciliacion>, exito?: string) {
    setOcupada(clave);
    iniciar(async () => {
      const r = await accion().catch(() => ({ ok: false as const, error: "No pudimos guardar. Revisa tu conexión." }));
      setOcupada(null);
      if (!r.ok) return void toast.error(r.error);
      if (r.mensaje || exito) toast.success(r.mensaje ?? exito);
      if (r.mes && r.mes !== mes) router.push(`/panel/conciliacion?mes=${r.mes}`);
      else router.refresh();
    });
  }

  function subir(archivo: File, clave?: string) {
    const datosForm = new FormData();
    datosForm.set("archivo", archivo);
    if (clave) datosForm.set("clave", clave);
    setOcupada("__subir");
    iniciar(async () => {
      const r = await importarCartola(datosForm).catch(() => ({ ok: false as const, error: "No pudimos subir la cartola. Revisa tu conexión." }));
      setOcupada(null);
      if (!r.ok) {
        if ("pideClave" in r && r.pideClave) return setConClave({ archivo, error: r.error });
        return void toast.error(r.error);
      }
      setConClave(null);
      if (r.mensaje) toast.success(r.mensaje);
      if (r.mes && r.mes !== mes) router.push(`/panel/conciliacion?mes=${r.mes}`);
      else router.refresh();
    });
  }

  const irA = (delta: number) => router.push(`/panel/conciliacion?mes=${mesVecino(mes, delta)}`);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Mes anterior" onClick={() => irA(-1)}>
            <ChevronLeft />
          </Button>
          <span className="min-w-36 text-center text-[15px] font-semibold capitalize">{nombreMes(mes)}</span>
          <Button variant="outline" size="icon" aria-label="Mes siguiente" onClick={() => irA(1)}>
            <ChevronRight />
          </Button>
        </div>
        {!soloLectura && (
          <>
            <input
              ref={archivoRef}
              type="file"
              accept=".csv,.xlsx,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) subir(f);
              }}
            />
            <Button onClick={() => archivoRef.current?.click()} disabled={pendiente}>
              {ocupada === "__subir" ? <Loader2 className="animate-spin" /> : <Upload />}
              Subir cartola
            </Button>
          </>
        )}
      </div>

      <Card className="grid grid-cols-2 gap-4 p-6 sm:grid-cols-4">
        <Dato titulo="Según el banco" valor={saldoBanco === null ? "—" : clp(saldoBanco)} nota={alDia ? `al ${fechaCorta(alDia)}` : "sin saldo en la cartola"} />
        <Dato titulo="Según el libro" valor={saldoLibro === null ? "—" : clp(saldoLibro)} nota={saldoLibro === null ? "falta el saldo inicial en Caja" : alDia ? `al ${fechaCorta(alDia)}` : ""} />
        <Dato
          titulo="Diferencia"
          valor={diferencia === null ? "—" : clp(diferencia)}
          nota={diferencia === null ? "" : diferencia === 0 ? "cuadra" : "por revisar"}
          tono={diferencia === null ? undefined : diferencia === 0 ? "ok" : "mal"}
        />
        <Dato titulo="Pendientes" valor={String(pendientes)} nota={`de ${lineas.length} ${lineas.length === 1 ? "línea" : "líneas"}`} />
      </Card>

      {!soloLectura && sugeridas.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-[#F4F3F9] px-4 py-2">
          <span className="text-[14px]">
            {sugeridas.length} {sugeridas.length === 1 ? "línea coincide" : "líneas coinciden"} con el libro
          </span>
          <Button
            variant="outline"
            disabled={pendiente}
            onClick={() => correr("__todas", () => conciliarVarias(sugeridas.map((l) => ({ lineaId: l.id, clave: l.sugerencia!.clave }))))}
          >
            {ocupada === "__todas" ? <Loader2 className="animate-spin" /> : <Check />}
            Conciliar todas
          </Button>
        </div>
      )}

      <Card className="gap-0 overflow-hidden p-0">
        {lineas.length === 0 ? (
          <p className={cn("px-6 py-8 text-center text-[14px]", GRIS)}>Sin cartola en {nombreMes(mes)}. Súbela en Excel, CSV o PDF.</p>
        ) : (
          <ul className="divide-y divide-[#F0EEF6]">
            {lineas.map((l) => (
              <li key={l.id} className={FILA}>
                <span className={cn("text-[13px] tabular-nums", GRIS)}>{fechaCorta(l.fecha)}</span>
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-medium">{l.descripcion}</p>
                  {l.documento && <p className={cn("text-[12px] tabular-nums", GRIS)}>N.º {l.documento}</p>}
                </div>
                <span className={cn("text-right text-[14px] font-semibold tabular-nums", l.monto > 0 && "text-[#0A7A52]")}>{clp(l.monto)}</span>
                <div className="col-span-3 flex items-center justify-end gap-2 sm:col-span-1">
                  <Estado linea={l} />
                  {!soloLectura && (
                    <Acciones
                      linea={l}
                      ocupada={ocupada === l.id}
                      deshabilitado={pendiente}
                      onConciliar={() => correr(l.id, () => conciliar(l.id, l.sugerencia!.clave))}
                      onEnlazar={() => setEnlazando(l)}
                      onAnotar={() => setAnotando(l)}
                      onPagar={() => setPagando(l)}
                      onIgnorar={() => correr(l.id, () => ignorar(l.id))}
                      onDeshacer={() => correr(l.id, () => desconciliar(l.id))}
                      onBorrar={async () => {
                        if (!(await confirmar({ titulo: "¿Borrar esta línea?", boton: "Borrar" }))) return;
                        correr(l.id, () => borrarLineas([l.id]));
                      }}
                    />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {sinCartola.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold">En el libro, no en la cartola</h2>
          <Card className="gap-0 overflow-hidden p-0">
            <ul className="divide-y divide-[#F0EEF6]">
              {sinCartola.map((i) => (
                <li key={i.clave} className="grid grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-4 px-4 py-4 sm:grid-cols-[64px_minmax(0,1fr)_120px] sm:px-6">
                  <span className={cn("text-[13px] tabular-nums", GRIS)}>{fechaCorta(i.fecha)}</span>
                  <p className="truncate text-[14px]">{i.texto}</p>
                  <span className="text-right text-[14px] font-semibold tabular-nums">{clp(i.monto)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {enlazando && (
        <EnlazarDialog
          linea={enlazando}
          disponibles={datos.disponibles}
          onCerrar={() => setEnlazando(null)}
          onElegir={(clave) => {
            const id = enlazando.id;
            setEnlazando(null);
            correr(id, () => conciliar(id, clave), "Línea conciliada");
          }}
        />
      )}
      {pagando && (
        <PagoSocioDialog
          linea={pagando}
          socios={datos.socios}
          onCerrar={() => setPagando(null)}
          onRegistrar={(socioId) => {
            const id = pagando.id;
            setPagando(null);
            correr(id, () => registrarPagoDesdeLinea(id, socioId));
          }}
        />
      )}
      {anotando && (
        <AnotarDialog
          linea={anotando}
          onCerrar={() => setAnotando(null)}
          onGuardar={(concepto) => {
            const id = anotando.id;
            setAnotando(null);
            correr(id, () => registrarEnCaja(id, concepto), "Anotado en Caja");
          }}
        />
      )}
      {conClave && (
        <ClaveDialog
          error={conClave.error}
          ocupado={ocupada === "__subir"}
          onCerrar={() => setConClave(null)}
          onAbrir={(clave) => subir(conClave.archivo, clave)}
        />
      )}
      {dialogo}
    </>
  );
}

function Dato({ titulo, valor, nota, tono }: { titulo: string; valor: string; nota: string; tono?: "ok" | "mal" }) {
  return (
    <div className="min-w-0">
      <p className={cn("text-[13px]", GRIS)}>{titulo}</p>
      <p className={cn("text-[24px] leading-tight font-semibold tabular-nums", tono === "ok" && "text-[#0A7A52]", tono === "mal" && "text-[#C0362C]")}>{valor}</p>
      {nota && <p className={cn("text-[12px]", GRIS)}>{nota}</p>}
    </div>
  );
}

function Estado({ linea: l }: { linea: LineaConciliacion }) {
  if (l.estado === "CONCILIADA" && l.enlace) {
    return (
      <span className={cn("flex min-w-0 items-center gap-1 text-[13px]", GRIS)}>
        <Check className="size-4 shrink-0 text-[#0A7A52]" aria-label="Conciliada" />
        <span className="truncate">{l.enlace.texto}</span>
      </span>
    );
  }
  if (l.estado === "IGNORADA") return <span className={cn("text-[13px]", GRIS)}>Ignorada</span>;
  if (l.sugerencia) {
    return (
      <span className="min-w-0 truncate text-[13px]" title={l.sugerencia.texto}>
        ¿{l.sugerencia.texto}?
      </span>
    );
  }
  if (l.socioSugerido) {
    return (
      <span className="min-w-0 truncate text-[13px]" title={l.socioSugerido.nombre}>
        {l.socioSugerido.nombre} · sin pago registrado
      </span>
    );
  }
  return <span className="text-[13px] font-medium text-[#B86400]">Sin registro</span>;
}

function Acciones(p: {
  linea: LineaConciliacion;
  ocupada: boolean;
  deshabilitado: boolean;
  onConciliar: () => void;
  onEnlazar: () => void;
  onAnotar: () => void;
  onPagar: () => void;
  onIgnorar: () => void;
  onDeshacer: () => void;
  onBorrar: () => void;
}) {
  const l = p.linea;
  if (p.ocupada) return <Loader2 className="size-4 animate-spin text-[#5B5970]" />;
  if (l.estado !== "PENDIENTE") {
    return (
      <Button variant="ghost" size="icon" aria-label="Deshacer" title="Deshacer" disabled={p.deshabilitado} onClick={p.onDeshacer}>
        <Undo2 />
      </Button>
    );
  }
  return (
    <>
      {l.sugerencia && (
        <Button variant="outline" size="sm" disabled={p.deshabilitado} onClick={p.onConciliar}>
          Conciliar
        </Button>
      )}
      {!l.sugerencia && l.socioSugerido && (
        <Button variant="outline" size="sm" disabled={p.deshabilitado} onClick={p.onPagar}>
          Registrar pago
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Más acciones" disabled={p.deshabilitado} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onClick={p.onEnlazar}>
            <Link2 />
            Enlazar con el libro
          </DropdownMenuItem>
          {l.monto > 0 && (
            <DropdownMenuItem onClick={p.onPagar}>
              <UserCheck />
              Registrar pago de un socio
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={p.onAnotar}>
            <NotebookPen />
            Anotar en Caja
          </DropdownMenuItem>
          <DropdownMenuItem onClick={p.onIgnorar}>
            <EyeOff />
            Ignorar
          </DropdownMenuItem>
          <DropdownMenuItem onClick={p.onBorrar} variant="destructive">
            <Trash2 />
            Borrar línea
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

/** Elegir a mano qué registro del libro es esta línea. Primero los del mismo monto. */
function EnlazarDialog({ linea, disponibles, onCerrar, onElegir }: { linea: LineaConciliacion; disponibles: ItemLibro[]; onCerrar: () => void; onElegir: (clave: string) => void }) {
  const [busca, setBusca] = useState("");
  const opciones = useMemo(() => {
    const t = busca.trim().toLowerCase();
    return disponibles
      .filter((i) => i.monto === linea.monto && (!t || i.texto.toLowerCase().includes(t)))
      .sort((a, b) => Math.abs(Date.parse(a.fecha) - Date.parse(linea.fecha)) - Math.abs(Date.parse(b.fecha) - Date.parse(linea.fecha)))
      .slice(0, 50);
  }, [busca, disponibles, linea]);

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Enlazar {clp(linea.monto)}</DialogTitle>
          <DialogDescription>
            {fechaCorta(linea.fecha)} · {linea.descripcion}
          </DialogDescription>
        </DialogHeader>
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar socio o concepto" autoFocus />
        {opciones.length === 0 ? (
          <p className={cn("py-4 text-center text-[14px]", GRIS)}>Nada en el libro con ese monto. Anótalo en Caja o regístralo en Pagos.</p>
        ) : (
          <ul className="max-h-80 divide-y divide-[#F0EEF6] overflow-y-auto">
            {opciones.map((i) => (
              <li key={i.clave}>
                <button type="button" onClick={() => onElegir(i.clave)} className="flex w-full items-center gap-4 px-2 py-2 text-left hover:bg-[#F4F3F9]">
                  <span className={cn("w-12 shrink-0 text-[13px] tabular-nums", GRIS)}>{fechaCorta(i.fecha)}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px]">{i.texto}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Anotar en Caja lo que salió o entró por el banco y nadie registró. */
function AnotarDialog({ linea, onCerrar, onGuardar }: { linea: LineaConciliacion; onCerrar: () => void; onGuardar: (concepto: string) => void }) {
  const [concepto, setConcepto] = useState(linea.descripcion.slice(0, 200));
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {linea.monto > 0 ? "Ingreso" : "Egreso"} de {clp(Math.abs(linea.monto))}
          </DialogTitle>
          <DialogDescription>{fechaCorta(linea.fecha)} · por transferencia</DialogDescription>
        </DialogHeader>
        <Input value={concepto} onChange={(e) => setConcepto(e.target.value)} maxLength={200} placeholder="Qué fue" autoFocus />
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button onClick={() => onGuardar(concepto)} disabled={!concepto.trim()}>
            Anotar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** La clave del PDF de la cartola (en BancoEstado suele ser el RUT sin dígito verificador). Solo se usa para abrirlo. */
function ClaveDialog({ error, ocupado, onCerrar, onAbrir }: { error: string; ocupado: boolean; onCerrar: () => void; onAbrir: (clave: string) => void }) {
  const [clave, setClave] = useState("");
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Clave del PDF</DialogTitle>
          <DialogDescription>{error}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (clave.trim()) onAbrir(clave.trim());
          }}
          className="flex flex-col gap-4"
        >
          <Input type="password" value={clave} onChange={(e) => setClave(e.target.value)} placeholder="RUT sin dígito verificador" autoFocus autoComplete="off" />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!clave.trim() || ocupado}>
              {ocupado && <Loader2 className="animate-spin" />}
              Abrir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Registrar como pago de un socio un abono de la cartola. Parte con el socio que nombra la glosa del banco, si lo hay;
 * se puede elegir otro. El pago se reparte en sus boletas impagas, de la más antigua a la más nueva.
 */
function PagoSocioDialog({ linea, socios, onCerrar, onRegistrar }: { linea: LineaConciliacion; socios: SocioConciliacion[]; onCerrar: () => void; onRegistrar: (socioId: string) => void }) {
  const [elegido, setElegido] = useState<string | null>(linea.socioSugerido?.id ?? null);
  const [busca, setBusca] = useState("");
  const opciones = useMemo(() => {
    const t = busca
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
    const conDeuda = socios.filter((s) => s.deuda > 0);
    const lista = t ? conDeuda.filter((s) => `${s.nombre} ${s.numeroCliente ?? ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(t)) : conDeuda;
    return lista.slice(0, 40);
  }, [busca, socios]);
  const socio = socios.find((s) => s.id === elegido) ?? null;
  const alcanza = socio ? linea.monto <= socio.deuda : false;

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Pago de {clp(linea.monto)}</DialogTitle>
          <DialogDescription>
            {fechaCorta(linea.fecha)} · {linea.descripcion}
          </DialogDescription>
        </DialogHeader>
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar socio o N.º de cliente" autoFocus={!socio} />
        <ul className="max-h-64 divide-y divide-[#F0EEF6] overflow-y-auto">
          {(socio && !opciones.some((o) => o.id === socio.id) ? [socio, ...opciones] : opciones).map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setElegido(s.id)}
                className={cn("flex w-full items-center gap-4 px-2 py-2 text-left hover:bg-[#F4F3F9]", s.id === elegido && "bg-[#F4F3F9]")}
              >
                <span className="min-w-0 flex-1 truncate text-[14px]">
                  {s.nombre}
                  {s.numeroCliente && <span className={cn("ml-2 text-[12px]", GRIS)}>N.º {s.numeroCliente}</span>}
                </span>
                <span className={cn("text-[13px] tabular-nums", GRIS)}>debe {clp(s.deuda)}</span>
                {s.id === elegido && <Check className="size-4 text-[#0A7A52]" />}
              </button>
            </li>
          ))}
        </ul>
        {socio && !alcanza && <p className="text-[13px] text-[#C0362C]">El abono es más de lo que debe {socio.nombre}.</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button onClick={() => socio && onRegistrar(socio.id)} disabled={!socio || !alcanza}>
            Registrar pago
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
