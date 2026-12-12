"use client";

import { useRef, useState, useTransition } from "react";
import { Camera, Check, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { registrarEjecucion, registrarNoSePudoOrden } from "@/app/panel/ordenes/actions";
import { marcarSocioDeLabor, registrarNoSePudoLabor } from "@/app/panel/lecturas/rutas-actions";
import { comprimir } from "@/components/panel/evidencia-dialog";
import { AvatarSocio } from "@/components/panel/avatar-socio";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { TipoOrden } from "@/lib/ordenes";
import { formatearRut } from "@/lib/formato";
import { cn } from "@/lib/utils";

export type TipoParada = Extract<TipoOrden, "CORTE" | "REPOSICION" | "REPARACION"> | "LABOR";

/** Lo que el operador tiene que hacer en un socio: una orden de corte, reposición o reparación, o una labor del comité en su ruta. */
export type Tarea = {
  id: string;
  tipo: TipoParada;
  socioId: string;
  socioNombre: string;
  socioRut: string | null;
  socioDireccion: string | null;
  detalle: string | null;
  /** Texto del tipo: «Corte», «Limpieza», … */
  texto: string;
  labor?: { laborId: string; paradaId: string; titulo: string; lugar: string | null; cuando: string };
};

/** Colores, textos y pasos de cada tipo de parada, como los de la maqueta. */
export const PARADA: Record<TipoParada, { color: string; fondo: string; boton: string; pregunta: string; hacer: string[]; motivos: string[] }> = {
  CORTE: {
    color: "#c2132f",
    fondo: "#ffe8ec",
    boton: "Registrar corte",
    pregunta: "¿Se realizó el corte?",
    hacer: ["Verificar la deuda con el socio", "Cerrar la llave y sellar el medidor", "Registrar la lectura y el N.º de sello"],
    motivos: ["Pagó la deuda", "Nadie en la casa", "No dejaron entrar", "Medidor inaccesible", "Otro motivo"],
  },
  REPOSICION: {
    color: "#0b7a46",
    fondo: "#e3f6ec",
    boton: "Registrar reposición",
    pregunta: "¿Se repuso el servicio?",
    hacer: ["Retirar el sello", "Abrir la llave y revisar que no haya fugas", "Registrar la lectura al reponer"],
    motivos: ["Nadie en la casa", "No dejaron entrar", "Medidor inaccesible", "Falta material", "Otro motivo"],
  },
  REPARACION: {
    color: "#9a5b00",
    fondo: "#fff3d9",
    boton: "Cerrar orden",
    pregunta: "¿Quedó resuelto?",
    hacer: ["Revisar el medidor y la conexión", "Hacer la reparación", "Registrar el trabajo realizado"],
    motivos: ["Falta material", "Nadie en la casa", "Necesita otra visita", "Otro motivo"],
  },
  LABOR: {
    color: "#0e6a8a",
    fondo: "#e1f3fa",
    boton: "Marcar hecha",
    pregunta: "¿Quedó hecha?",
    hacer: [],
    motivos: ["Falta material", "Nadie en la casa", "No dejaron entrar", "Necesita otra visita", "Otro motivo"],
  },
};

const TRABAJOS = ["Cambio de empaquetadura", "Ajuste de conexión", "Cambio de llave", "Reparación de fuga", "Otro trabajo"];


/** Un botón de opción que se enciende al elegirlo (Sí, No se pudo, un motivo, un trabajo). */
function Opcion({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant={activa ? "default" : "outline"} size="sm" aria-pressed={activa} onClick={onClick} className="h-10 rounded-lg">
      {children}
    </Button>
  );
}

/**
 * Una orden de corte, reposición o reparación como parada de la ruta. «Registrar» pide la foto de evidencia (la que
 * la directiva revisa para dar de alta); «No se pudo» deja la parada para reintentar.
 */
export function ParadaOrden({ orden, posicion, total, onHecha, onNoSePudo }: { orden: Tarea; posicion: number; total: number; onHecha: () => void; onNoSePudo: (motivo: string) => void }) {
  const tipo = orden.tipo;
  const esLabor = tipo === "LABOR";
  const P = PARADA[tipo];
  const [abierta, setAbierta] = useState(false);
  const [resultado, setResultado] = useState<"si" | "no" | null>(null);
  const [lectura, setLectura] = useState("");
  const [sello, setSello] = useState("");
  const [trabajos, setTrabajos] = useState<string[]>([]);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [detalle, setDetalle] = useState("");
  const [foto, setFoto] = useState<{ mime: string; base64: string; vista: string } | null>(null);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const entrada = useRef<HTMLInputElement>(null);

  async function alElegir(e: React.ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setError(null);
    setProcesando(true);
    try {
      setFoto(await comprimir(archivo));
    } catch {
      setError("No pudimos leer esa foto. Intenta con otra.");
    } finally {
      setProcesando(false);
    }
  }

  function guardar() {
    setError(null);
    if (resultado === "no") {
      if (!motivo) return setError("Elige por qué no se pudo.");
      if (motivo === "Otro motivo" && !detalle.trim()) return setError("Cuéntale al comité qué pasó.");
      const texto = motivo === "Otro motivo" ? detalle.trim() : motivo;
      iniciar(async () => {
        const r = orden.labor ? await registrarNoSePudoLabor(orden.labor.laborId, orden.labor.paradaId, texto) : await registrarNoSePudoOrden(orden.id, texto);
        if (r.ok) {
          toast.success("Motivo guardado. La directiva lo verá.");
          setAbierta(false);
          onNoSePudo(texto);
        } else setError(r.error);
      });
      return;
    }
    if (esLabor && orden.labor) {
      const l = orden.labor;
      iniciar(async () => {
        const r = await marcarSocioDeLabor(l.laborId, l.paradaId, true);
        if (r.ok) {
          toast.success("Labor marcada como hecha.");
          setAbierta(false);
          onHecha();
        } else setError(r.error);
      });
      return;
    }
    if (!foto) return setError("Falta la foto de evidencia.");
    const partes = [
      lectura.trim() && `Lectura ${lectura.trim()}`,
      sello.trim() && `Sello ${sello.trim()}`,
      trabajos.length > 0 && trabajos.join(", "),
      detalle.trim(),
    ].filter(Boolean);
    iniciar(async () => {
      const r = await registrarEjecucion(orden.id, { mime: foto.mime, base64: foto.base64 }, partes.join(" · "));
      if (r.ok) {
        toast.success("Evidencia enviada. Queda por dar de alta.");
        setAbierta(false);
        onHecha();
      } else {
        setError(r.error);
      }
    });
  }

  return (
    <div className="body">
      <Card size="sm" style={{ boxShadow: `inset 4px 0 0 ${P.color}` }}>
        <CardContent className="flex flex-col gap-3">
          <span className="w-fit rounded-full px-2.5 py-1 text-xs font-semibold" style={{ color: P.color, background: P.fondo }}>
            {orden.texto} · Labor {posicion} de {total}
          </span>
          <div className="flex items-center gap-3">
            <AvatarSocio id={orden.socioId} nombre={orden.socioNombre} className="size-11 text-sm" />
            <div className="min-w-0">
              <span className="block text-xs text-muted-foreground">{orden.socioRut ? formatearRut(orden.socioRut) : "Sin RUT"}</span>
              <b className="block truncate text-base">{orden.socioNombre}</b>
              {orden.socioDireccion && (
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="size-3.5 shrink-0" aria-hidden />
                  {orden.socioDireccion}
                </span>
              )}
            </div>
          </div>
          {orden.detalle && (
            <p className="rounded-lg px-3 py-2 text-sm font-medium" style={{ background: P.fondo, color: P.color }}>
              {orden.detalle}
            </p>
          )}
        </CardContent>
      </Card>

      <Card size="sm">
        <CardContent>
          <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Qué hacer aquí</p>
          {esLabor && orden.labor ? (
            <p className="text-sm">
              <b>{orden.labor.titulo}</b>
              {orden.labor.lugar ? ` · ${orden.labor.lugar}` : ""}
              <span className="block text-muted-foreground">{orden.labor.cuando}</span>
            </p>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {P.hacer.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="outline"
          className="h-12"
          onClick={() => {
            setResultado("no");
            setAbierta(true);
          }}
        >
          No se pudo
        </Button>
        <Button
          className="h-12 text-white"
          style={{ background: P.color }}
          onClick={() => {
            setResultado("si");
            setAbierta(true);
          }}
        >
          {P.boton}
        </Button>
      </div>

      <Sheet open={abierta} onOpenChange={setAbierta}>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader>
            <SheetTitle>{resultado === "no" ? "¿Por qué no se pudo?" : P.boton}</SheetTitle>
            <SheetDescription>
              {resultado === "no" ? "El comité verá el motivo y la labor queda para reintentar." : `${orden.socioNombre}${orden.socioDireccion ? ` · ${orden.socioDireccion}` : ""}`}
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-4 px-4">
            <div className="flex flex-col gap-1.5">
              <Label>{P.pregunta}</Label>
              <div className="grid grid-cols-2 gap-2">
                <Opcion activa={resultado === "si"} onClick={() => setResultado("si")}>
                  Sí
                </Opcion>
                <Opcion activa={resultado === "no"} onClick={() => setResultado("no")}>
                  No se pudo
                </Opcion>
              </div>
            </div>

            {resultado === "si" && (
              <>
                {!esLabor && tipo !== "REPARACION" && (
                  <div className={cn("grid gap-3", tipo === "CORTE" ? "grid-cols-2" : "grid-cols-1")}>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="ord-lectura">{tipo === "CORTE" ? "Lectura al cortar" : "Lectura al reponer"}</Label>
                      <Input id="ord-lectura" inputMode="numeric" placeholder="Ej.: 1.204" value={lectura} onChange={(e) => setLectura(e.target.value)} className="h-11" />
                    </div>
                    {tipo === "CORTE" && (
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="ord-sello">N.º de sello</Label>
                        <Input id="ord-sello" inputMode="numeric" placeholder="Ej.: 0045" value={sello} onChange={(e) => setSello(e.target.value)} className="h-11" />
                      </div>
                    )}
                  </div>
                )}
                {tipo === "REPARACION" && (
                  <div className="flex flex-col gap-1.5">
                    <Label>Trabajo realizado</Label>
                    <div className="flex flex-wrap gap-2">
                      {TRABAJOS.map((t) => (
                        <Opcion key={t} activa={trabajos.includes(t)} onClick={() => setTrabajos((a) => (a.includes(t) ? a.filter((x) => x !== t) : [...a, t]))}>
                          {t}
                        </Opcion>
                      ))}
                    </div>
                  </div>
                )}

                {!esLabor && (
                <div className="flex flex-col gap-1.5">
                  <Label>Foto de evidencia</Label>
                  <input ref={entrada} type="file" accept="image/*" capture="environment" className="hidden" onChange={alElegir} />
                  {foto ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={foto.vista} alt="Foto de la evidencia" className="max-h-56 w-full rounded-lg border border-border object-contain" />
                      <Button type="button" variant="outline" size="sm" onClick={() => entrada.current?.click()}>
                        <Camera />
                        Cambiar foto
                      </Button>
                    </>
                  ) : (
                    <Button type="button" variant="outline" onClick={() => entrada.current?.click()} className="h-24 flex-col gap-2 border-dashed">
                      {procesando ? <Loader2 className="size-6 animate-spin" /> : <Camera className="size-6" />}
                      {procesando ? "Preparando la foto…" : "Sacar o elegir foto"}
                    </Button>
                  )}
                </div>
                )}
              </>
            )}

            {resultado === "no" && (
              <div className="flex flex-col gap-1.5">
                <Label>¿Por qué no se pudo?</Label>
                <div className="flex flex-wrap gap-2">
                  {P.motivos.map((m) => (
                    <Opcion key={m} activa={motivo === m} onClick={() => setMotivo(m)}>
                      {m}
                    </Opcion>
                  ))}
                </div>
              </div>
            )}

            {resultado && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ord-detalle">{resultado === "no" && motivo === "Otro motivo" ? "Cuéntale al comité qué pasó" : "Observación (opcional)"}</Label>
                <Textarea id="ord-detalle" rows={2} maxLength={250} value={detalle} onChange={(e) => setDetalle(e.target.value)} />
              </div>
            )}

            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>

          <SheetFooter className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-11" onClick={() => setAbierta(false)}>
              Cancelar
            </Button>
            <Button className="h-11" disabled={!resultado || enviando} onClick={guardar}>
              {enviando ? <Loader2 className="animate-spin" /> : <Check />}
              {resultado === "no" ? "Guardar motivo" : "Enviar"}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
