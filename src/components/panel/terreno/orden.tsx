"use client";

import { useState, useTransition } from "react";
import { Loader2, Lock, SkipForward } from "lucide-react";
import { registrarEjecucion, registrarNoSePudoOrden } from "@/app/panel/ordenes/actions";
import { marcarSocioDeLabor, registrarNoSePudoLabor } from "@/app/panel/lecturas/rutas-actions";
import { Chips, miles, Paso, PhotoSlot, TIPOS, type Foto, type Tarea, type Tipo } from "@/components/panel/terreno/comun";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

const MOTIVOS_NO: Record<Exclude<Tipo, "LECTURA">, string[]> = {
  CORTE: ["Pagó la deuda", "Sin acceso al medidor", "Socio se opuso", "Nadie en la casa", "Otro motivo"],
  REPOSICION: ["Nadie en la casa", "Sin acceso", "Medidor dañado", "Falta material", "Otro motivo"],
  REPARACION: ["Nadie en la casa", "Sin acceso", "Falta material", "Necesita otra visita", "Otro motivo"],
  LABOR: ["Falta material", "Nadie en la casa", "No dejaron entrar", "Necesita otra visita", "Otro motivo"],
};

const TRABAJOS = ["Cambio de empaquetadura", "Ajuste de conexión", "Cambio de llave", "Reparación de fuga", "Otro trabajo"];
const SIN_SENAL = "No hay señal. Guarda la pantalla abierta e inténtalo cuando vuelva.";

/**
 * Una orden de corte, reposición o reparación (o una labor del comité) como labor actual: los pasos, la foto de
 * evidencia que la directiva revisa para dar de alta, y «No se pudo» con su motivo.
 */
export function OrdenLabor({
  tarea,
  cerca,
  onSaltar,
  onHecha,
  onNoSePudo,
  onToast,
  cabecera,
}: {
  tarea: Tarea;
  cerca: boolean;
  onSaltar: () => void;
  onHecha: (resultado: string) => void;
  onNoSePudo: (motivo: string) => void;
  onToast: (m: string) => void;
  cabecera: React.ReactNode;
}) {
  const tipo = tarea.tipo as Exclude<Tipo, "LECTURA">;
  const [foto, setFoto] = useState<Foto | null>(null);
  const [sello, setSello] = useState("");
  const [lectura, setLectura] = useState("");
  const [trabajos, setTrabajos] = useState<string[]>([]);
  const [nota, setNota] = useState("");
  const [abierta, setAbierta] = useState(false);
  const [motivo, setMotivo] = useState<string[]>([]);
  const [detalle, setDetalle] = useState("");
  const [enviando, iniciar] = useTransition();
  const soloNumeros = (v: string) => v.replace(/\D/g, "").slice(0, 7);

  const faltan = (
    tipo === "CORTE"
      ? [!sello && "N.º de sello", !foto && "foto con sello"]
      : tipo === "REPOSICION"
        ? [!lectura && "lectura", !foto && "foto"]
        : tipo === "REPARACION"
          ? [!trabajos.length && "trabajo realizado", !foto && "foto"]
          : []
  ).filter(Boolean) as string[];

  function registrar() {
    iniciar(async () => {
      try {
        if (tarea.labor) {
          const r = await marcarSocioDeLabor(tarea.labor.laborId, tarea.labor.paradaId, true);
          if (!r.ok) return onToast(r.error);
          return onHecha("Hecha");
        }
        if (!foto || !tarea.orden) return;
        const base =
          tipo === "CORTE"
            ? `Cortado · sello N.º ${sello}${lectura ? ` · lectura ${lectura} m³` : ""}`
            : tipo === "REPOSICION"
              ? `Repuesto · lectura ${lectura} m³`
              : trabajos.join(", ");
        const texto = [base, nota.trim()].filter(Boolean).join(" · ");
        const r = await registrarEjecucion(tarea.orden.id, { mime: foto.mime, base64: foto.base64 }, texto);
        if (!r.ok) return onToast(r.error);
        onHecha(texto);
      } catch {
        onToast(SIN_SENAL);
      }
    });
  }

  function noSePudo() {
    const elegido = motivo[0] === "Otro motivo" ? detalle.trim() : [motivo[0], detalle.trim()].filter(Boolean).join(": ");
    if (!elegido) return onToast("Cuéntale al comité qué pasó.");
    iniciar(async () => {
      try {
        const r = tarea.labor ? await registrarNoSePudoLabor(tarea.labor.laborId, tarea.labor.paradaId, elegido) : await registrarNoSePudoOrden(tarea.orden!.id, elegido);
        if (!r.ok) return onToast(r.error);
        setAbierta(false);
        onNoSePudo(elegido);
      } catch {
        onToast(SIN_SENAL);
      }
    });
  }

  const slot = (etiqueta: string) => <PhotoSlot label={etiqueta} cerca={cerca} foto={foto} onFoto={setFoto} onError={onToast} />;
  const campoLectura = (
    <Input inputMode="numeric" aria-label="Lectura" value={lectura} onChange={(e) => setLectura(soloNumeros(e.target.value))} placeholder="Lo que marca el medidor" className="h-11" />
  );

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 [scrollbar-width:none]">
        {cabecera}
        <section data-tour="ter-medidor" className="grid gap-3.5 rounded-2xl bg-white p-3.5">
          {tipo === "CORTE" && (
            <>
              <Paso n={1} t="Cierra la llave y pon el sello">
                <Input inputMode="numeric" aria-label="N.º de sello" value={sello} onChange={(e) => setSello(soloNumeros(e.target.value))} placeholder="N.º de sello, ej. 00872" className="h-11" />
              </Paso>
              <Paso n={2} t="Lectura al cortar, m³ (opcional)">
                {campoLectura}
              </Paso>
              <Paso n={3} t="Foto con el sello puesto">
                {slot("Con sello")}
              </Paso>
            </>
          )}
          {tipo === "REPOSICION" && (
            <>
              <Paso n={1} t="Retira el sello y abre la llave" />
              <Paso n={2} t="Lectura al reponer, m³">
                {campoLectura}
              </Paso>
              <Paso n={3} t="Foto del medidor con agua">
                {slot("Repuesto")}
              </Paso>
            </>
          )}
          {tipo === "REPARACION" && (
            <>
              <Paso n={1} t="¿Qué hiciste?">
                <Chips multi options={TRABAJOS} value={trabajos} onChange={setTrabajos} />
              </Paso>
              <Paso n={2} t="Foto">
                {slot("Reparación")}
              </Paso>
            </>
          )}
          {tipo === "LABOR" && tarea.labor && (
            <>
              <Paso n={1} t={tarea.labor.titulo}>
                <p className="text-xs text-muted-foreground">
                  {[tarea.labor.lugar, tarea.labor.cuando].filter(Boolean).join(" · ")}
                </p>
              </Paso>
              <Paso n={2} t="Márcala cuando quede hecha" />
            </>
          )}
          {tipo !== "LABOR" && (
            <div>
              <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Observación (opcional)</p>
              <Textarea aria-label="Observación" value={nota} maxLength={200} onChange={(e) => setNota(e.target.value)} placeholder="Lo que la oficina deba saber" className="min-h-16 text-sm" />
            </div>
          )}
        </section>
      </div>

      <div className="bg-white px-3 pt-2.5 pb-2 shadow-[0_-14px_34px_-26px_rgb(29_15_134/.55)]" data-tour="ter-botones">
        {faltan.length > 0 && cerca && <p className="mb-2 text-center text-xs text-muted-foreground">Falta: {faltan.join(", ")}</p>}
        <div className="flex gap-2">
          <Button type="button" variant="ghost" className="h-12 rounded-xl px-3 text-muted-foreground" onClick={onSaltar}>
            <SkipForward /> Saltar
          </Button>
          <Button type="button" variant="outline" className="h-12 rounded-xl px-3" onClick={() => setAbierta(true)}>
            No se pudo
          </Button>
          <Button type="button" className="h-12 flex-1 rounded-xl text-[15px] font-bold" disabled={faltan.length > 0 || !cerca || enviando} onClick={registrar}>
            {enviando && !abierta ? <Loader2 className="animate-spin" /> : !cerca && <Lock />}
            {!cerca ? "Acércate" : tipo === "LABOR" ? "Marcar hecha" : `Registrar ${TIPOS[tipo].label.toLowerCase()}`}
          </Button>
        </div>
      </div>

      <Sheet open={abierta} onOpenChange={setAbierta}>
        <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-[430px] gap-0 overflow-y-auto rounded-t-3xl p-0">
          <SheetHeader className="px-5 pt-5">
            <SheetTitle className="text-lg">¿Por qué no se pudo?</SheetTitle>
            <SheetDescription>La oficina lo verá y decidirá si se reprograma.</SheetDescription>
          </SheetHeader>
          <div className="grid gap-3 p-5">
            <Chips options={MOTIVOS_NO[tipo]} value={motivo} onChange={setMotivo} />
            {motivo[0] === "Pagó la deuda" && (
              <p className="rounded-xl bg-[#fff8e6] px-3 py-2 text-xs text-[#6b4700]">No recibas efectivo. Pídele el comprobante: la oficina lo verifica.</p>
            )}
            <Textarea aria-label="Detalle" value={detalle} maxLength={200} onChange={(e) => setDetalle(e.target.value)} placeholder={motivo[0] === "Otro motivo" ? "Cuenta qué pasó" : "Detalle (opcional)"} className="min-h-16 text-sm" />
            <Button type="button" className="h-12 rounded-xl" disabled={!motivo.length || enviando} onClick={noSePudo}>
              {enviando && <Loader2 className="animate-spin" />}
              Registrar como no realizada
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Lo que la oficina quiere que sepa de una orden: el detalle y, en un corte, la deuda que lo motiva. */
export function contextoDeOrden(detalle: string | null, deuda: number | null) {
  return [deuda ? `Deuda $${miles(deuda)}` : null, detalle].filter(Boolean).join(" · ") || null;
}
