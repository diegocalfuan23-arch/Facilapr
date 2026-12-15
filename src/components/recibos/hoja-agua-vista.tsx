/* eslint-disable @next/next/no-img-element -- logo, timbre y QR vienen incrustados como data URL. */
import type { HojaVista } from "@/lib/hoja-vista";
import { cn } from "@/lib/utils";

/** La hoja del agua en pantalla: el diseño de la maqueta, con los mismos datos que el PDF (recibo o boleta del SII). */

const AZUL = "#1d4b85";

function Seccion({ titulo, children, className }: { titulo: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={className}>
      <h4 className="px-2.5 py-1 text-[10.5px] font-bold text-white" style={{ background: AZUL }}>
        {titulo}
      </h4>
      <div className="px-2.5 pt-2">{children}</div>
    </section>
  );
}

export function HojaAguaVista({ hoja: h }: { hoja: HojaVista }) {
  const mayor = Math.max(...h.historial.map((x) => x.m3), 1);
  const hayConsumo = h.lecturas.length > 0 || h.historial.length > 0;
  const colorRecuadro = h.tributario ? "#c62828" : AZUL;

  return (
    <article className="relative flex-none overflow-hidden rounded-lg border bg-white p-4 text-[11px] leading-snug text-[#1f2633] shadow-[0_8px_24px_-14px_rgb(29_15_134/0.35)] sm:p-5 print:border-0 print:shadow-none">
      {h.marca ? (
        <span aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-[32deg] text-[40px] font-black tracking-wider whitespace-nowrap text-[#e8a0a6]/45 select-none sm:text-[56px]">
          {h.marca}
        </span>
      ) : null}

      <header className="flex flex-col gap-3 sm:flex-row">
        <div className="flex min-w-0 flex-1 gap-2.5">
          {h.comite.logo ? <img src={h.comite.logo} alt="" className="size-12 flex-none object-contain object-left-top" /> : null}
          <div className="min-w-0">
            <p className="text-[12.5px] leading-tight font-extrabold" style={{ color: AZUL }}>
              {h.comite.nombre}
            </p>
            {h.comite.lineas.map((l, i) => (
              <p key={i} className="text-[9.5px] text-[#5b6577]">
                {l}
              </p>
            ))}
          </div>
        </div>
        <div className="flex-none border-2 px-3 py-2 text-center font-bold sm:self-start" style={{ borderColor: colorRecuadro, color: colorRecuadro }}>
          {h.recuadro.map((t, i) => (
            <p key={i} className={cn(i === 0 || i === h.recuadro.length - 1 ? "text-[12px]" : "text-[10px]", i > 0 && "mt-1")}>
              {t}
            </p>
          ))}
        </div>
      </header>

      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_170px]">
        <Seccion titulo="Datos del cliente">
          <dl className="grid grid-cols-[64px_1fr] gap-y-0.5">
            {h.cliente.map(([l, v]) => (
              <div key={l} className="contents">
                <dt className="text-[#6b7385]">{l}</dt>
                <dd className={cn("min-w-0 break-words", l === "Nombre" && "font-bold")}>{v}</dd>
              </div>
            ))}
          </dl>
        </Seccion>
        <div className="text-center">
          {h.numeroServicio ? (
            <>
              <p className="text-[9px] font-bold" style={{ color: AZUL }}>
                N° DE SERVICIO
              </p>
              <p className="text-[18px] leading-tight font-extrabold">{h.numeroServicio}</p>
            </>
          ) : null}
          {h.periodo ? (
            <>
              <p className="mt-1 text-[9px] font-bold" style={{ color: AZUL }}>
                PERÍODO FACTURADO
              </p>
              <p className="text-[13px] font-extrabold uppercase">{h.periodo}</p>
            </>
          ) : null}
          {h.fechas.map(([l, v]) => (
            <p key={l} className="mt-1 flex justify-between gap-2 text-[9.5px] text-[#6b7385]">
              <span>{l}</span>
              <span className="text-[#1f2633]">{v}</span>
            </p>
          ))}
        </div>
      </div>

      <div className={cn("mt-3 grid gap-3", hayConsumo && "sm:grid-cols-2")}>
        {hayConsumo ? (
          <Seccion titulo="Su consumo en m³">
            <dl className="grid grid-cols-[1fr_auto] gap-y-0.5">
              {h.lecturas.map(([l, v]) => (
                <div key={l} className="contents">
                  <dt className="text-[#6b7385]">{l}</dt>
                  <dd className="font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            {h.historial.length > 1 ? (
              <>
                <p className="mt-2.5 text-center text-[9px] font-bold" style={{ color: AZUL }}>
                  CONSUMO DE LOS ÚLTIMOS MESES
                </p>
                <div className="mt-1 flex h-[84px] items-end justify-center gap-1.5 border-b px-1">
                  {h.historial.map((x, i) => {
                    const actual = i === h.historial.length - 1;
                    return (
                      <div key={i} className="flex w-[16%] flex-col items-center justify-end">
                        <span className={cn("text-[8.5px]", actual && "font-bold")}>{x.m3}</span>
                        <span className="w-full max-w-6" style={{ height: `${(x.m3 / mayor) * 62}px`, background: actual ? AZUL : "#8fb0e3" }} />
                      </div>
                    );
                  })}
                </div>
                <div className="flex justify-center gap-1.5 px-1 pt-0.5">
                  {h.historial.map((x, i) => (
                    <span key={i} className="w-[16%] text-center text-[8.5px] text-[#6b7385]">
                      {x.mes}
                    </span>
                  ))}
                </div>
              </>
            ) : null}
          </Seccion>
        ) : null}

        <Seccion titulo="Detalle del cobro">
          <ul className="divide-y">
            {h.detalle.map((l, i) => (
              <li key={i} className="flex items-baseline gap-2 py-1.5">
                <span className="min-w-0 flex-1">{l.nombre}</span>
                {l.columnas ? <span className="text-[9.5px] text-[#6b7385]">{l.columnas}</span> : null}
                <span className="w-16 text-right">{l.monto}</span>
              </li>
            ))}
          </ul>
        </Seccion>
      </div>

      {h.comoPagar ? (
        <Seccion titulo="Cómo pagar" className="mt-3">
          <p className="pb-1 whitespace-pre-line">{h.comoPagar}</p>
        </Seccion>
      ) : null}
      {h.nota ? (
        <Seccion titulo="Nota para los socios" className="mt-3">
          <p className="pb-1 whitespace-pre-line">{h.nota}</p>
        </Seccion>
      ) : null}
      {h.aviso ? <p className="mt-3 text-center text-[14px] font-extrabold text-[#c01717]">{h.aviso}</p> : null}

      <div className="mt-5 grid items-end gap-4 sm:grid-cols-[1fr_200px]">
        <div className="min-w-0 text-center">
          {h.timbre ? (
            <>
              <img src={h.timbre.src} alt="Timbre Electrónico SII" className="mx-auto max-h-[96px] w-full object-contain" />
              {h.timbre.leyendas.map((t, i) => (
                <p key={i} className={cn("text-[8.5px]", i === 0 ? "mt-1" : "text-[#5b6577]")}>
                  {t}
                </p>
              ))}
            </>
          ) : h.portal ? (
            <div className="flex items-center gap-3 text-left">
              <img src={h.portal.src} alt="Código QR a la cuenta en línea" className="size-20 flex-none" />
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold" style={{ color: AZUL }}>
                  Tu cuenta en línea
                </p>
                <p className="text-[9.5px] text-[#5b6577]">Escanea para ver tus boletas.</p>
                <p className="truncate text-[9px] text-[#5b6577]">{h.portal.direccion}</p>
              </div>
            </div>
          ) : null}
        </div>
        <div className="rounded-sm bg-[#e9f0fb] p-2.5">
          <dl className="grid grid-cols-[1fr_auto] gap-y-0.5 text-[10px] text-[#5b6577]">
            {h.totales.map(([l, v], i) => (
              <div key={i} className="contents">
                <dt>{l}</dt>
                <dd className="text-right">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-1.5 flex items-end justify-between gap-2 border-t pt-1.5" style={{ borderColor: AZUL, color: AZUL }}>
            <span className="text-[11px] font-extrabold">{h.totalAPagar[0]}</span>
            <span className="text-[18px] leading-none font-extrabold">{h.totalAPagar[1]}</span>
          </div>
          {h.vencimiento ? (
            <p className="mt-1 flex justify-between gap-2 text-[10px] font-bold">
              <span>Fecha de vencimiento</span>
              <span>{h.vencimiento}</span>
            </p>
          ) : null}
          {h.estado ? <p className={cn("mt-1 text-right text-[9.5px] font-bold uppercase", /^vencida/i.test(h.estado) ? "text-[#c01717]" : "text-[#5b6577]")}>{h.estado}</p> : null}
        </div>
      </div>

      {h.pie.length > 0 ? (
        <p className="mt-4 bg-[#e9f0fb] py-1 text-center text-[9.5px] font-bold" style={{ color: AZUL }}>
          {h.pie.join(" | ")}
        </p>
      ) : null}
      <div className="mt-2 text-center text-[8.5px] text-[#6b7385]">
        {h.notas.map((t, i) => (
          <p key={i}>{t}</p>
        ))}
      </div>
    </article>
  );
}
