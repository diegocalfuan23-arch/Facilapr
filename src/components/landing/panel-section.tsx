"use client";

import type React from "react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/landing/ui/badge";
import { Progress } from "@/components/landing/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/landing/ui/tabs";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "./use-reduced-motion";

const TABS = [
  { label: "Resumen", caption: "Lo cobrado, lo que falta, la caja y las lecturas del mes, apenas entras." },
  { label: "Pagos", caption: "Todo lo que han pagado tus socios, por día y por medio de pago, con su comprobante." },
  {
    label: "Caja",
    caption: "Lo que entra, lo que sale y cuánta plata hay en efectivo y en el banco, con arqueo y cierre del día.",
  },
];
const TAB_MS = 6000;

const TICKER = [
  [
    { label: "Socios", featured: false },
    { label: "Arranques", featured: true },
    { label: "Lecturas en terreno", featured: false },
    { label: "Boletas", featured: false },
    { label: "Boleta electrónica SII", featured: true },
    { label: "Mensajes por WhatsApp", featured: false },
    { label: "Rutas", featured: false },
    { label: "Pagos por transferencia", featured: false },
    { label: "Portal del socio", featured: true },
    { label: "Inventario", featured: false },
    { label: "Caja", featured: false },
    { label: "Giros", featured: false },
    { label: "Compras", featured: true },
    { label: "Rendiciones", featured: false },
    { label: "Socios", featured: false },
    { label: "Arranques", featured: true },
    { label: "Lecturas en terreno", featured: false },
    { label: "Boletas", featured: false },
    { label: "Boleta electrónica SII", featured: true },
    { label: "Mensajes por WhatsApp", featured: false },
    { label: "Rutas", featured: false },
    { label: "Pagos por transferencia", featured: false },
    { label: "Portal del socio", featured: true },
    { label: "Inventario", featured: false },
    { label: "Caja", featured: false },
    { label: "Giros", featured: false },
    { label: "Compras", featured: true },
    { label: "Rendiciones", featured: false },
  ],
  [
    { label: "Tarifas residenciales y comerciales", featured: false },
    { label: "Subsidios", featured: false },
    { label: "Incidentes", featured: true },
    { label: "Labores", featured: false },
    { label: "Cortes y reposiciones", featured: false },
    { label: "Chat con los socios", featured: true },
    { label: "Activos fijos", featured: false },
    { label: "Comunicados por WhatsApp", featured: false },
    { label: "Agente de IA", featured: false },
    { label: "Órdenes de trabajo", featured: false },
    { label: "Remuneraciones", featured: false },
    { label: "Asistencia", featured: true },
    { label: "Tarifas residenciales y comerciales", featured: false },
    { label: "Subsidios", featured: false },
    { label: "Incidentes", featured: true },
    { label: "Labores", featured: false },
    { label: "Cortes y reposiciones", featured: false },
    { label: "Chat con los socios", featured: true },
    { label: "Activos fijos", featured: false },
    { label: "Comunicados por WhatsApp", featured: false },
    { label: "Agente de IA", featured: false },
    { label: "Órdenes de trabajo", featured: false },
    { label: "Remuneraciones", featured: false },
    { label: "Asistencia", featured: true },
  ],
];

export function PanelSection() {
  const reduced = useReducedMotion();
  const [tab, setTab] = useState(0);
  const [auto, setAuto] = useState(true);
  const [tiltIn, setTiltIn] = useState(false);
  const tiltRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const barRefs = useRef<(HTMLDivElement | null)[]>([]);
  const visibleRef = useRef(false);
  const startRef = useRef(0);
  const tabRef = useRef(0);

  const go = (n: number) => {
    tabRef.current = n;
    startRef.current = performance.now();
    barRefs.current.forEach((b) => b && (b.style.transform = "translateX(-100%)"));
    setTab(n);
    const btn = tabRefs.current[n];
    const bar = btn?.parentElement;
    if (btn && bar && bar.scrollWidth > bar.clientWidth) {
      bar.scrollTo({ left: btn.offsetLeft - (bar.clientWidth - btn.offsetWidth) / 2, behavior: "smooth" });
    }
  };

  const pick = (n: number) => {
    setAuto(false);
    go(n);
    const b = barRefs.current[n];
    if (b) b.style.transform = "translateX(0)";
  };

  useEffect(() => {
    const el = tiltRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        visibleRef.current = e.isIntersecting;
        if (e.isIntersecting) startRef.current = performance.now();
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    const once = new IntersectionObserver(
      ([e], o) => {
        if (e.isIntersecting) {
          setTiltIn(true);
          o.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    once.observe(el);
    return () => {
      io.disconnect();
      once.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!auto || reduced) return;
    let raf = 0;
    const tick = (t: number) => {
      if (visibleRef.current) {
        const f = (t - startRef.current) / TAB_MS;
        const b = barRefs.current[tabRef.current];
        if (b) b.style.transform = `translateX(-${100 - Math.min(100, f * 100)}%)`;
        if (f >= 1) go((tabRef.current + 1) % TABS.length);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [auto, reduced]);

  return (
    <section
      id="producto"
      className="relative overflow-hidden pt-[clamp(72px,10vw,130px)] pb-[clamp(64px,8vw,100px)] text-white [background:radial-gradient(70%_60%_at_50%_100%,#4b2cff_0%,transparent_70%),linear-gradient(180deg,#140a5c,var(--deep))]"
    >
      <div className="wrap">
        {" "}
        <h2 data-rv className="mx-auto max-w-[15em] text-center">
          Todo tu comité de agua potable rural en un panel
        </h2>{" "}
        <p
          className="mx-auto mt-4 max-w-[30em] text-center text-[19px] text-[#cfc8ff]"
          data-rv
          style={{ "--rd": "1" } as React.CSSProperties}
        >
          Resumen, pagos y caja del comité, en un solo lugar.
        </p>{" "}
        <div data-rv style={{ "--rd": "1" } as React.CSSProperties} className="mt-[34px] flex justify-center">
          <Tabs value={String(tab)} onValueChange={(v) => pick(Number(v))} className="max-w-full">
            <TabsList
              aria-label="Partes del panel"
              className="h-auto max-w-full justify-start gap-1.5 overflow-x-auto rounded-2xl bg-white/8 p-[5px] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)] [scrollbar-width:none]"
            >
              {TABS.map((t, n) => (
                <TabsTrigger
                  key={t.label}
                  value={String(n)}
                  ref={(el) => {
                    tabRefs.current[n] = el;
                  }}
                  className="text-[#cfc8ff] data-[state=active]:text-deep relative h-auto flex-none flex-col gap-0 overflow-hidden rounded-xl border-0 px-5 pt-[11px] pb-[11px] text-sm font-medium hover:text-white focus-visible:ring-white/50 focus-visible:outline-none data-[state=active]:bg-white data-[state=active]:shadow-none"
                >
                  {t.label}
                  <Progress
                    value={0}
                    className={`bg-deep/12 absolute inset-x-3.5 bottom-[5px] h-0.5 w-auto ${n === tab ? "opacity-100" : "opacity-0"}`}
                    indicatorClassName="transition-none"
                    indicatorRef={(el) => {
                      barRefs.current[n] = el;
                    }}
                  />
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        <p aria-live="polite" className="mx-auto mt-4 min-h-[1.5em] text-center text-base text-[#e9e5ff]">
          {TABS[tab].caption}
        </p>{" "}
        <div className="relative mt-14 perspective-[1600px]" data-rv style={{ "--rd": "1" } as React.CSSProperties}>
          {" "}
          <div className={`tilt${tiltIn ? " in" : ""}`} ref={tiltRef}>
            {" "}
            <div className={`pz${tab === 0 ? " on" : ""} pzr`} data-p="0">
              <picture>
                <source media="(max-width:760px)" srcSet="/landing/img/panel-resumen-m.webp" width="1284" height="368" />
                <img
                  src="/landing/img/panel-resumen.webp"
                  width="1804"
                  height="554"
                  alt="Resumen del panel de Facilapr para un comité APR: recaudado del mes, porcentaje cobrado, boletas pagadas y vencidas, caja disponible, socios, morosos, consumo y lecturas"
                />
              </picture>
            </div>{" "}
            <div className={`pz${tab === 1 ? " on" : ""}`} data-p="1">
              <picture>
                <source media="(max-width:760px)" srcSet="/landing/img/panel-pagos-m.webp" width="1190" height="484" />
                <img
                  src="/landing/img/panel-pagos.webp"
                  alt="Pantalla Pagos de Facilapr: recaudado del mes por día, pagos por medio de pago (efectivo, transferencia, Caja Vecina), socios al día y morosos"
                  width="1812"
                  height="641"
                  loading="lazy"
                />
              </picture>
            </div>{" "}
            <div className={`pz${tab === 2 ? " on" : ""}`} data-p="2">
              <picture>
                <source media="(max-width:760px)" srcSet="/landing/img/panel-caja-m.webp" width="1046" height="469" />
                <img
                  src="/landing/img/panel-caja.webp"
                  alt="Pantalla Caja de Facilapr: disponible del día, ingresos y egresos, y cuánta plata hay en efectivo y en el banco"
                  width="1827"
                  height="652"
                  loading="lazy"
                />
              </picture>
            </div>{" "}
          </div>{" "}
        </div>{" "}
      </div>{" "}
      <div
        aria-label="Módulos de Facilapr"
        className="mt-[72px] overflow-hidden [mask:linear-gradient(90deg,transparent,#000_10%,#000_90%,transparent)]"
      >
        {TICKER.map((row, i) => (
          <div
            key={i}
            className={cn(
              "flex w-max animate-[mq_40s_linear_infinite] gap-3.5",
              i === 1 && "mt-3.5 [animation-direction:reverse]",
            )}
          >
            {row.map((m, j) => (
              <Badge
                key={j}
                variant="outline"
                className={cn(
                  "rounded-full px-[22px] py-2.5 text-[clamp(20px,2.4vw,30px)] font-bold tracking-[-0.02em]",
                  m.featured ? "text-deep border-white bg-white" : "border-white/22 text-[#e9e5ff]",
                )}
              >
                {m.label}
              </Badge>
            ))}
          </div>
        ))}
      </div>{" "}
    </section>
  );
}
