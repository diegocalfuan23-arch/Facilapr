"use client";

import { useState, useTransition } from "react";
import { Loader2, Lock, SkipForward } from "lucide-react";
import { registrarEjecucion, registrarNoSePudoOrden } from "@/app/panel/ordenes/actions";
import { marcarSocioDeLabor, registrarNoSePudoLabor } from "@/app/panel/lecturas/rutas-actions";
import { encolarMarcaLabor, hayConexion } from "@/lib/labores-offline";
import { Chips, miles, Paso, PhotoSlot, TIPOS, type Foto, type Tarea, type Tipo } from "@/components/panel/terreno/comun";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

const MOTIVOS_NO: Record<Exclude<Tipo, "LECTURA">, string[]> = {
  CORTE: ["Pagó la deuda", "Sin acceso al medidor", "Socio se opuso", "Nadie en la casa", "Otro motivo"],
  REPOSICION: ["Nadie en la casa", "Sin acceso", "Medidor dañado", "Falta material", "Otro motivo"],
  REPARACION: ["Nadie en la casa", "Sin acceso", "Falta material", "Necesita otra visita", "Otro motivo"],
  REVISION: ["Nadie en la casa", "Sin acceso", "Otro motivo"],
  CAMBIO_MEDIDOR: ["No llevaba medidor", "Sin acceso", "Socio no autorizó", "Otro motivo"],
  LABOR: ["Falta material", "Nadie en la casa", "No dejaron entrar", "Necesita otra visita", "Otro motivo"],
};

const TRABAJOS = ["Cambio de empaquetadura", "Ajuste de conexión", "Cambio de llave", "Reparación de fuga", "Otro trabajo"];
const HALLAZGOS = ["Fuga en arranque", "Fuga en medidor", "Medidor detenido", "Baja presión en la red", "Sin problema"];
const RESULTADOS = ["Resuelto", "Requiere otra visita", "Derivar a la oficina"];
const SIN_SENAL = "No hay señal. Guarda la pantalla abierta e inténtalo cuando vuelva.";

/**
 * Una orden de terreno (o una labor del comité) como labor actual: los pasos, las fotos de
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
  /** `pendiente`: se guardó en el teléfono y se envía al volver la señal. */
  onHecha: (resultado: string, pendiente?: boolean) => void;
  onNoSePudo: (motivo: string, pendiente?: boolean) => void;
  onToast: (m: string) => void;
  cabecera: React.ReactNode;
}) {
  const tipo = tarea.tipo as Exclude<Tipo, "LECTURA">;
  const [foto, setFoto] = useState<Foto | null>(null);
  const [previa, setPrevia] = useState<Foto | null>(null);
  const [hallazgos, setHallazgos] = useState<string[]>([]);
  const [conclusion, setConclusion] = useState<string[]>([]);
  const [nuevo, setNuevo] = useState("");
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
      ? [!previa && "foto antes", !sello && "N.º de sello", !foto && "foto con sello"]
      : tipo === "REPOSICION"
        ? [!lectura && "lectura", !foto && "foto"]
        : tipo === "REPARACION"
          ? [!trabajos.length && "trabajo realizado", !foto && "foto"]
          : tipo === "REVISION"
            ? [!hallazgos.length && "diagnóstico", !conclusion.length && "resultado", !foto && "foto"]
            : tipo === "CAMBIO_MEDIDOR"
              ? [!lectura && "lectura final", !previa && "foto del retirado", !nuevo && "N.º medidor nuevo", !foto && "foto del nuevo"]
              : []
  ).filter(Boolean) as string[];

  function registrar() {
    iniciar(async () => {
      try {
        if (tarea.labor) {
          // Sin señal, la marca queda en el teléfono con su hora y se envía sola al volver la conexión.
          const marca = { laborId: tarea.labor.laborId, paradaId: tarea.labor.paradaId, hecha: true, cuando: Date.now() };
          const r = hayConexion() ? await marcarSocioDeLabor(marca.laborId, marca.paradaId, true).catch(() => null) : null;
          if (r && !r.ok) return onToast(r.error);
          if (!r) encolarMarcaLabor(marca);
          return onHecha("Hecha", !r);
        }
        if (!foto || !tarea.orden) return;
        const base = {
          CORTE: `Cortado · sello N.º ${sello}${lectura ? ` · lectura ${lectura} m³` : ""}`,
          REPOSICION: `Repuesto · lectura ${lectura} m³`,
          REPARACION: trabajos.join(", "),
          REVISION: `${hallazgos.join(", ")} · ${conclusion[0]?.toLowerCase()}`,
          CAMBIO_MEDIDOR: `Medidor ${tarea.medidor ?? "sin número"} → ${nuevo} · lectura final ${lectura}`,
          LABOR: "",
        }[tipo];
        const texto = [base, nota.trim()].filter(Boolean).join(" · ");
        const solo = (f: Foto) => ({ mime: f.mime, base64: f.base64 });
        const r = await registrarEjecucion(tarea.orden.id, solo(foto), texto, {
          fotoPrevia: previa ? solo(previa) : undefined,
          ...(tipo === "CAMBIO_MEDIDOR" ? { lecturaFinal: Number(lectura), medidorNuevo: nuevo } : {}),
        });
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
        if (tarea.labor) {
          const marca = { laborId: tarea.labor.laborId, paradaId: tarea.labor.paradaId, hecha: false, motivo: elegido, cuando: Date.now() };
          const r = hayConexion() ? await registrarNoSePudoLabor(marca.laborId, marca.paradaId, elegido).catch(() => null) : null;
          if (r && !r.ok) return onToast(r.error);
          if (!r) encolarMarcaLabor(marca);
          setAbierta(false);
          return onNoSePudo(elegido, !r);
        }
        const r = await registrarNoSePudoOrden(tarea.orden!.id, elegido);
        if (!r.ok) return onToast(r.error);
        setAbierta(false);
        onNoSePudo(elegido);
      } catch {
        onToast(SIN_SENAL);
      }
    });
  }

  const slot = (etiqueta: string) => <PhotoSlot label={etiqueta} cerca={cerca} foto={foto} onFoto={setFoto} onError={onToast} />;
  const slotPrevio = (etiqueta: string) => <PhotoSlot label={etiqueta} cerca={cerca} foto={previa} onFoto={setPrevia} onError={onToast} />;
  const campoLectura = (
    <Input inputMode="numeric" aria-label="Lectura" value={lectura} onChange={(e) => setLectura(soloNumeros(e.target.value))} placeholder="Lo que marca el medidor" className="h-11" />
  );

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 [scrollbar-width:none] lg:pt-4 lg:mx-auto lg:w-full lg:max-w-[640px]">
        {cabecera}
        <section data-tour="ter-medidor" className="grid gap-3.5 rounded-2xl bg-white p-3.5">
          {tipo === "CORTE" && (
            <>
              <Paso n={1} t="Foto del medidor antes de cortar">
                {slotPrevio("Antes")}
              </Paso>
              <Paso n={2} t="Cierra la llave y pon el sello">
                <Input inputMode="numeric" aria-label="N.º de sello" value={sello} onChange={(e) => setSello(soloNumeros(e.target.value))} placeholder="N.º de sello, ej. 00872" className="h-11" />
              </Paso>
              <Paso n={3} t="Foto con el sello puesto">
                {slot("Con sello")}
              </Paso>
              <Paso n={4} t="Lectura al cortar, m³ (opcional)">
                {campoLectura}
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
          {tipo === "REVISION" && (
            <>
              <Paso n={1} t="¿Qué encontraste?">
                <Chips multi options={HALLAZGOS} value={hallazgos} onChange={setHallazgos} />
              </Paso>
              <Paso n={2} t="Resultado">
                <Chips options={RESULTADOS} value={conclusion} onChange={setConclusion} />
              </Paso>
              <Paso n={3} t="Foto">
                {slot("Revisión")}
              </Paso>
            </>
          )}
          {tipo === "CAMBIO_MEDIDOR" && (
            <>
              <Paso n={1} t={`Lectura final del retirado${tarea.medidor ? ` N.º ${tarea.medidor}` : ""}`}>
                {campoLectura}
              </Paso>
              <Paso n={2} t="Foto del medidor retirado">
                {slotPrevio("Retirado")}
              </Paso>
              <Paso n={3} t="N.º del medidor nuevo (parte en 0)">
                <Input inputMode="numeric" aria-label="N.º del medidor nuevo" value={nuevo} onChange={(e) => setNuevo(soloNumeros(e.target.value))} placeholder="Ej. 21008" className="h-11" />
              </Paso>
              <Paso n={4} t="Foto del medidor nuevo instalado">
                {slot("Nuevo")}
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

      <div className="bg-white px-3 pt-2.5 pb-2 shadow-[0_-14px_34px_-26px_rgb(29_15_134/.55)] lg:mb-4 lg:rounded-2xl lg:p-3 lg:mx-auto lg:w-full lg:max-w-[640px]" data-tour="ter-botones">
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
            {!cerca ? "Acércate" : tipo === "LABOR" ? "Marcar hecha" : `Registrar ${TIPOS[tipo].label.toLowerCase().split(" ")[0]}`}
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
