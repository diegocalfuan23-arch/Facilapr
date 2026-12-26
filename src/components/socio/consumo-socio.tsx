"use client";

import { useState } from "react";
import { CabeceraTarjeta, clp, Pastilla, SinDatos, SUAVE, TARJETA, TENUE } from "@/components/socio/piezas";
import { cn } from "@/lib/utils";

export type MesConsumo = { periodo: string; mes: string; corto: string; m3: number; monto: number };

/** El consumo de los últimos meses. Al pasar por una barra se ve el detalle de ese mes. */
export function ConsumoSocio({ meses }: { meses: MesConsumo[] }) {
  const [foco, setFoco] = useState<number | null>(null);
  const actual = meses.at(-1);
  if (!actual) {
    return (
      <section data-tour="soc-consumo" className={TARJETA}>
        <CabeceraTarjeta titulo="Consumo" />
        <SinDatos>Aparece con tu primera lectura.</SinDatos>
      </section>
    );
  }

  const previos = meses.slice(0, -1);
  const promedio = previos.length ? Math.round(previos.reduce((s, b) => s + b.m3, 0) / previos.length) : null;
  const tope = Math.max(10, Math.ceil(Math.max(...meses.map((b) => b.m3)) / 10) * 10);
  const marcas = [tope, tope / 2, 0];
  const sel = (foco === null ? undefined : meses[foco]) ?? actual;
  const dif = promedio === null ? 0 : actual.m3 - promedio;

  return (
    <section data-tour="soc-consumo" className={TARJETA}>
      <CabeceraTarjeta titulo="Consumo">
        {promedio !== null && (
          <span className={cn("flex items-center gap-2 text-[12px]", TENUE)}>
            <span aria-hidden className="h-0 w-4 border-t-[1.5px] border-dashed border-[#8c89a3]" />
            Promedio {promedio} m³
          </span>
        )}
      </CabeceraTarjeta>
      <div className="px-5 pt-5 pb-4">
        <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-[28px] leading-none font-bold tracking-[-0.02em] tabular-nums">{sel.m3} m³</p>
          <p className={cn("text-[13px]", TENUE)}>
            {sel.mes} · {clp(sel.monto)}
          </p>
          {foco === null && dif > 0 && (
            <Pastilla tono="warning" punto={false}>
              +{dif} m³ sobre tu promedio
            </Pastilla>
          )}
        </div>

        <div className="mt-5 flex gap-3">
          <div aria-hidden className={cn("flex h-44 flex-col justify-between pb-6 text-right text-[11px] tabular-nums", SUAVE)}>
            {marcas.map((m) => (
              <span key={m} className="-translate-y-1/2 leading-none first:translate-y-0 last:translate-y-0">
                {m}
              </span>
            ))}
          </div>
          <div className="relative h-44 flex-1" onMouseLeave={() => setFoco(null)}>
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
              {marcas.map((m) => (
                <span key={m} className={cn("h-px", m === 0 ? "bg-[#dcdae6]" : "bg-[#f0eff5]")} />
              ))}
            </div>
            <div role="group" aria-label="Consumo por mes" className="absolute inset-0 flex items-end gap-[6px] sm:gap-3">
              {meses.map((b, i) => {
                const ultimo = i === meses.length - 1;
                const activo = foco === i || (foco === null && ultimo);
                return (
                  <button
                    key={b.periodo}
                    type="button"
                    onMouseEnter={() => setFoco(i)}
                    onFocus={() => setFoco(i)}
                    onBlur={() => setFoco(null)}
                    aria-label={`${b.mes}: ${b.m3} m³, ${clp(b.monto)}`}
                    className="group/b flex h-full flex-1 flex-col items-center justify-end gap-2 outline-none"
                  >
                    <span className="relative flex w-full max-w-[34px] flex-1 items-end">
                      <span
                        className={cn("w-full rounded-t-[4px] transition-colors group-focus-visible/b:ring-2 group-focus-visible/b:ring-primary/40", ultimo ? "bg-[#3A0CE3]" : activo ? "bg-[#9fb2e8]" : "bg-[#cfd8f3]")}
                        style={{ height: `${Math.max(3, (b.m3 / tope) * 100)}%` }}
                      />
                    </span>
                    <span className={cn("h-4 text-[11px] leading-4", activo ? "font-semibold text-[#17152b]" : SUAVE)}>{b.corto}</span>
                  </button>
                );
              })}
            </div>
            {promedio !== null && <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t-[1.5px] border-dashed border-[#8c89a3]/70" style={{ bottom: `calc(24px + (100% - 24px) * ${promedio / tope})` }} />}
          </div>
        </div>
      </div>
    </section>
  );
}
