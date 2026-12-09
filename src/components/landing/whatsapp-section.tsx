"use client";

import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { CHAT_CASES, type ChatCase } from "@/components/landing/datos/content";
import { Check, Pause, Play } from "lucide-react";

import { Badge } from "@/components/landing/ui/badge";
import { Button } from "@/components/landing/ui/button";
import { Card } from "@/components/landing/ui/card";
import { Progress } from "@/components/landing/ui/progress";
import { Tabs, TabsList, TabsTrigger } from "@/components/landing/ui/tabs";
import { ChatInput, Ticks } from "./chat-parts";
import { PhoneFrame } from "./phone-frame";
import { Tilt } from "./tilt";
import { useReducedMotion } from "./use-reduced-motion";

type Step = { at: number; index: number; typing: boolean };

/** Calcula cuándo aparece cada mensaje (y el "escribiendo…" antes de cada respuesta). */
function buildPlan(chat: ChatCase) {
  let t = 500;
  const plan: Step[] = [];
  chat.messages.forEach((m, index) => {
    if (m.me) {
      t += 1100;
      plan.push({ at: t, index, typing: false });
    } else {
      plan.push({ at: t + 200, index, typing: true });
      t += 1300;
      plan.push({ at: t, index, typing: false });
    }
  });
  return { plan, duration: t + 2600 };
}

function ChatPhone({ chat, shown, typing }: { chat: ChatCase; shown: number; typing: boolean }) {
  const msgsRef = useRef<HTMLDivElement>(null);

  // Baja solo al último mensaje, como el chat real
  useEffect(() => {
    const el = msgsRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: shown ? "smooth" : "auto" });
  }, [shown, typing, chat]);

  return (
    <PhoneFrame screenClassName="scr">
      <div className="top">
        <div className={`av${chat.business ? " fa" : ""}`}>{chat.business ? "f" : "A"}</div>
        <div>
          <b>
            {chat.who}
            {chat.business && <span className="vf">✓</span>}
          </b>
          {typing ? <small className="wr">escribiendo…</small> : <small>{chat.sub}</small>}
        </div>
      </div>
      <div className="msgs" ref={msgsRef}>
        {chat.messages.map((m, i) => {
          const first = i === 0 || chat.messages[i - 1].me !== m.me;
          return (
            <div
              key={i}
              className={`m${m.me ? " me" : ""}${first ? " tl" : ""}${first && i > 0 ? " gap" : ""}${i < shown ? " on" : ""}`}
            >
              {m.template && <span className="tag">Plantilla de aviso</span>}
              <span dangerouslySetInnerHTML={{ __html: m.html }} style={{ display: "contents" }} />
              <em>
                {m.time}
                {m.me && <Ticks read={shown > i + 1} />}
              </em>
              {m.buttons.map((b) => (
                <div key={b} className="btns">
                  {b}
                </div>
              ))}
            </div>
          );
        })}
        <div className={`typing${typing ? " on" : ""}`}>
          <i />
          <i />
          <i />
        </div>
      </div>
      <ChatInput />
    </PhoneFrame>
  );
}

export function WhatsAppSection() {
  const reduced = useReducedMotion();
  const [current, setCurrent] = useState(0);
  const [shown, setShown] = useState(0);
  const [typing, setTyping] = useState(false);
  const [paused, setPaused] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const caseRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const barRefs = useRef<(HTMLDivElement | null)[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const raf = useRef(0);
  const state = useRef({ ci: -1, t0: 0, dur: 1, left: 0, visible: false, paused: false });

  const stopTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    cancelAnimationFrame(raf.current);
  };

  const play = useCallback(
    (i: number, from = 0) => {
      const st = state.current;
      stopTimers();
      if (i !== st.ci) {
        st.ci = i;
        setCurrent(i);
        barRefs.current.forEach((b) => b && (b.style.transform = "translateX(-100%)"));
        const list = listRef.current;
        const btn = caseRefs.current[i];
        if (list && btn && window.innerWidth <= 820) {
          const r = list.getBoundingClientRect();
          const br = btn.getBoundingClientRect();
          list.scrollTo({ left: list.scrollLeft + br.left - r.left - (r.width - br.width) / 2, behavior: "smooth" });
        }
      }
      const chat = CHAT_CASES[i];
      if (reduced) {
        setShown(chat.messages.length);
        setTyping(false);
        return;
      }
      const { plan, duration } = buildPlan(chat);
      st.dur = duration;
      st.t0 = performance.now() - from;
      const done = plan.filter((p) => !p.typing && p.at < from).length;
      setShown(done);
      setTyping(false);
      plan.forEach((p) => {
        if (p.at < from) return;
        timers.current.push(
          setTimeout(() => {
            if (p.typing) setTyping(true);
            else {
              setTyping(false);
              setShown(p.index + 1);
            }
          }, p.at - from),
        );
      });
      timers.current.push(setTimeout(() => play((st.ci + 1) % CHAT_CASES.length), duration - from));
      const bar = () => {
        const b = barRefs.current[st.ci];
        if (b) b.style.transform = `translateX(-${100 - Math.min(100, ((performance.now() - st.t0) / st.dur) * 100)}%)`;
        if (!st.paused && st.visible) raf.current = requestAnimationFrame(bar);
      };
      raf.current = requestAnimationFrame(bar);
    },
    [reduced],
  );

  const pause = () => {
    const st = state.current;
    st.left = performance.now() - st.t0;
    stopTimers();
  };

  const choose = (n: number) => {
    state.current.ci = -1;
    state.current.paused = false;
    setPaused(false);
    play(n);
  };

  const togglePause = () => {
    const st = state.current;
    st.paused = !st.paused;
    setPaused(st.paused);
    if (st.paused) pause();
    else play(st.ci, st.left);
  };

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        const st = state.current;
        st.visible = e.isIntersecting;
        if (st.visible && !st.paused) {
          if (st.ci < 0) play(0);
          else play(st.ci, st.left);
        } else if (!st.visible && st.ci >= 0) pause();
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    if (reduced) play(0);
    return () => {
      io.disconnect();
      stopTimers();
    };
  }, [play, reduced]);

  return (
    <section
      id="whatsapp"
      className="py-[clamp(64px,9vw,120px)] text-white [background:radial-gradient(60%_50%_at_85%_40%,rgb(94_240_180/0.12),transparent_70%),linear-gradient(180deg,var(--deep),#140a5c)]"
    >
      <div className="wrap">
        {" "}
        <h2 data-rv>Agente de IA para tu APR: tus socios se atienden solos por WhatsApp</h2>{" "}
        <p className="mt-4 max-w-[34em] text-lg text-[#cfc8ff]">
          Sin WhatsApp Business, Facilapr envía los avisos a nombre de tu comité. Con el número del comité conectado, un
          agente de IA responde con la cuenta real de cada socio, a cualquier hora.
        </p>{" "}
        <Card
          data-rv
          style={{ "--rd": "2" } as React.CSSProperties}
          className="mt-[22px] inline-flex flex-row items-center gap-2.5 rounded-[14px] border border-white/22 bg-white/10 py-2.5 pr-4 pl-2.5 text-sm text-[#e6e1ff] shadow-none"
        >
          <span className="text-deep grid size-[34px] flex-none place-items-center rounded-[10px] bg-white">
            <Check className="size-4" strokeWidth={3} />
          </span>
          <div>
            <b className="block text-[15px] text-white">Tech Provider oficial de Meta</b>
            Conectamos el WhatsApp de tu comité por la API oficial de WhatsApp Business
          </div>
        </Card>{" "}
        <div
          ref={rootRef}
          className="mt-11 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-[clamp(32px,6vw,90px)] max-[820px]:mt-7 max-[820px]:flex max-[820px]:flex-col max-[820px]:items-stretch max-[820px]:gap-[18px]"
        >
          <Tabs
            value={String(current)}
            onValueChange={(v) => choose(Number(v))}
            orientation="vertical"
            className="min-w-0 gap-0"
          >
            <TabsList
              id="cases"
              ref={listRef}
              aria-label="Casos en WhatsApp"
              className="grid h-auto w-full max-w-[34em] gap-1.5 bg-transparent p-0 max-[820px]:-mx-[max(4vw,18px)] max-[820px]:flex max-[820px]:w-auto max-[820px]:max-w-none max-[820px]:snap-x max-[820px]:snap-mandatory max-[820px]:gap-2.5 max-[820px]:overflow-x-auto max-[820px]:px-[max(4vw,18px)] max-[820px]:pb-1.5 max-[820px]:[scrollbar-width:none]"
            >
              {CHAT_CASES.map((c, n) => (
                <TabsTrigger
                  key={c.kicker}
                  value={String(n)}
                  ref={(el) => {
                    caseRefs.current[n] = el;
                  }}
                  className="relative block h-auto w-full overflow-hidden rounded-2xl border-0 px-[18px] pt-3.5 pb-4 text-left whitespace-normal opacity-55 transition-[opacity,background] duration-250 hover:opacity-85 focus-visible:ring-white/50 focus-visible:outline-none data-[state=active]:bg-white/8 data-[state=active]:opacity-100 data-[state=active]:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)] max-[820px]:flex-[0_0_78%] max-[820px]:snap-center max-[820px]:bg-white/6"
                >
                  {c.business ? (
                    <Badge className="mb-1.5 rounded-full bg-[#1faa63] px-2.5 py-[3px] text-[13px] font-normal text-white">
                      {c.kicker}
                    </Badge>
                  ) : (
                    <span className="text-mint mb-1.5 block text-[13px]">{c.kicker}</span>
                  )}
                  <span className="block text-[clamp(17px,1.5vw,20px)] leading-tight font-bold tracking-[-0.015em] text-white max-[820px]:text-[17px]">
                    {c.title}
                  </span>
                  <Progress
                    value={0}
                    className={`absolute inset-x-[18px] bottom-[7px] h-[3px] w-auto bg-white/12 ${n === current ? "opacity-100" : "opacity-0"}`}
                    indicatorClassName="bg-mint transition-none"
                    indicatorRef={(el) => {
                      barRefs.current[n] = el;
                    }}
                  />
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="sticky top-[110px] self-start max-[820px]:relative max-[820px]:top-auto max-[820px]:order-first max-[820px]:mx-auto">
            <div className="ph">
              <Tilt>
                <ChatPhone chat={CHAT_CASES[current]} shown={shown} typing={typing} />
              </Tilt>
            </div>
            <Button
              type="button"
              size="icon"
              aria-label={paused ? "Reproducir" : "Pausar"}
              onClick={togglePause}
              className="text-deep absolute right-[-14px] bottom-6 z-[3] size-[42px] rounded-full bg-white shadow-[0_8px_24px_-8px_rgb(0_0_0/0.5)] hover:bg-white/90 focus-visible:ring-white/50 max-[820px]:right-[-50px] max-[820px]:bottom-2.5"
            >
              {paused ? <Play className="fill-current" /> : <Pause className="fill-current" />}
            </Button>
          </div>
        </div>{" "}
        <p className="mt-8 max-w-[52em] text-sm text-[#b3aaf0]">
          Con el número del comité conectado, el comité paga a Meta sus mensajes. Los avisos que envía Facilapr se
          descuentan de la cuota de tu plan.
        </p>{" "}
      </div>
    </section>
  );
}
