"use client";

import type React from "react";
import { useEffect, useState } from "react";

import { LoaderCircle } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/landing/ui/avatar";
import { Badge } from "@/components/landing/ui/badge";
import { Card } from "@/components/landing/ui/card";
import { Separator } from "@/components/landing/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/landing/ui/tabs";
import { cn } from "@/lib/utils";
import { PhoneFrame } from "./phone-frame";
import { ScreenStack, type Screen } from "./screen-stack";
import { Tilt } from "./tilt";
import { useReducedMotion } from "./use-reduced-motion";

const STEPS = [
  {
    title: "Sin señal en el sector",
    text: "Lecturas, cortes y revisiones quedan guardados en el celular.",
  },
  {
    title: "Vuelve la conexión",
    text: "Todo se envía solo y en el historial queda marcado como enviado.",
  },
  {
    title: "El comité revisa",
    text: "Aprueba las lecturas y ve el motivo de cada labor que no se pudo hacer. Los revisores verifican que todo cuadre.",
  },
];
const COUNTS = ["0", "3", "1"];

const SYNC_SCREENS: Screen[] = [
  {
    src: "/landing/img/mt-sinsenal.webp",
    alt: "Historial sin señal: 2 labores guardadas en el teléfono que se enviarán solas",
  },
  {
    src: "/landing/img/mt-enviado.webp",
    alt: "Historial con conexión: todas las labores del día enviadas",
    enter: "fade",
  },
  {
    src: "/landing/img/mt-ruta.webp",
    alt: "Ruta del día en el mapa: labores hechas, un corte que no se pudo y la labor actual",
    enter: "slide",
  },
];

const ROLES = [
  { initials: "OP", label: "Operador", color: "#3607f3" },
  { initials: "RV", label: "Revisor", color: "#0b7a46" },
  { initials: "TS", label: "Tesorero", color: "#b8860b" },
  { initials: "SC", label: "Secretario", color: "#c41e3a" },
];

const TONE = {
  pending: "bg-[#fff3d6] text-[#8a5a00]",
  ok: "bg-[#dcf7e9] text-[#0b7a46]",
  alert: "bg-[#ffe8ec] text-[#c2132f]",
};

/** Lo que va llegando al panel del comité en cada paso. */
function queue(step: number) {
  const done = step === 2;
  return [
    {
      title: "Carmen Q. · 11 m³",
      detail: "Lectura · Sector oriente",
      status: done ? "Aprobada" : "Por aprobar",
      tone: done ? "ok" : "pending",
      motive: false,
    },
    {
      title: "Alicia N. · Corte",
      detail: "No se hizo: pagó en el momento",
      status: "Por revisar",
      tone: done ? "alert" : "pending",
      motive: true,
    },
    {
      title: "Ana R. · Revisión",
      detail: "Fuga en el arranque · con foto",
      status: "Cerrada",
      tone: done ? "ok" : "pending",
      motive: false,
    },
  ] as const;
}

export function SyncSection() {
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [tap, setTap] = useState<{ x: number; y: number; key: number } | null>(
    null,
  );

  // El operador abre su ruta desde la barra de abajo
  useEffect(() => {
    if (step === 2) setTap({ x: 62, y: 96, key: Date.now() });
  }, [step]);

  useEffect(() => {
    if (reduced) {
      setStep(2);
      return;
    }
    const t = setTimeout(
      () => setStep((s) => (s + 1) % 3),
      step === 1 ? 2600 : 3200,
    );
    return () => clearTimeout(t);
  }, [step, reduced]);

  return (
    <section
      id="sinsenal"
      className="bg-lav overflow-hidden py-[clamp(72px,10vw,130px)]"
    >
      <div className="wrap grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] items-center gap-14 max-[900px]:grid-cols-1">
        {" "}
        <div>
          {" "}
          <h2 data-rv>Rutas con labores, aunque no haya señal</h2>{" "}
          <p
            className="text-muted-foreground mt-4 max-w-[28em] text-[19px]"
            data-rv
            style={{ "--rd": "1" } as React.CSSProperties}
          >
            La ruta es la lista de labores del día: lectura, corte, reposición,
            revisión o cambio de medidor. La foto del medidor solo se activa a
            menos de 100 m del arranque. Si una labor no se pudo hacer, el
            operador elige el motivo y le llega al comité. Todo se guarda sin
            señal y se envía solo cuando vuelve la conexión.
          </p>{" "}
          <Tabs
            value={String(step)}
            onValueChange={(v) => setStep(Number(v))}
            orientation="vertical"
            className="mt-[34px] gap-0"
          >
            <TabsList
              aria-label="Cómo funciona sin señal"
              className="grid h-auto w-full gap-2.5 bg-transparent p-0"
            >
              {STEPS.map((st, n) => (
                <TabsTrigger
                  key={st.title}
                  value={String(n)}
                  className="group h-auto items-start justify-start gap-3.5 rounded-2xl border-0 px-4 py-3.5 text-left whitespace-normal transition-[background,box-shadow] duration-400 focus-visible:outline-none data-[state=active]:bg-white data-[state=active]:shadow-[0_18px_36px_-24px_rgb(29_15_134/0.55)]"
                >
                  <span className="text-brand group-data-[state=active]:bg-brand grid size-[34px] flex-none place-items-center rounded-full bg-white text-sm font-extrabold shadow-[inset_0_0_0_1.5px_#d6d1f7] transition-all duration-400 group-data-[state=active]:text-white group-data-[state=active]:shadow-[0_0_0_6px_#e4dfff]">
                    {n + 1}
                  </span>
                  <span>
                    <b className="text-foreground block text-[17px]">
                      {st.title}
                    </b>
                    <span className="text-muted-foreground text-[15px] font-normal">
                      {st.text}
                    </span>
                  </span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div
            data-rv
            style={{ "--rd": "2" } as React.CSSProperties}
            className="mt-[26px] flex flex-wrap gap-1.5"
          >
            {ROLES.map((r) => (
              <Badge
                key={r.label}
                variant="outline"
                className="gap-2 rounded-full border-0 bg-white py-[5px] pr-3 pl-[5px] text-[13.5px] font-semibold shadow-[0_0_0_1px_rgb(29_15_134/0.08)]"
              >
                <Avatar className="size-6">
                  <AvatarFallback
                    className="text-[10.5px] font-extrabold text-white"
                    style={{ background: r.color }}
                  >
                    {r.initials}
                  </AvatarFallback>
                </Avatar>
                {r.label}
              </Badge>
            ))}
          </div>
        </div>
        <div
          className="syst"
          data-s={step}
          aria-label="Animación: lecturas guardadas sin conexión que se envían solas y llegan al panel para aprobación"
        >
          {" "}
          <div className="sph">
            <Tilt>
              <PhoneFrame screenClassName="mt">
                <ScreenStack screens={SYNC_SCREENS} index={step} tap={tap} />
              </PhoneFrame>
            </Tilt>
          </div>{" "}
          <div className="pk" aria-hidden="true">
            <i></i>
          </div>{" "}
          <Card className="absolute top-20 right-[-20px] z-[2] w-[300px] gap-0 rounded-[20px] p-[18px] shadow-[0_30px_60px_-30px_rgb(29_15_134/0.6)] max-[560px]:inset-x-0 max-[560px]:top-[640px] max-[560px]:w-auto">
            <div className="flex items-center justify-between text-base font-bold">
              Llega al comité
              <Badge className="text-brand rounded-full bg-[#efedff] px-2.5 py-[3px] text-[12.5px] font-bold">
                {COUNTS[step]}
              </Badge>
            </div>
            {step === 0 ? (
              <p className="text-muted-foreground mt-3 flex items-center gap-2.5 text-sm">
                <LoaderCircle className="text-brand size-4 animate-spin" />
                Esperando lo del terreno…
              </p>
            ) : (
              <div className="mt-3 grid gap-2">
                {queue(step).map((q, i) => (
                  <div
                    key={q.title}
                    style={{ animationDelay: `${i * 250}ms` }}
                    className={cn(
                      "animate-in fade-in slide-in-from-right-4 fill-mode-both flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm duration-450",
                      q.motive
                        ? "bg-[#fff4f5] shadow-[inset_3px_0_0_#c2132f]"
                        : "bg-[#f7f6fd]",
                    )}
                  >
                    <div>
                      <b className="block">{q.title}</b>
                      <span className="text-muted-foreground text-[12.5px]">
                        {q.detail}
                      </span>
                    </div>
                    <Badge
                      className={cn(
                        "rounded-full px-2.5 py-1 text-xs font-bold transition-colors duration-400",
                        TONE[q.tone],
                      )}
                    >
                      {q.status}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
            <div
              className={cn(
                "grid transition-[grid-template-rows,opacity] duration-400 ease-out",
                step === 2
                  ? "grid-rows-[1fr] opacity-100"
                  : "grid-rows-[0fr] opacity-0",
              )}
            >
              <div className="overflow-hidden">
                <Separator className="mt-3.5 bg-[#efedf8]" />
                <div className="text-muted-foreground flex items-center gap-2.5 pt-3 text-[13.5px]">
                  <Avatar className="size-[30px]">
                    <AvatarFallback className="bg-[#0b7a46] text-xs font-extrabold text-white">
                      C
                    </AvatarFallback>
                  </Avatar>
                  Lecturas aprobadas · el tesorero revisa el pago de Alicia
                </div>
              </div>
            </div>
          </Card>
        </div>{" "}
      </div>
    </section>
  );
}
