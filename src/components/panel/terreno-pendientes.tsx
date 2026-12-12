"use client";

import { useState } from "react";
import { Camera, CalendarDays, ClipboardList, MapPin, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardAction } from "@/components/ui/card";
import { EvidenciaDialog } from "@/components/panel/evidencia-dialog";
import { SociosDeLaborEnRuta } from "@/components/panel/socios-labor";
import { TIPOS_ORDEN, type TipoOrden } from "@/lib/ordenes";
import type { OrdenFila } from "@/lib/ordenes-datos";
import { TEXTO_ESTADO_LABOR, textoTipoLabor, type LaborFila } from "@/lib/labores-comun";
import { cn } from "@/lib/utils";

/** El color de cada tipo de orden, el mismo de la maqueta: corte en rojo, reposición en verde, reparación en ámbar. */
const COLOR: Partial<Record<TipoOrden, string>> = {
  CORTE: "bg-[#ffe8ec] text-[#c2132f]",
  REPOSICION: "bg-[#e3f6ec] text-[#0b7a46]",
  REPARACION: "bg-[#fff3d9] text-[#9a5b00]",
};

/** Qué hacer en cada parada, según el tipo de orden. */
const QUE_HACER: Partial<Record<TipoOrden, string[]>> = {
  CORTE: ["Verificar la deuda con el socio", "Cerrar la llave y sellar el medidor", "Sacar la foto con el servicio cortado"],
  REPOSICION: ["Retirar el sello", "Abrir la llave y revisar que no haya fugas", "Sacar la foto con el servicio repuesto"],
  REPARACION: ["Revisar el medidor y la conexión", "Hacer la reparación", "Sacar la foto de lo que quedó hecho"],
};

const fechaCorta = (iso: string) => iso.split("-").reverse().join("-");

/**
 * Lo que hay que hacer en terreno además de leer: las órdenes de corte, reposición y reparación que la directiva
 * aprobó, y las labores de las rutas con sus socios. Va dentro del modo terreno para no salir a otra pantalla.
 */
export function TerrenoPendientes({ ordenes, labores }: { ordenes: OrdenFila[]; labores: LaborFila[] }) {
  const [ejecutando, setEjecutando] = useState<OrdenFila | null>(null);

  if (ordenes.length === 0 && labores.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card px-6 py-14 text-center">
        <span className="flex size-11 items-center justify-center rounded-full bg-muted">
          <ClipboardList className="size-5 text-muted-foreground" />
        </span>
        <h2 className="mt-4 text-base font-semibold">No tienes pendientes</h2>
        <p className="mt-2 max-w-[44ch] text-sm leading-relaxed text-muted-foreground">Cuando la directiva ordene un corte, una reposición, una reparación o una labor, aparecerá aquí.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {ordenes.map((o) => (
        <Card key={o.id} size="sm">
          <CardHeader>
            <CardTitle className="text-[15px]">{o.socioNombre}</CardTitle>
            <CardDescription className="flex items-center gap-1">
              {o.socioDireccion ? (
                <>
                  <MapPin className="size-3.5 shrink-0" aria-hidden />
                  {o.socioDireccion}
                </>
              ) : (
                "Sin dirección"
              )}
            </CardDescription>
            <CardAction>
              <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", COLOR[o.tipo] ?? "bg-muted text-foreground")}>{TIPOS_ORDEN[o.tipo].texto}</span>
            </CardAction>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {o.detalle && <p className="text-sm text-muted-foreground">{o.detalle}</p>}
            {QUE_HACER[o.tipo] && (
              <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                {QUE_HACER[o.tipo]!.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
            <Button onClick={() => setEjecutando(o)} className="h-11 w-full">
              <Camera />
              Subir evidencia
            </Button>
          </CardContent>
        </Card>
      ))}

      {labores.map((l) => (
        <Card key={l.id} size="sm">
          <CardHeader>
            <CardTitle className="text-[15px]">{l.titulo}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span>L-{l.numero} · {textoTipoLabor(l.tipo)}</span>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="size-3.5" aria-hidden />
                {fechaCorta(l.fecha)}
                {l.hora ? ` · ${l.hora}` : ""}
              </span>
            </CardDescription>
            <CardAction>
              <span className="rounded-full bg-[#fff3d9] px-2.5 py-1 text-xs font-semibold text-[#9a5b00]">{TEXTO_ESTADO_LABOR[l.estado]}</span>
            </CardAction>
          </CardHeader>
          <CardContent>
            <p className="mb-1 flex items-center gap-1.5 text-sm text-muted-foreground">
              <Wrench className="size-3.5" aria-hidden />
              {l.rutas.map((r) => r.nombre).join(", ")}
            </p>
            <SociosDeLaborEnRuta laborId={l.id} socios={l.socios} bloqueada={l.estado === "HECHA"} />
          </CardContent>
        </Card>
      ))}

      {ejecutando && (
        <EvidenciaDialog
          orden={{ id: ejecutando.id, tipo: ejecutando.tipo, socioNombre: ejecutando.socioNombre, direccion: ejecutando.socioDireccion }}
          onCerrar={() => setEjecutando(null)}
        />
      )}
    </div>
  );
}
