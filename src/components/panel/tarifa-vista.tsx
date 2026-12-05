"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, ChevronDown, Download, FileSpreadsheet, FileText, Gauge, Loader2, Pencil, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { consultarTarifa, guardarProduccion, type DatosPantallaTarifa } from "@/app/panel/tarifa/actions";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { DatosTarifa } from "@/lib/tarifa";
import { MESES_CORTOS, metros, porcentaje, promedio, totalesDeAgua, type MesTarifa } from "@/lib/tarifa-comun";
import { cn } from "@/lib/utils";

export type TarifaVigente = {
  cargoFijo: number | null;
  valorM3: number | null;
  cargoFijoComercial: number | null;
  valorM3Comercial: number | null;
};

const CARD = "rounded-[22px] border border-white bg-white/90 shadow-[0_1px_2px_rgba(17,12,46,0.04),0_12px_32px_-12px_rgba(58,12,227,0.14)]";
const MESES_LARGOS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

const clp = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(Math.round(n)).toLocaleString("es-CL")}`;
const numero = (n: number, d = 0) => n.toLocaleString("es-CL", { minimumFractionDigits: d, maximumFractionDigits: d });
const indiceMes = (mes: string) => Number(mes.slice(5, 7)) - 1;

export function TarifaVista({
  anioInicial,
  limites,
  iniciales,
  tarifa,
  puedeCambiarTarifa,
}: {
  anioInicial: number;
  limites: { desde: number; hasta: number };
  iniciales: DatosPantallaTarifa;
  tarifa: TarifaVigente;
  puedeCambiarTarifa: boolean;
}) {
  const cliente = useQueryClient();
  const [anio, setAnio] = useState(anioInicial);
  // Al cambiar de año se queda lo anterior a la vista hasta que llega lo nuevo: sin pantallazos.
  const { data: datos, isFetching } = useQuery({
    queryKey: ["tarifa", anio],
    queryFn: () => consultarTarifa(anio),
    initialData: anio === anioInicial ? iniciales : undefined,
    placeholderData: keepPreviousData,
  });
  const [exportar, setExportar] = useState(false);
  const [registrando, setRegistrando] = useState(false);

  function cambiarAnio(a: number) {
    setAnio(a);
    // La dirección guarda el año, para volver al mismo al recargar.
    window.history.replaceState(null, "", `/panel/tarifa?anio=${a}`);
  }

  /** Muestra la lectura al instante; si el servidor la rechaza, vuelve a lo que había. */
  async function guardarLectura(mes: string, texto: string) {
    const clave = ["tarifa", anio];
    await cliente.cancelQueries({ queryKey: clave });
    const antes = cliente.getQueryData<DatosPantallaTarifa>(clave);
    const limpio = texto.replace(/[.\s]/g, "");
    if (/^\d*$/.test(limpio)) {
      cliente.setQueryData<DatosPantallaTarifa>(clave, (d) => d && { ...d, meses: d.meses.map((m) => (m.mes === mes ? { ...m, producido: limpio ? Number(limpio) : null } : m)) });
    }
    const r = await guardarProduccion({ [mes]: texto });
    if (!r.ok) cliente.setQueryData(clave, antes);
    void cliente.invalidateQueries({ queryKey: clave });
    return r;
  }

  // Cierra el menú de exportar al tocar fuera.
  useEffect(() => {
    if (!exportar) return;
    const cerrar = () => setExportar(false);
    window.addEventListener("click", cerrar);
    return () => window.removeEventListener("click", cerrar);
  }, [exportar]);

  if (!datos) return null;

  const anios = [limites.hasta - 2, limites.hasta - 1, limites.hasta].filter((a) => a >= limites.desde);
  const conDatos = datos.meses.filter((m) => m.facturado > 0);
  const agua = totalesDeAgua(datos.meses);
  const promedioMensual = conDatos.length ? agua.facturado / conDatos.length : null;
  const [penultimo, ultimo] = conDatos.slice(-2);
  const variacion = conDatos.length >= 2 ? ((ultimo.facturado - penultimo.facturado) / penultimo.facturado) * 100 : null;

  return (
    <div className="mx-auto w-full max-w-[1240px] pb-8 text-[#15132B]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-[#6E6A86]">Finanzas</p>
          <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em] sm:text-[32px]">Datos tarifarios</h1>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full bg-white/70 p-1 ring-1 ring-[#E4E0F2]">
            {anios.map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => a !== anio && cambiarAnio(a)}
                aria-pressed={anio === a}
                className={cn("h-8 rounded-full px-3.5 text-[13.5px] font-medium tabular-nums transition", anio === a ? "bg-[#110C2E] text-white" : "text-[#5B5970] hover:text-[#15132B]")}
              >
                {a}
              </button>
            ))}
          </div>
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setExportar(!exportar)} aria-label="Exportar" aria-expanded={exportar} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#E4E0F2] bg-white px-4 text-[13.5px] font-semibold hover:bg-[#F7F6FB]">
              <Download className="size-4" aria-hidden />
              <span className="hidden sm:inline">Exportar</span>
              <ChevronDown className="size-3.5 text-[#8D89A6]" aria-hidden />
            </button>
            {exportar && (
              <div className="absolute right-0 top-12 z-30 w-[250px] rounded-2xl border border-[#ECEAF3] bg-white p-1.5 shadow-xl">
                {(
                  [
                    [FileText, "Informe PDF", "Para la asamblea o la SSR", `/panel/tarifa/pdf?anio=${anio}`, true],
                    [FileSpreadsheet, "Consumos en Excel", "Mes a mes por arranque", `/panel/tarifa/consumos?anio=${anio}`, false],
                  ] as [LucideIcon, string, string, string, boolean][]
                ).map(([I, t, d, href, nueva]) => (
                  <a key={t} href={href} {...(nueva ? { target: "_blank", rel: "noopener" } : {})} onClick={() => setExportar(false)} className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-[#F7F6FB]">
                    <I className="mt-0.5 size-4 text-[#3A0CE3]" aria-hidden />
                    <span>
                      <span className="block text-[13.5px] font-medium">{t}</span>
                      <span className="block text-[12px] text-[#8D89A6]">{d}</span>
                    </span>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={cn("mt-6 grid grid-cols-1 gap-4 transition-opacity lg:grid-cols-12", isFetching && datos !== iniciales && "opacity-70")}>
        {/* Agua del año */}
        <section className={cn(CARD, "min-w-0 p-5 sm:p-7 lg:col-span-8")}>
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
            <div>
              <p className="text-[13.5px] text-[#6E6A86]">Agua facturada en {anio}</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-[40px] leading-none font-semibold tracking-[-0.03em] tabular-nums sm:text-[48px]">{metros(agua.facturado)}</span>
                <span className="text-[18px] font-medium text-[#6E6A86]">m³</span>
              </p>
            </div>
            {promedioMensual !== null && (
              <div className="flex gap-6 sm:gap-8">
                <div>
                  <p className="text-[12.5px] text-[#8D89A6]">Promedio mensual</p>
                  <p className="mt-0.5 text-[17px] font-semibold tabular-nums">{metros(Math.round(promedioMensual))} m³</p>
                </div>
                {variacion !== null && (
                  <div>
                    <p className="text-[12.5px] text-[#8D89A6]">
                      {MESES_CORTOS[indiceMes(ultimo.mes)]} vs {MESES_CORTOS[indiceMes(penultimo.mes)].toLowerCase()}
                    </p>
                    <p className={cn("mt-0.5 inline-flex items-center gap-1 text-[17px] font-semibold tabular-nums", variacion >= 0 ? "text-[#3A0CE3]" : "text-rose-600")}>
                      {variacion >= 0 ? <ArrowUpRight className="size-4" aria-hidden /> : <ArrowDownRight className="size-4" aria-hidden />}
                      {numero(Math.abs(variacion), 1)} %
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="mt-7">
            {conDatos.length ? <Curva key={anio} anio={anio} meses={datos.meses} promedio={promedioMensual!} /> :<p className="py-16 text-center text-[14px] text-[#8D89A6]">Sin boletas este año</p>}
          </div>
        </section>

        <Tarifa tarifa={tarifa} puedeCambiar={puedeCambiarTarifa} consumo={datos.consumo} />

        {/* Balance del agua */}
        <section className={cn(CARD, "flex min-w-0 flex-col p-5 sm:p-6 lg:col-span-4")}>
          <h2 className="text-[15px] font-semibold">Balance del agua</h2>
          <p className="text-[13px] text-[#8D89A6]">Lo que sale del estanque vs lo que se cobra</p>
          <div className="mt-5 space-y-3">
            {agua.producido > 0 ? (
              <div className="rounded-2xl p-4 ring-1 ring-[#EEEDF3]">
                <div className="flex items-center justify-between">
                  <p className="text-[13.5px] text-[#5B5970]">Producida</p>
                  <p className="text-[15px] font-semibold tabular-nums">{metros(agua.producido)} m³</p>
                </div>
                <div className="mt-2.5 h-2.5 rounded-full bg-[#F4F3F9]">
                  <div className="h-full rounded-full bg-[#8F7BFF]" style={{ width: `${(agua.producido / Math.max(agua.producido, agua.facturado)) * 100}%` }} />
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border-[1.5px] border-dashed border-[#D9D5EA] p-4">
                <div className="flex items-center justify-between">
                  <p className="text-[13.5px] text-[#5B5970]">Producida</p>
                  <p className="text-[13px] text-[#A9A6B8]">sin lectura</p>
                </div>
                <div className="mt-2.5 h-2.5 rounded-full bg-[repeating-linear-gradient(135deg,#EEECF5_0_4px,#FAF9FD_4px_8px)]" />
              </div>
            )}
            <div className="rounded-2xl bg-[#F6F4FF] p-4">
              <div className="flex items-center justify-between">
                <p className="text-[13.5px] text-[#5B5970]">Facturada</p>
                <p className="text-[15px] font-semibold tabular-nums">{metros(agua.facturado)} m³</p>
              </div>
              <div className="mt-2.5 h-2.5 rounded-full bg-[#EAE6FB]">
                <div className="h-full rounded-full bg-[#3A0CE3]" style={{ width: `${agua.facturado ? (agua.facturado / Math.max(agua.producido, agua.facturado)) * 100 : 0}%` }} />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-2xl p-4 ring-1 ring-[#EEEDF3]">
              <p className="text-[13.5px] text-[#5B5970]">Pérdidas de la red</p>
              <p className={cn("text-[15px] font-semibold tabular-nums", agua.noFacturada === null && "text-[#C3C0D2]")}>{agua.noFacturada === null ? "? %" : porcentaje(agua.noFacturada)}</p>
            </div>
          </div>
          <button data-solo-edicion type="button" onClick={() => setRegistrando(true)} className="mt-5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#3A0CE3] text-[13.5px] font-semibold text-white hover:bg-[#3209C9] lg:mt-auto">
            <Gauge className="size-4" aria-hidden />
            Registrar macromedidor
          </button>
        </section>

        <Consumo consumo={datos.consumo} />

        <Resultado datos={datos} />
      </div>

      {registrando && (
        <RegistrarMacromedidor meses={datos.meses} guardar={guardarLectura} onCerrar={() => setRegistrando(false)} />
      )}
    </div>
  );
}

/** Curva suave del agua facturada. Los meses del comienzo sin boletas quedan rayados. */
function Curva({ anio, meses, promedio: prom }: { anio: number; meses: MesTarifa[]; promedio: number }) {
  const valores = MESES_CORTOS.map((_, i) => {
    const m = meses.find((x) => indiceMes(x.mes) === i);
    return m && m.facturado > 0 ? m.facturado : null;
  });
  const indices = valores.flatMap((v, i) => (v === null ? [] : [i]));
  const primero = indices[0];
  const ultimo = indices.at(-1)!;
  const [encima, setEncima] = useState<number>(ultimo);

  const W = 1100;
  const H = 220;
  const reales = indices.map((i) => valores[i]!);
  const min = Math.min(...reales);
  const max = Math.max(...reales);
  const holgura = Math.max((max - min) * 0.6, max * 0.15);
  const lo = Math.max(0, min - holgura);
  const hi = max + holgura * 0.25;
  const x = (i: number) => (i / 11) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;

  const pts = indices.map((i) => [x(i), y(valores[i]!)] as const);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1];
    const [x1, y1] = pts[k];
    const c = (x1 - x0) / 2;
    d += ` C${x0 + c},${y0} ${x1 - c},${y1} ${x1},${y1}`;
  }
  const area = `${d} L${pts.at(-1)![0]},${H} L${pts[0][0]},${H} Z`;
  const v = valores[encima];

  return (
    <div>
      <div className="relative h-[200px] sm:h-[230px]">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="tarifa-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#3A0CE3" stopOpacity=".22" />
              <stop offset="1" stopColor="#3A0CE3" stopOpacity="0" />
            </linearGradient>
            <pattern id="tarifa-rayado" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="8" height="8" fill="#FAF9FD" />
              <line x1="0" y1="0" x2="0" y2="8" stroke="#EEECF5" strokeWidth="3" />
            </pattern>
          </defs>
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} stroke="#ECEAF5" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
          ))}
          {primero > 0 && <rect x="0" y="0" width={x(primero) - 24} height={H} rx="10" fill="url(#tarifa-rayado)" />}
          {pts.length > 1 && <path d={area} fill="url(#tarifa-area)" />}
          {pts.length > 1 && <path d={d} fill="none" stroke="#3A0CE3" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />}
          <line x1={x(primero)} x2={x(ultimo)} y1={y(prom)} y2={y(prom)} stroke="#F59E0B" strokeWidth="1.5" strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />
        </svg>
        {primero > 1 && (
          <div className="absolute inset-y-0 left-0 flex items-center" style={{ width: `${((primero - 0.4) / 11) * 100}%` }}>
            <p className="mx-auto max-w-[110px] text-center text-[12px] leading-snug text-[#A9A6B8]">
              Sin lecturas
              <br />
              {MESES_CORTOS[0].toLowerCase()} a {MESES_CORTOS[primero - 1].toLowerCase()}
            </p>
          </div>
        )}
        {v !== null && (
          <>
            <div className="pointer-events-none absolute inset-y-0 w-px bg-[#3A0CE3]/25" style={{ left: `${(encima / 11) * 100}%` }} />
            <span className="pointer-events-none absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#3A0CE3] shadow" style={{ left: `${(encima / 11) * 100}%`, top: `${(y(v) / H) * 100}%` }} />
            <div className={cn("pointer-events-none absolute -top-1 rounded-xl bg-[#110C2E] px-3 py-2 whitespace-nowrap text-white shadow-lg", encima > 6 ? "-translate-x-[calc(100%+12px)]" : "translate-x-3")} style={{ left: `${(encima / 11) * 100}%` }}>
              <p className="text-[11.5px] text-white/60">
                {MESES_CORTOS[encima]} {anio}
              </p>
              <p className="text-[15px] font-semibold tabular-nums">{metros(v)} m³</p>
            </div>
          </>
        )}
        <div className="absolute inset-0 flex" onMouseLeave={() => setEncima(ultimo)}>
          {MESES_CORTOS.map((m, i) => (
            <div key={m} className="h-full flex-1" onMouseEnter={() => valores[i] !== null && setEncima(i)} />
          ))}
        </div>
      </div>
      <div className="relative mt-3 h-4 text-[11.5px]">
        {MESES_CORTOS.map((m, i) => (
          <span
            key={m}
            className={cn("absolute top-0", i === 0 ? "" : i === 11 ? "-translate-x-full" : "-translate-x-1/2", encima === i ? "font-semibold text-[#3A0CE3]" : valores[i] === null ? "text-[#C9C6D6]" : "text-[#6E6A86]")}
            style={{ left: `${(i / 11) * 100}%` }}
          >
            <span className="sm:hidden">{m[0]}</span>
            <span className="hidden sm:inline">{m}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Tarifa({ tarifa, puedeCambiar, consumo }: { tarifa: TarifaVigente; puedeCambiar: boolean; consumo: DatosTarifa["consumo"] }) {
  const inicial = consumo && consumo.arranques > 0 ? Math.round(consumo.m3 / consumo.arranques) : 20;
  const [m3, setM3] = useState(Math.min(60, inicial));
  const completa = tarifa.cargoFijo !== null && tarifa.valorM3 !== null;
  const boleta = completa ? tarifa.cargoFijo! + m3 * tarifa.valorM3! : 0;
  const pctFijo = boleta > 0 ? (tarifa.cargoFijo! / boleta) * 100 : 0;

  return (
    <section className="relative min-w-0 overflow-hidden rounded-[22px] bg-[#110C2E] p-5 text-white shadow-[0_20px_40px_-16px_rgba(17,12,46,0.55)] sm:p-7 lg:col-span-4">
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-20 size-64 rounded-full bg-[#3A0CE3]/50 blur-3xl" />
      <div className="relative flex items-start justify-between">
        <div>
          <p className="text-[15px] font-semibold">Tarifa vigente</p>
          <p className="mt-0.5 text-[13px] text-white/45">Residencial</p>
        </div>
        {puedeCambiar && (
          <Link href="/panel/configuracion?seccion=facturacion" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[12.5px] font-medium hover:bg-white/15">
            <Pencil className="size-3" aria-hidden />
            Cambiar
          </Link>
        )}
      </div>
      <div className="relative mt-6 grid grid-cols-2 gap-3">
        {(
          [
            ["Cargo fijo", tarifa.cargoFijo],
            ["Por m³", tarifa.valorM3],
          ] as const
        ).map(([t, n]) => (
          <div key={t} className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
            <p className="text-[12px] text-white/50">{t}</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums">{n === null ? "—" : clp(n)}</p>
          </div>
        ))}
      </div>
      {completa && (
        <div className="relative mt-6 border-t border-white/10 pt-5">
          <div className="flex items-baseline justify-between">
            <label htmlFor="tarifa-consumo" className="text-[13px] text-white/60">
              Si un socio consume
            </label>
            <p className="text-[15px] font-semibold tabular-nums">{m3} m³</p>
          </div>
          <input id="tarifa-consumo" type="range" min={0} max={60} value={m3} onChange={(e) => setM3(Number(e.target.value))} className="mt-3 w-full accent-[#8F7BFF]" />
          <div className="mt-4 flex items-end justify-between">
            <p className="text-[13px] text-white/60">paga</p>
            <p className="text-[34px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{clp(boleta)}</p>
          </div>
          <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-white/10">
            <span className="bg-white/50" style={{ width: `${pctFijo}%` }} />
            <span className="flex-1 bg-[#8F7BFF]" />
          </div>
          <div className="mt-2 flex justify-between text-[11.5px] text-white/45">
            <span>Cargo fijo {numero(pctFijo)} %</span>
            <span>Consumo {numero(100 - pctFijo)} %</span>
          </div>
        </div>
      )}
    </section>
  );
}

function Consumo({ consumo }: { consumo: DatosTarifa["consumo"] }) {
  const max = consumo ? Math.max(1, ...consumo.rangos.map((r) => r.arranques)) : 1;
  const altos = consumo?.rangos.at(-1)?.arranques ?? 0;
  return (
    <section className={cn(CARD, "min-w-0 p-5 sm:p-6 lg:col-span-4")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold">Consumo por arranque</h2>
          {consumo && (
            <p className="text-[13px] text-[#8D89A6]">
              {MESES_LARGOS[indiceMes(consumo.mes)]} · {consumo.arranques} {consumo.arranques === 1 ? "arranque" : "arranques"}
            </p>
          )}
        </div>
        {consumo && (
          <p className="text-right">
            <span className="block text-[20px] font-semibold tabular-nums">{promedio(consumo.m3 / Math.max(1, consumo.arranques))} m³</span>
            <span className="text-[11.5px] text-[#8D89A6]">promedio</span>
          </p>
        )}
      </div>
      {consumo ? (
        <>
          <ul className="mt-5 space-y-2.5">
            {consumo.rangos.map((r, i) => (
              <li key={r.nombre} className="grid grid-cols-[84px_1fr_24px] items-center gap-3 text-[13px]">
                <span className="text-[#5B5970]">{r.nombre}</span>
                <span className="h-6 overflow-hidden rounded-md bg-[#F4F3F9]">
                  <span className={cn("block h-full rounded-md", i === consumo.rangos.length - 1 ? "bg-[#F59E0B]" : "bg-[#8F7BFF]")} style={{ width: `${(r.arranques / max) * 100}%` }} />
                </span>
                <span className={cn("text-right font-semibold tabular-nums", !r.arranques && "text-[#C3C0D2]")}>{r.arranques}</span>
              </li>
            ))}
          </ul>
          {altos > 0 && (
            <p className="mt-4 text-[12.5px] leading-relaxed text-[#6E6A86]">
              <span className="font-semibold text-amber-700">
                {altos} {altos === 1 ? "arranque" : "arranques"}
              </span>{" "}
              {altos === 1 ? "pasa" : "pasan"} los 30 m³. Revisa si son comerciales.
            </p>
          )}
        </>
      ) : (
        <p className="py-12 text-center text-[14px] text-[#8D89A6]">Sin boletas con consumo</p>
      )}
    </section>
  );
}

function Resultado({ datos }: { datos: Pick<DatosTarifa, "ingresos" | "egresos" | "totalIngresos" | "totalEgresos"> }) {
  const resultado = datos.totalIngresos - datos.totalEgresos;
  const detalle = (lineas: { nombre: string; monto: number }[]) => {
    const conMonto = lineas.filter((l) => l.monto !== 0);
    if (conMonto.length === 0) return "Sin registros";
    return conMonto.length === 1 ? conMonto[0].nombre : `${conMonto[0].nombre} y ${conMonto.length - 1} más`;
  };
  const gastos = datos.egresos.filter((l) => l.monto !== 0).length;
  return (
    <section className={cn(CARD, "flex min-w-0 flex-col p-5 sm:p-6 lg:col-span-4")}>
      <h2 className="text-[15px] font-semibold">Resultado del año</h2>
      <p className={cn("mt-3 text-[34px] leading-none font-semibold tracking-[-0.02em] tabular-nums", resultado < 0 ? "text-rose-600" : "text-emerald-700")}>{clp(resultado)}</p>
      <div className="mt-5 space-y-3">
        {(
          [
            ["Ingresos", detalle(datos.ingresos), datos.totalIngresos, ArrowDownRight, "bg-emerald-50 text-emerald-700"],
            ["Gastos", detalle(datos.egresos), datos.totalEgresos, ArrowUpRight, "bg-rose-50 text-rose-600"],
          ] as const
        ).map(([t, d, total, I, color]) => (
          <div key={t} className="flex items-center gap-3">
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", color)}>
              <I className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-medium">{t}</p>
              <p className="truncate text-[12px] text-[#8D89A6]">{d}</p>
            </div>
            <p className="text-[14.5px] font-semibold tabular-nums">{clp(total)}</p>
          </div>
        ))}
      </div>
      {gastos <= 1 && (
        <div className="mt-5 rounded-2xl bg-[#FFF8EB] p-3.5 text-[12.5px] leading-relaxed text-amber-900 lg:mt-auto">
          {gastos === 0 ? "No hay gastos registrados." : "Solo hay 1 gasto registrado."} Suma energía, cloro y mantención en <b className="font-semibold">Caja</b> para un resultado real.
        </div>
      )}
    </section>
  );
}

/** Anota lo que marcó el macromedidor en un mes del año. En blanco borra la lectura. */
function RegistrarMacromedidor({
  meses,
  guardar: guardarLectura,
  onCerrar,
}: {
  meses: MesTarifa[];
  guardar: (mes: string, texto: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  onCerrar: () => void;
}) {
  const inicial = [...meses].reverse().find((m) => m.producido === null) ?? meses.at(-1);
  const [mes, setMes] = useState(inicial?.mes ?? "");
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [pendiente, iniciar] = useTransition();
  const actual = meses.find((m) => m.mes === mes);
  const texto = textos[mes] ?? (actual?.producido == null ? "" : String(actual.producido));

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    iniciar(async () => {
      const r = await guardarLectura(mes, texto);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      onCerrar();
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent className="max-w-[400px] rounded-2xl p-6 sm:max-w-[400px]">
        <DialogTitle className="text-lg font-semibold">Registrar macromedidor</DialogTitle>
        <form onSubmit={guardar} className="mt-2 flex flex-col gap-4">
          <label className="flex flex-col gap-2 text-[13px] font-medium text-[#5B5970]">
            Mes
            <select value={mes} onChange={(e) => setMes(e.target.value)} className="h-10 rounded-xl border border-[#E4E0F2] bg-white px-3 text-[14px] text-[#15132B] outline-none focus-visible:ring-2 focus-visible:ring-[#3A0CE3]/30">
              {meses.map((m) => (
                <option key={m.mes} value={m.mes}>
                  {MESES_LARGOS[indiceMes(m.mes)]}
                  {m.producido !== null ? ` · ${metros(m.producido)} m³` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-2 text-[13px] font-medium text-[#5B5970]">
            Agua producida (m³)
            <input
              inputMode="numeric"
              autoComplete="off"
              value={texto}
              onChange={(e) => setTextos((t) => ({ ...t, [mes]: e.target.value }))}
              className="h-10 rounded-xl border border-[#E4E0F2] bg-white px-3 text-right text-[14px] text-[#15132B] tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[#3A0CE3]/30"
            />
          </label>
          <button type="submit" disabled={pendiente || !mes} className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#3A0CE3] text-[13.5px] font-semibold text-white hover:bg-[#3209C9] disabled:opacity-60">
            {pendiente && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Guardar
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
