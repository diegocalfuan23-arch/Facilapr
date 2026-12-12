"use client";

import type React from "react";
import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/landing/ui/badge";
import { Button } from "@/components/landing/ui/button";
import { Card } from "@/components/landing/ui/card";
import { Progress } from "@/components/landing/ui/progress";
import { cn } from "@/lib/utils";
import { useReducedMotion } from "./use-reduced-motion";

const PADRON = 312;

const STEPS = [
  {
    title: "Pide tu demo",
    text: "Te mostramos Facilapr funcionando, con ejemplos de un comité como el tuyo.",
    chips: ["Sin costo"],
  },
  {
    title: "Registramos tu comité",
    text: "Aprobamos el registro y te llegan las credenciales al correo. Tu comité queda con su propia dirección.",
    chips: ["Sin costo de instalación"],
  },
  {
    title: "Cargamos tu padrón",
    text: "Nos envías tu planilla de socios y la dejamos cargada. En el plan Pequeño la subes tú con nuestra plantilla.",
    chips: ["Sin costo en Estándar", "Grande: migración cotizada aparte"],
  },
  {
    title: "Emites tu primera boleta",
    text: "Lecturas, boletas y pagos desde el primer mes, y cada socio con su cuenta en línea.",
    chips: ["Sin permanencia"],
  },
];

export function StartSection() {
  const reduced = useReducedMotion();
  const listRef = useRef<HTMLOListElement>(null);
  const [revealed, setRevealed] = useState(0);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let raf = 0;
    const countUp = () => {
      if (reduced) return setCount(PADRON);
      const t0 = performance.now();
      const f = (t: number) => {
        const k = Math.min(1, (t - t0 - 500) / 1600);
        setCount(Math.max(0, Math.round(PADRON * (1 - Math.pow(1 - Math.max(0, k), 2)))));
        if (k < 1) raf = requestAnimationFrame(f);
      };
      raf = requestAnimationFrame(f);
    };
    const io = new IntersectionObserver(
      ([e], o) => {
        if (!e.isIntersecting) return;
        o.disconnect();
        for (let i = 0; i < 4; i++) {
          timers.push(
            setTimeout(
              () => {
                setRevealed(i + 1);
                if (i === 2) countUp();
              },
              reduced ? 0 : i * 450,
            ),
          );
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
    };
  }, [reduced]);

  return (
    <section id="empezar" className="bg-white py-[clamp(72px,10vw,120px)]">
      <div className="wrap">
        {" "}
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2 data-rv>Empieza a usar Facilapr en tu comité</h2>
            <p
              className="text-muted-foreground mt-4 max-w-[30em] text-[19px]"
              data-rv
              style={{ "--rd": "1" } as React.CSSProperties}
            >
              Sin instalar nada y sin costo de instalación. Así pasa tu comité de las planillas a Facilapr.
            </p>
          </div>
          <Button asChild variant="brand" size="pill">
            <a href="#demo" data-rv style={{ "--rd": "2" } as React.CSSProperties}>
              Pedir una demo
            </a>
          </Button>
        </div>{" "}
        <ol
          ref={listRef}
          className="relative mt-14 grid grid-cols-4 gap-7 before:absolute before:inset-x-[22px] before:top-[22px] before:h-0.5 before:bg-[linear-gradient(90deg,var(--brand),#a99bff_70%,#e4e0fb)] before:content-[''] max-[900px]:grid-cols-1 max-[900px]:gap-0 max-[900px]:before:right-auto max-[900px]:before:bottom-[22px] max-[900px]:before:h-auto max-[900px]:before:w-0.5 max-[900px]:before:bg-[linear-gradient(180deg,var(--brand),#e4e0fb)]"
        >
          {STEPS.map((st, i) => (
            <li key={st.title} className="relative max-[900px]:pb-8 max-[900px]:pl-[72px]">
              <span
                className={cn(
                  "relative z-[1] grid size-[46px] place-items-center rounded-full text-[17px] font-extrabold shadow-[inset_0_0_0_2px_var(--brand),0_0_0_8px_#fff] max-[900px]:absolute max-[900px]:top-0 max-[900px]:left-0",
                  i === 0 ? "bg-brand text-white" : "text-brand bg-white",
                )}
              >
                {i + 1}
              </span>
              <div className="mt-[22px] flex h-[132px]">
                <Card
                  className={cn(
                    "h-full w-full justify-center gap-0 rounded-2xl p-3.5 text-[13.5px] shadow-[0_18px_36px_-24px_rgb(29_15_134/0.5),0_0_0_1px_rgb(29_15_134/0.07)] transition-[opacity,transform] duration-500 ease-[cubic-bezier(.2,.8,.2,1)]",
                    revealed > i ? "translate-y-0 scale-100 opacity-100" : "translate-y-3 scale-[.97] opacity-0",
                  )}
                >
                  {i === 0 && (
                    <div className="flex items-center gap-3">
                      <span className="bg-brand flex w-[46px] flex-none flex-col-reverse overflow-hidden rounded-[10px] pt-[3px] text-center text-[10px] font-bold text-white">
                        <b className="text-foreground rounded-b-[10px] bg-white text-[19px] leading-7 shadow-[inset_0_0_0_1.5px_#e3e2ef]">
                          10
                        </b>
                        DIC
                      </span>
                      <div>
                        <b className="block text-[14.5px] tracking-[-0.01em]">Demo por videollamada</b>
                        <small className="text-muted-foreground block text-[12.5px]">Martes · 10:00 · 30 min</small>
                      </div>
                    </div>
                  )}
                  {i === 1 && (
                    <div className="flex flex-col items-start">
                      <small className="text-muted-foreground block text-[12.5px]">Para: presidente@elarrayan.cl</small>
                      <b className="block text-[14.5px] tracking-[-0.01em]">Tu comité ya está en Facilapr</b>
                      <Badge
                        variant="secondary"
                        className="text-brand mt-1.5 rounded-lg px-2 py-[3px] text-[13px] font-bold"
                      >
                        elarrayan.facilapr.cl
                      </Badge>
                    </div>
                  )}
                  {i === 2 && (
                    <div className="flex items-center gap-3">
                      <span className="grid h-[46px] w-10 flex-none place-items-center rounded-lg bg-[#1d7a45] text-[11px] font-extrabold text-white">
                        XLS
                      </span>
                      <div className="min-w-0 flex-1">
                        <b className="block text-[14.5px] tracking-[-0.01em]">padron_socios.xlsx</b>
                        <small className="text-muted-foreground block text-[12.5px]">
                          <span className="tabular-nums">{count}</span> de 312 socios
                        </small>
                        <Progress
                          value={revealed > 2 ? 100 : 0}
                          className="mt-2 h-1.5 bg-[#ece9fb]"
                          indicatorClassName="rounded-full duration-[1.6s] ease-[cubic-bezier(.3,.7,.3,1)] delay-500 motion-reduce:transition-none"
                        />
                      </div>
                    </div>
                  )}
                  {i === 3 && (
                    <div className="flex flex-col items-start">
                      <small className="text-muted-foreground block text-[12.5px]">Boleta N.º 1 · Diciembre</small>
                      <div className="mt-1 flex w-full flex-wrap items-center justify-between gap-2">
                        <b className="text-2xl tracking-[-0.03em]">$8.400</b>
                        <Badge className="rounded-full bg-[#dff5e8] px-2.5 py-1 text-[12.5px] font-semibold text-[#0b7a46]">
                          Enviada a 312 socios
                        </Badge>
                      </div>
                    </div>
                  )}
                </Card>
              </div>
              <h3 className="mt-[22px] text-xl leading-[1.2] tracking-[-0.02em] max-[900px]:mt-2">{st.title}</h3>
              <p className="text-muted-foreground mt-2 text-[15.5px] leading-[1.6]">{st.text}</p>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {st.chips.map((c) => (
                  <Badge
                    key={c}
                    className={cn(
                      "rounded-full px-[11px] py-1 text-[13px] font-semibold",
                      c.startsWith("Grande") ? "bg-cert-bg text-cert" : "bg-[#dff5e8] text-[#0b7a46]",
                    )}
                  >
                    {c}
                  </Badge>
                ))}
              </div>
            </li>
          ))}
        </ol>{" "}
      </div>
    </section>
  );
}
