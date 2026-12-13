"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { Check, Pause, Play } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/landing/ui/avatar";
import { Badge } from "@/components/landing/ui/badge";
import { Button } from "@/components/landing/ui/button";
import { Card } from "@/components/landing/ui/card";
import { Progress } from "@/components/landing/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/landing/ui/tabs";
import { WHATSAPP_URL } from "@/components/landing/datos/content";
import { cn } from "@/lib/utils";
import { WhatsAppIcon } from "./icons";
import { Meter } from "./odometer";
import { SiteNav } from "./site-nav";
import { HeroToast } from "./hero-toast";
import { ChatInput, Ticks } from "./chat-parts";
import { PhoneFrame } from "./phone-frame";
import { ScreenStack, type Screen } from "./screen-stack";
import { Tilt } from "./tilt";
import { useReducedMotion } from "./use-reduced-motion";

const SCENES = ["En terreno", "Cobranza", "Agente de IA"];
const TRUST = [
  "Desde 0,7 UF al mes + IVA, sin costo de instalación",
  "Sin permanencia pagando por mes",
  "Las lecturas se cargan aunque no haya señal",
];
const SCENE_MS = 7000;

const LABOR_SCREENS: Screen[] = [
  {
    src: "/landing/img/mt-labor-1.webp",
    alt: "Pantalla Labor actual del modo terreno: lectura de Carmen Quilaqueo con el operador en el lugar y la ubicación del arranque guardada",
    priority: true,
  },
  {
    src: "/landing/img/mt-labor-2.webp",
    alt: "El operador ingresa la lectura del medidor y el consumo se valida solo",
    enter: "fade",
  },
];

const MOCK =
  "text-foreground absolute gap-0 rounded-[18px] border-0 py-0 text-sm shadow-[0_30px_60px_-28px_rgb(10_4_60/0.65)]";

const INBOX = [
  { ini: "JT", name: "Jorge T.", msg: "¿Cuánto debo?", tag: "IA respondió" },
  {
    ini: "RM",
    name: "Rosa M.",
    msg: "El medidor está goteando",
    tag: "Orden N.º 214",
  },
  {
    ini: "LP",
    name: "Luis P.",
    msg: "Comprobante.pdf",
    tag: "Pago registrado",
  },
];

/** Una escena de la portada: aparece con un fundido cuando está activa. */
function Scene({ on, children }: { on: boolean; children: React.ReactNode }) {
  return (
    <div
      data-on={on || undefined}
      className={cn(
        "absolute inset-0 transition-[opacity,visibility] duration-600",
        on ? "visible opacity-100" : "invisible opacity-0",
      )}
    >
      {children}
    </div>
  );
}

export function Hero() {
  const reduced = useReducedMotion();
  const [scene, setScene] = useState(0);
  const [paused, setPaused] = useState(false);
  const [toast1, setToast1] = useState(false);
  const [toast2, setToast2] = useState(false);
  const [labor2, setLabor2] = useState(false);
  const [laborTap, setLaborTap] = useState<{
    x: number;
    y: number;
    key: number;
  } | null>(null);
  const [cobro, setCobro] = useState({
    toast: false,
    registered: false,
    label: false,
    paid: false,
  });
  const [ai, setAi] = useState({ toast: false });

  const heroRef = useRef<HTMLElement>(null);
  const colRef = useRef<HTMLDivElement>(null);
  const barRefs = useRef<(HTMLDivElement | null)[]>([]);
  const startRef = useRef(0);
  const elapsedRef = useRef(0);
  const sceneRef = useRef(0);

  const goTo = useCallback((n: number) => {
    sceneRef.current = n;
    barRefs.current.forEach((b, j) => {
      if (b) b.style.transform = j < n ? "translateX(0)" : "translateX(-100%)";
    });
    setScene(n);
    startRef.current = performance.now();
    elapsedRef.current = 0;
  }, []);

  // Aviso de WhatsApp al entrar a la escena "En terreno"
  useEffect(() => {
    if (scene !== 0) return;
    setToast2(false);
    const t = setTimeout(() => setToast2(true), 700);
    return () => clearTimeout(t);
  }, [scene]);

  // Escena "Cobranza": llega el comprobante, se registra el pago y la boleta queda pagada
  useEffect(() => {
    if (scene !== 1) {
      setCobro({ toast: false, registered: false, label: false, paid: false });
      return;
    }
    const t = [
      setTimeout(() => setCobro((c) => ({ ...c, toast: true })), 1000),
      setTimeout(() => setCobro((c) => ({ ...c, registered: true })), 1800),
      setTimeout(() => setCobro((c) => ({ ...c, label: true })), 1800),
      setTimeout(() => setCobro((c) => ({ ...c, paid: true })), 2200),
    ];
    return () => t.forEach(clearTimeout);
  }, [scene]);

  // Escena "Agente de IA": aviso de respuesta automática
  useEffect(() => {
    if (scene !== 2) {
      setAi({ toast: false });
      return;
    }
    const t = setTimeout(() => setAi({ toast: true }), 1000);
    return () => clearTimeout(t);
  }, [scene]);

  // Pantalla del modo terreno: pasa de la lectura a la siguiente labor
  useEffect(() => {
    if (reduced) {
      setLabor2(true);
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const run = () => {
      setLabor2(false);
      setToast1(false);
      timers.push(
        setTimeout(() => setLaborTap({ x: 82, y: 61, key: Date.now() }), 2100),
      );
      timers.push(setTimeout(() => setLabor2(true), 2600));
      timers.push(setTimeout(() => setToast1(true), 4000));
    };
    timers.push(setTimeout(run, 600));
    const id = setInterval(() => {
      if (sceneRef.current === 0) run();
    }, 9000);
    return () => {
      timers.forEach(clearTimeout);
      clearInterval(id);
    };
  }, [reduced]);

  // Avance automático con barra de progreso
  useEffect(() => {
    if (reduced || paused) return;
    startRef.current = performance.now() - elapsedRef.current;
    let raf = 0;
    const loop = (t: number) => {
      const el = t - startRef.current;
      elapsedRef.current = el;
      const bar = barRefs.current[sceneRef.current];
      if (bar)
        bar.style.transform = `translateX(-${100 - Math.min(100, (el / SCENE_MS) * 100)}%)`;
      if (el > SCENE_MS) goTo((sceneRef.current + 1) % SCENES.length);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [reduced, paused, goTo]);

  const togglePause = () => setPaused((p) => !p);

  const onParallax = (e: React.MouseEvent<HTMLElement>) => {
    if (reduced || !window.matchMedia("(pointer: fine)").matches) return;
    const hero = heroRef.current;
    const col = colRef.current;
    if (!hero || !col) return;
    const r = hero.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    col.querySelectorAll<HTMLElement>("[data-on] > *").forEach((el, i) => {
      const k = ((i % 3) + 1) * 7;
      el.style.translate = `${-x * k}px ${-y * k}px`;
    });
  };

  return (
    <header
      id="top"
      ref={heroRef}
      onMouseMove={onParallax}
      className="bg-brand relative overflow-hidden text-white before:pointer-events-none before:absolute before:inset-0 before:bg-[url(/landing/img/hero-lineas.svg)] before:bg-[length:900px] before:bg-[position:right_-120px_top_-60px] before:bg-no-repeat before:content-[''] after:pointer-events-none after:absolute after:inset-[auto_-10%_-40%_30%] after:h-[90%] after:bg-[radial-gradient(closest-side,rgb(94_240_180/0.18),transparent)] after:content-['']"
    >
      <div className="wrap">
        {" "}
        <div className="flex h-[72px] items-center gap-7 max-[420px]:gap-2">
          <SiteNav />
        </div>
        <div className="relative z-[1] grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-center gap-14 pt-[clamp(36px,6vw,80px)] pb-[clamp(56px,8vw,110px)] max-[900px]:grid-cols-1 max-[900px]:gap-10">
          {" "}
          <div>
            {" "}
            <div className="mb-[22px] inline-flex items-center gap-2.5 rounded-full bg-white/10 py-[5px] pr-3.5 pl-[5px] text-sm text-[#e6e1ff] max-[520px]:flex-wrap max-[520px]:gap-x-2.5 max-[520px]:gap-y-1.5 max-[520px]:rounded-2xl max-[520px]:pt-1.5 max-[520px]:pb-2">
              <Badge className="bg-mint rounded-full px-2.5 py-[3px] text-[12.5px] font-bold text-[#06301f]">
                Tech Provider oficial de Meta
              </Badge>
              Agente de IA que atiende a tus socios por WhatsApp
            </div>
            <h1 className="text-[clamp(40px,5.8vw,76px)] leading-[.98] tracking-[-0.045em]">
              Software para tu APR: cobra el agua de tu comité sin planillas
            </h1>
            <p className="mt-[22px] max-w-[27em] text-[19px] text-[#d9d3ff]">
              Socios, lecturas, boletas, pagos y caja de tu comité de agua
              potable rural (APR o SSR) en un solo lugar. Cada socio ve lo que
              debe desde su celular.
            </p>
            <div className="mt-[30px] flex flex-wrap items-center gap-x-5 gap-y-3.5">
              <Button asChild variant="glass" size="pill">
                <a href="#demo">Pedir una demo</a>
              </Button>
              <Button asChild variant="whatsapp" size="pill">
                <a href={WHATSAPP_URL}>
                  <WhatsAppIcon />
                  Escríbenos por WhatsApp
                </a>
              </Button>
            </div>
            <ul className="mt-[26px] grid gap-2 text-[14.5px] text-[#d9d3ff]">
              {TRUST.map((t) => (
                <li key={t} className="flex items-center gap-2.5">
                  <span className="bg-mint grid size-4 flex-none place-items-center rounded-full text-[#06301f]">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                  {t}
                </li>
              ))}
              <li className="flex items-center gap-2.5">
                <span className="bg-mint grid size-4 flex-none place-items-center rounded-full text-[#06301f]">
                  <Check className="size-3" strokeWidth={3} />
                </span>
                Boleta electrónica del SII
                <Badge className="bg-cert-bg text-cert rounded-full text-[11px] font-bold">
                  En certificación
                </Badge>
              </li>
            </ul>
            <div className="mt-9 flex items-center gap-[18px] max-[700px]:gap-2.5">
              <Tabs
                value={String(scene)}
                onValueChange={(v) => goTo(Number(v))}
                className="flex-1"
              >
                <TabsList
                  aria-label="Escenas"
                  className="h-auto w-full gap-[18px] rounded-none bg-transparent p-0 max-[700px]:gap-2.5"
                >
                  {SCENES.map((label, n) => (
                    <TabsTrigger
                      key={label}
                      value={String(n)}
                      className="h-auto flex-1 flex-col items-stretch gap-2.5 rounded-none border-0 p-0 pt-1 text-left text-[15px] font-medium text-[#d9d3ff] shadow-none hover:text-white focus-visible:ring-white/50 focus-visible:outline-none data-[state=active]:bg-transparent data-[state=active]:text-white data-[state=active]:shadow-none max-[700px]:text-sm"
                    >
                      <span className="text-left">{label}</span>
                      <Progress
                        value={n < scene ? 100 : 0}
                        className="h-0.5 rounded-none bg-white/18"
                        indicatorClassName="bg-mint transition-none"
                        indicatorRef={(el) => {
                          barRefs.current[n] = el;
                        }}
                      />
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <Button
                variant="outlineLight"
                size="icon"
                onClick={togglePause}
                aria-label={paused ? "Reproducir" : "Pausar"}
                className="size-10 rounded-full bg-white/14 backdrop-blur-[10px]"
              >
                {paused ? (
                  <Play className="fill-current" />
                ) : (
                  <Pause className="fill-current" />
                )}
              </Button>
            </div>{" "}
          </div>{" "}
          <div
            ref={colRef}
            aria-label="Facilapr en uso: panel de la directiva, aplicación del operador, cobranza y WhatsApp"
            className="relative h-[570px] justify-self-stretch max-[900px]:h-[520px] max-[900px]:w-full max-[900px]:max-w-[560px] max-[900px]:justify-self-center max-[560px]:h-[560px]"
          >
            <Scene on={scene === 0}>
              <div className="absolute top-[60px] right-[292px] flex w-[223px] max-[560px]:right-auto max-[560px]:left-0 animate-[bob_6s_ease-in-out_infinite] flex-col items-center max-[560px]:top-10 [&_.mx]:mb-[22px] [&_.mx]:origin-top [&_.mx]:[transform:scale(1.05)] max-[560px]:[&_.mx]:mb-[18px]">
                <Meter start={661} interval={1400} />
                <Badge className="rounded-full border border-white/25 bg-white/14 px-3.5 py-1.5 text-[13px] font-semibold text-white backdrop-blur-[8px]">
                  Medidor 20431 · Sector oriente
                </Badge>
              </div>
              <div className="absolute top-[10px] right-0 h-[521px] w-[257px] max-[560px]:top-auto max-[560px]:right-[-10px] max-[560px]:bottom-0 max-[560px]:origin-bottom-right max-[560px]:[transform:scale(.85)] [&_.device]:origin-top-left [&_.device]:[transform:scale(.6)]">
                <Tilt>
                  <PhoneFrame screenClassName="mt">
                    <ScreenStack
                      screens={LABOR_SCREENS}
                      index={labor2 ? 1 : 0}
                      tap={laborTap}
                    />
                  </PhoneFrame>
                </Tilt>
              </div>
              <HeroToast
                on={toast1}
                icon="ok"
                title="Lectura registrada"
                text="Siguiente labor: corte urgente · Alicia N."
                className="bottom-[30px] left-10 max-[560px]:bottom-[70px] max-[560px]:left-0"
              />
              <HeroToast
                on={toast2}
                icon="logo"
                title="Aviso enviado por WhatsApp"
                text="Boleta de noviembre · 49 socios"
                className="top-[6px] left-0 z-[3] max-[560px]:top-0"
              />
            </Scene>

            <Scene on={scene === 1}>
              <Card
                className={cn(
                  MOCK,
                  "top-10 left-0 w-[300px] p-5 max-[560px]:top-[30px] max-[560px]:w-[78%]",
                )}
              >
                <div className="mb-2 flex justify-between font-bold">
                  Boleta N.º 1.204
                  <span className="text-muted-foreground font-medium">
                    Socio N.º 31
                  </span>
                </div>
                {[
                  ["Consumo", "14 m³"],
                  ["Cargo fijo", "$2.100"],
                  ["Vence", "10 dic"],
                ].map(([k, v]) => (
                  <div
                    key={k}
                    className="flex justify-between border-b border-dashed py-[7px]"
                  >
                    <span className="text-muted-foreground">{k}</span>
                    <b>{v}</b>
                  </div>
                ))}
                <div className="text-brand mt-2.5 text-[38px] font-extrabold tracking-[-0.045em]">
                  $8.400
                </div>
                <Badge
                  className={cn(
                    "mt-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-semibold transition-colors duration-400",
                    cobro.paid
                      ? "bg-[#dcf7e9] text-[#0b7a46]"
                      : "bg-[#fff3d6] text-[#8a5a00]",
                  )}
                >
                  Pagada
                </Badge>
              </Card>
              <Card
                className={cn(
                  MOCK,
                  "top-[170px] right-0 w-[270px] p-[18px] max-[560px]:top-auto max-[560px]:bottom-[90px] max-[560px]:w-[70%]",
                )}
              >
                <div className="mb-2.5 flex items-center gap-2.5">
                  <span className="grid h-[42px] w-[34px] flex-none place-items-center rounded-[5px] bg-[#e24c3d] text-[10px] font-bold text-white">
                    PDF
                  </span>
                  <div>
                    <b>Comprobante.pdf</b>
                    <span className="text-muted-foreground block text-[12.5px]">
                      Recibido por WhatsApp
                    </span>
                  </div>
                </div>
                {[
                  ["Socio", "Marta Huenchumán"],
                  ["Transferencia", "$8.400"],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-[5px]">
                    <span className="text-muted-foreground">{k}</span>
                    <b>{v}</b>
                  </div>
                ))}
                <div
                  className={cn(
                    "mt-2.5 grid min-h-10 place-items-center rounded-[10px] font-semibold text-white transition-colors duration-400",
                    cobro.registered ? "bg-[#1faa63]" : "bg-brand",
                  )}
                >
                  {cobro.label ? "Pago registrado ✓" : "Registrar pago"}
                </div>
              </Card>
              <HeroToast
                on={cobro.toast}
                icon="ok"
                title="Boleta de noviembre pagada"
                text="Se le avisó al socio por WhatsApp"
                className="bottom-5 left-[30px]"
              />
            </Scene>

            <Scene on={scene === 2}>
              <Card
                className={cn(
                  MOCK,
                  "top-[70px] left-0 w-[calc(100%-275px)] min-w-[230px] p-4 max-[560px]:top-5 max-[560px]:w-[74%]",
                )}
              >
                <p className="mb-2 text-[15px] font-semibold">
                  Atendido por el agente de IA
                </p>
                {INBOX.map((c) => (
                  <div
                    key={c.ini}
                    className="flex items-center gap-2.5 border-t border-[#f0eff7] py-[9px]"
                  >
                    <Avatar className="size-8">
                      <AvatarFallback className="text-brand bg-[#efedff] text-[13px] font-bold">
                        {c.ini}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <b className="block text-[13.5px]">{c.name}</b>
                      <span className="text-muted-foreground text-[12.5px]">
                        {c.msg}
                      </span>
                      <Badge className="mt-1 flex w-fit rounded-full bg-[#dcf7e9] px-2 py-[3px] text-[11px] font-semibold text-[#0b7a46]">
                        {c.tag}
                      </Badge>
                    </div>
                  </div>
                ))}
              </Card>
              <div className="wph absolute top-0 right-0 h-[521px] w-[257px] max-[560px]:top-auto max-[560px]:right-[-10px] max-[560px]:bottom-0 max-[560px]:origin-bottom-right max-[560px]:[transform:scale(.85)] [&_.device]:origin-top-left [&_.device]:[transform:scale(.6)]">
                <Tilt>
                  <PhoneFrame screenClassName="scr">
                    <div className="top">
                      <div className="av">A</div>
                      <div>
                        <b>Comité APR El Arrayán</b>
                        <small>en línea</small>
                      </div>
                    </div>
                    <div className="msgs">
                      <div className="m me tl on">
                        Hola, cuánto debo?
                        <em>
                          21:40 <Ticks read />
                        </em>
                      </div>
                      <div className="m tl gap on">
                        Hola Jorge. Tienes 1 boleta pendiente: noviembre, por{" "}
                        <b>$8.400</b>. Vence el 10 de diciembre.
                        <em>21:40</em>
                        <div className="btns">Datos para transferir</div>
                      </div>
                    </div>
                    <ChatInput />
                  </PhoneFrame>
                </Tilt>
              </div>
              <HeroToast
                on={ai.toast}
                icon="logo"
                title="Respondido por el asistente"
                text="Con la cuenta real del socio"
                className="bottom-6 left-0 z-[3]"
              />
            </Scene>
          </div>{" "}
        </div>{" "}
      </div>
    </header>
  );
}
