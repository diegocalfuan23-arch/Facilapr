"use client";

import { useState } from "react";
import { BORDE, clp, Dato, Encabezado, SinDatos, TARJETA } from "@/components/socio/piezas";
import { TablaBoletas, type FilaBoleta } from "@/components/socio/tabla-boletas";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/** Todas las boletas del socio, un año a la vez. `children` va entre el título y el resumen. */
export function BoletasSocio({ boletas, base, pagarEn, children }: { boletas: FilaBoleta[]; base: string; pagarEn: string | null; children?: React.ReactNode }) {
  const anios = [...new Set(boletas.map((b) => b.anio))].sort().reverse();
  const [anio, setAnio] = useState(anios[0] ?? "");
  const lista = boletas.filter((b) => b.anio === anio);
  const validas = lista.filter((b) => b.estado !== "ANULADA");
  const debe = validas.reduce((s, b) => s + b.debe, 0);
  const conConsumo = validas.filter((b) => b.m3 !== null);
  const m3 = conConsumo.reduce((s, b) => s + (b.m3 ?? 0), 0);
  const meses = new Set(conConsumo.map((b) => b.mes)).size;

  return (
    <>
      <Encabezado titulo="Boletas">
        {anios.length > 0 && (
          <Select value={anio} onValueChange={(v) => v && setAnio(v)}>
            <SelectTrigger aria-label="Año" className={cn("w-[100px] rounded-lg bg-white data-[size=default]:h-9", BORDE)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {anios.map((a) => (
                <SelectItem key={a} value={a}>
                  {a}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Encabezado>
      {children}
      {boletas.length > 0 && (
        <div className={cn(TARJETA, "mb-4 grid grid-cols-3")}>
          <Dato titulo="Boletas" valor={String(validas.length)} sub={anio} />
          <Dato titulo="Total pagado" valor={clp(validas.reduce((s, b) => s + b.pagado, 0))} sub={debe > 0 ? `Debes ${clp(debe)}` : "Sin deuda"} />
          <Dato titulo="Consumo" valor={`${m3} m³`} sub={`${meses ? Math.round(m3 / meses) : 0} m³ al mes`} />
        </div>
      )}
      <div className={TARJETA}>{lista.length > 0 ? <TablaBoletas lista={lista} base={base} pagarEn={pagarEn} /> : <SinDatos>Todavía no tienes boletas.</SinDatos>}</div>
    </>
  );
}
