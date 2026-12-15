"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Ban, FileText, Loader2, RotateCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { anularDocumentoSii, borrarPruebasSii, consultarFacturasSii, consultarSii, descartarSinEnviarSii, emitirBoletas, emitirFacturasSii, emitirNotaCreditoSii, enviarBoletasSii, enviarFacturasSii, guardarEmitirAlAprobar, reemitirDocumentoSii } from "@/app/panel/sii/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatearPeriodo } from "@/lib/boletas";
import { cn } from "@/lib/utils";
import type { Revision } from "@/lib/sii/revision";

type Documento = {
  id: string;
  folio: number;
  monto: number;
  estado: string;
  error: string | null;
  notaCredito: number | null;
  socio: string;
  revisar: boolean;
  delSet: boolean;
  /** «Factura electrónica afecta», «Nota de crédito electrónica»…; null en una boleta. */
  tipoNombre: string | null;
};
type ResumenFacturas = { porEmitir: number; omitidas: Omitida[]; porEnviar: number; enviadas: number };
type Omitida = { socio: string; motivo: string };

const ESTADOS: Record<string, { texto: string; clase: string }> = {
  FIRMADA: { texto: "Sin enviar", clase: "bg-[#F3F1F8] text-[#5B5970]" },
  ENVIANDO: { texto: "Enviando", clase: "bg-[#F3F1F8] text-[#5B5970]" },
  ENVIADA: { texto: "Enviada", clase: "bg-[#EEEBFD] text-[#3A0CE3]" },
  ACEPTADA: { texto: "Aceptada", clase: "bg-[#E6F6EF] text-[#075A3C]" },
  RECHAZADA: { texto: "Rechazada", clase: "bg-[#FDECEC] text-[#9F1D1D]" },
  ANULADA: { texto: "Anulada", clase: "bg-[#F3F1F8] text-[#5B5970] line-through" },
};
const Etiqueta = ({ texto, clase }: { texto: string; clase: string }) => (
  <span className={cn("shrink-0 rounded-full px-2 py-1 text-xs font-semibold", clase)}>{texto}</span>
);

export function SiiBoletas({
  ambiente,
  total,
  periodos,
  periodo,
  porEmitir,
  omitidas,
  emitirAlAprobar,
  porEnviar,
  enviadas,
  revision,
  facturas,
  documentos,
}: {
  ambiente: "certificacion" | "produccion";
  /** Todas las del ambiente, también las que no caben en la lista. */
  total: number;
  periodos: string[];
  periodo: string | null;
  porEmitir: number;
  omitidas: Omitida[];
  emitirAlAprobar: boolean;
  porEnviar: number;
  enviadas: number;
  revision: Revision;
  facturas: ResumenFacturas;
  documentos: Documento[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [respuestaSii, setRespuestaSii] = useState<string[]>([]);
  const [emitiendo, iniciar] = useTransition();
  const [enviando, enviarCon] = useTransition();
  const [consultando, consultarCon] = useTransition();
  const [guardando, guardarCon] = useTransition();
  const [anulando, setAnulando] = useState<Documento | null>(null);
  const [nota, setNota] = useState("");
  const [descartando, anularCon] = useTransition();
  const real = ambiente === "produccion";
  const [confirmando, setConfirmando] = useState(false);
  // La nota de crédito solo existe para lo emitido de verdad.
  const aceptada = real && anulando?.estado === "ACEPTADA";

  const anular = () =>
    anularCon(async () => {
      const r = await anularDocumentoSii(anulando!.id, aceptada ? Number(nota) : null);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Anulada");
      setAnulando(null);
    });

  const [emitiendoFacturas, emitirFacturasCon] = useTransition();
  const [enviandoFacturas, enviarFacturasCon] = useTransition();
  const [consultandoFacturas, consultarFacturasCon] = useTransition();
  const [emitiendoNota, emitirNotaCon] = useTransition();

  const emitirFacturas = () =>
    emitirFacturasCon(async () => {
      setError(null);
      const r = await emitirFacturasSii(periodo!);
      if (!r.ok) return setError(r.error);
      toast.success(`Facturas emitidas: ${r.emitidas}${r.quedan ? `. Quedan ${r.quedan}` : ""}`);
    });

  const enviarFacturas = () =>
    enviarFacturasCon(async () => {
      setError(null);
      let enviadas = 0;
      for (let tanda = 0; tanda < 50; tanda++) {
        const r = await enviarFacturasSii();
        if (!r.ok) {
          setError(enviadas ? `Se enviaron ${enviadas}. ${r.error}` : r.error);
          return;
        }
        enviadas += r.enviadas;
        if (r.quedan === 0 || r.enviadas === 0) break;
      }
      toast.success(`Facturas enviadas: ${enviadas}`);
    });

  const consultarFacturas = () =>
    consultarFacturasCon(async () => {
      setError(null);
      const r = await consultarFacturasSii();
      if (!r.ok) return setError(r.error);
      toast.success(`Aceptadas: ${r.aceptadas}. Rechazadas: ${r.rechazadas}${r.enProceso ? `. En proceso: ${r.enProceso}` : ""}`);
      setRespuestaSii(r.crudo);
    });

  const emitirNota = () =>
    emitirNotaCon(async () => {
      const r = await emitirNotaCreditoSii(anulando!.id);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Nota de crédito N° ${r.folio} lista para enviar`);
      setAnulando(null);
    });

  const [borrando, setBorrando] = useState(false);
  const [borrandoPruebas, borrarCon] = useTransition();

  const borrarPruebas = () =>
    borrarCon(async () => {
      setError(null);
      const r = await borrarPruebasSii();
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success("Pruebas borradas");
      setBorrando(false);
    });

  const [reemitiendo, reemitirCon] = useTransition();

  const reemitir = (id: string) =>
    reemitirCon(async () => {
      const r = await reemitirDocumentoSii(id);
      if (r.ok) toast.success("Lista para enviar");
      else toast.error(r.error);
    });

  const [revisando, setRevisando] = useState(false);
  const [avance, setAvance] = useState<string | null>(null);
  const [descartandoTodas, descartarTodasCon] = useTransition();

  const descartarTodas = () =>
    descartarTodasCon(async () => {
      const r = await descartarSinEnviarSii();
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      toast.success(`Descartadas: ${r.descartadas}`);
      setRevisando(false);
    });

  const enviar = () =>
    enviarCon(async () => {
      setRevisando(false);
      setError(null);
      let enviadas = 0;
      // El SII recibe de a 50: se sigue hasta que no quede ninguna. El tope evita insistir sin fin.
      for (let tanda = 0; tanda < 100; tanda++) {
        const r = await enviarBoletasSii();
        if (!r.ok) {
          setError(enviadas ? `Se enviaron ${enviadas}. ${r.error}` : r.error);
          break;
        }
        enviadas += r.enviadas;
        if (r.quedan === 0) {
          toast.success(`Enviadas: ${enviadas}`);
          break;
        }
        setAvance(`${enviadas} de ${enviadas + r.quedan}`);
      }
      setAvance(null);
    });

  const consultar = () =>
    consultarCon(async () => {
      setError(null);
      const r = await consultarSii();
      if (!r.ok) return setError(r.error);
      toast.success(`Aceptadas: ${r.aceptadas}. Rechazadas: ${r.rechazadas}${r.enProceso ? `. En proceso: ${r.enProceso}` : ""}`);
      setRespuestaSii(r.crudo);
    });

  const emitir = () =>
    iniciar(async () => {
      setConfirmando(false);
      setError(null);
      const r = await emitirBoletas(periodo!);
      if (!r.ok) return setError(r.error);
      toast.success(`Emitidas: ${r.emitidas}${r.quedan ? `. Quedan ${r.quedan}` : ""}`);
    });

  return (
    <Card className="gap-4 rounded-2xl border-0 p-6 shadow-[0_8px_24px_rgba(58,12,227,0.08)]">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Boletas</h2>
        {!real && total > 0 && (
          <Button variant="outline" size="sm" onClick={() => setBorrando(true)}>
            <Trash2 />
            Borrar pruebas
          </Button>
        )}
      </div>
      {periodo ? (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Mes"
            value={periodo}
            onChange={(e) => {
              setError(null);
              router.replace(`/panel/sii?mes=${e.target.value}`, { scroll: false });
            }}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            {periodos.map((p) => (
              <option key={p} value={p}>
                {formatearPeriodo(p)}
              </option>
            ))}
          </select>
          <Button onClick={() => (real ? setConfirmando(true) : emitir())} disabled={emitiendo || porEmitir === 0}>
            {emitiendo && <Loader2 className="animate-spin" />}
            Emitir {porEmitir}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-[#5B5970]">Sin boletas.</p>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={emitirAlAprobar}
          disabled={guardando}
          onChange={(e) => {
            const activo = e.target.checked;
            guardarCon(async () => {
              const r = await guardarEmitirAlAprobar(activo);
              if (!r.ok) toast.error(r.error);
            });
          }}
        />
        Emitir al aprobar lecturas
      </label>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {respuestaSii.length > 0 && (
        <div className="space-y-1 rounded-lg border border-[#E6E3F0] p-3 text-xs break-words text-muted-foreground">
          <p className="font-medium text-foreground">Respuesta del SII</p>
          {respuestaSii.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
      )}
      {omitidas.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-[#8A4B00]">No se pueden emitir: {omitidas.length}</summary>
          <ul className="mt-2 max-h-60 divide-y divide-[#F3F1F8] overflow-y-auto">
            {omitidas.map((o, i) => (
              <li key={i} className="flex justify-between gap-4 py-1">
                <span className="truncate">{o.socio}</span>
                <span className="shrink-0 text-[#5B5970]">{o.motivo}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {(facturas.porEmitir > 0 || facturas.omitidas.length > 0 || facturas.porEnviar > 0 || facturas.enviadas > 0) && (
        <div className="flex flex-col gap-2 rounded-xl border border-[#E6E3F0] p-3">
          <h3 className="text-sm font-semibold">Facturas</h3>
          <div className="flex flex-wrap items-center gap-2">
            {facturas.porEmitir > 0 && (
              <Button variant="outline" onClick={emitirFacturas} disabled={emitiendoFacturas}>
                {emitiendoFacturas && <Loader2 className="animate-spin" />}
                Emitir {facturas.porEmitir} {facturas.porEmitir === 1 ? "factura" : "facturas"}
              </Button>
            )}
            {facturas.porEnviar > 0 && (
              <Button variant="outline" onClick={enviarFacturas} disabled={enviandoFacturas}>
                {enviandoFacturas && <Loader2 className="animate-spin" />}
                Enviar {facturas.porEnviar} {real ? "al SII" : "a pruebas"}
              </Button>
            )}
            {facturas.enviadas > 0 && (
              <Button variant="outline" onClick={consultarFacturas} disabled={consultandoFacturas}>
                {consultandoFacturas && <Loader2 className="animate-spin" />}
                Consultar respuesta
              </Button>
            )}
          </div>
          {facturas.omitidas.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-[#8A4B00]">No se pueden facturar: {facturas.omitidas.length}</summary>
              <ul className="mt-2 max-h-60 divide-y divide-[#F3F1F8] overflow-y-auto">
                {facturas.omitidas.map((o, i) => (
                  <li key={i} className="flex justify-between gap-4 py-1">
                    <span className="truncate">{o.socio}</span>
                    <span className="shrink-0 text-[#5B5970]">{o.motivo}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {(porEnviar > 0 || enviadas > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {porEnviar > 0 && (
            <Button variant="outline" onClick={() => setRevisando(true)} disabled={enviando}>
              {enviando && <Loader2 className="animate-spin" />}
              {avance ? `Enviando ${avance}` : `Revisar y enviar ${porEnviar}`}
            </Button>
          )}
          {enviadas > 0 && (
            <Button variant="outline" onClick={consultar} disabled={consultando}>
              {consultando && <Loader2 className="animate-spin" />}
              Consultar respuesta
            </Button>
          )}
        </div>
      )}
      {documentos.length > 0 && (
        <ul className="divide-y divide-[#F3F1F8]">
          {documentos.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="w-16 shrink-0 text-sm font-semibold tabular-nums">N° {d.folio}</span>
              {d.tipoNombre && <Etiqueta texto={d.tipoNombre.replace(" electrónica", "")} clase="bg-[#F3F1F8] text-[#5B5970]" />}
              <span className="min-w-0 flex-1 truncate text-sm">{d.socio}</span>
              <span className="shrink-0 text-sm tabular-nums">${d.monto.toLocaleString("es-CL")}</span>
              {d.revisar && <Etiqueta texto="Revisar" clase="bg-[#FFF3E0] text-[#8A4B00]" />}
              <Etiqueta {...(ESTADOS[d.estado] ?? ESTADOS.FIRMADA)} />
              {d.notaCredito && <span className="shrink-0 text-xs text-[#5B5970]">N. crédito {d.notaCredito}</span>}
              {d.estado === "RECHAZADA" && !d.delSet && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Volver a emitir la boleta ${d.folio}`}
                  title="Volver a emitir"
                  disabled={reemitiendo}
                  onClick={() => reemitir(d.id)}
                >
                  <RotateCw />
                </Button>
              )}
              {!d.tipoNombre && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Ver la boleta ${d.folio}`}
                  nativeButton={false}
                  render={<a href={`/panel/sii/documento/${d.id}`} target="_blank" rel="noopener" />}
                >
                  <FileText />
                </Button>
              )}
              {["FIRMADA", "RECHAZADA", "ACEPTADA"].includes(d.estado) ? (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Anular la boleta ${d.folio}`}
                  onClick={() => {
                    setNota("");
                    setAnulando(d);
                  }}
                >
                  <Ban />
                </Button>
              ) : (
                <span aria-hidden className="size-9 shrink-0" />
              )}
              {d.error && <p className="w-full text-xs break-words text-destructive">{d.error}</p>}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={revisando} onOpenChange={setRevisando}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>
              {revision.cuantas} {revision.cuantas === 1 ? "boleta" : "boletas"} · ${revision.total.toLocaleString("es-CL")}
            </DialogTitle>
            <DialogDescription>{revision.raras.length ? `Para revisar: ${revision.raras.length}` : "Sin montos raros."}</DialogDescription>
          </DialogHeader>
          {revision.raras.length > 0 && (
            <ul className="max-h-64 divide-y divide-[#F3F1F8] overflow-y-auto text-sm">
              {revision.raras.map((r) => (
                <li key={r.folio} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 truncate">{r.socio}</span>
                  <span className="shrink-0 text-xs text-[#8A4B00]">{r.motivo}</span>
                  <span className="shrink-0 font-semibold tabular-nums">${r.monto.toLocaleString("es-CL")}</span>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button variant="outline" disabled={descartandoTodas} onClick={descartarTodas}>
              {descartandoTodas && <Loader2 className="animate-spin" />}
              Descartar todas
            </Button>
            <Button onClick={enviar} disabled={enviando || descartandoTodas}>
              Enviar {real ? "al SII" : "a pruebas"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={confirmando} onOpenChange={setConfirmando}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>
              ¿Emitir {porEmitir} {porEmitir === 1 ? "boleta real" : "boletas reales"}?
            </DialogTitle>
            <DialogDescription>{periodo ? formatearPeriodo(periodo) : ""}. Valen ante el SII.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
            <Button onClick={emitir}>Emitir</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={borrando} onOpenChange={setBorrando}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>
              ¿Borrar {total} {total === 1 ? "boleta de prueba" : "boletas de prueba"}?
            </DialogTitle>
            <DialogDescription>Los folios usados no vuelven y no podrás consultar ni descargar el reporte de esas boletas.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBorrando(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={borrandoPruebas} onClick={borrarPruebas}>
              {borrandoPruebas && <Loader2 className="animate-spin" />}
              Borrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!anulando} onOpenChange={(v) => !v && setAnulando(null)}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>
              {aceptada ? "Anular la" : "¿Descartar la"} boleta N° {anulando?.folio}
              {aceptada ? "" : "?"}
            </DialogTitle>
            <DialogDescription>
              {anulando?.estado === "ACEPTADA" ? "Emite la nota de crédito aquí, o anota la que hiciste en sii.cl." : "El folio no se vuelve a usar."}
            </DialogDescription>
          </DialogHeader>
          {aceptada && (
            <div className="flex flex-col gap-1">
              <Label htmlFor="notaCredito">N° de la nota de crédito</Label>
              <Input id="notaCredito" inputMode="numeric" value={nota} onChange={(e) => setNota(e.target.value.replace(/\D/g, ""))} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAnulando(null)}>
              Cancelar
            </Button>
            {anulando?.estado === "ACEPTADA" && (
              <Button disabled={emitiendoNota || descartando} onClick={emitirNota}>
                {emitiendoNota && <Loader2 className="animate-spin" />}
                Emitir nota de crédito
              </Button>
            )}
            <Button variant="destructive" disabled={descartando || emitiendoNota || (aceptada && !nota)} onClick={anular}>
              {descartando && <Loader2 className="animate-spin" />}
              {aceptada ? "Marcar anulada" : "Descartar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
