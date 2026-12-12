"use client";

import type React from "react";
import { ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/landing/ui/accordion";
import { Card, CardContent } from "@/components/landing/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/landing/ui/tabs";
import { FAQ, FAQ_CATEGORIES, WHATSAPP_URL } from "@/components/landing/datos/content";
import { WhatsAppIcon } from "./icons";

export function FaqSection() {
  const [cat, setCat] = useState("all");
  const [open, setOpen] = useState("");
  const [shown, setShown] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);

  const items = FAQ.map((f, i) => ({ ...f, id: `q${i}` })).filter((f) => cat === "all" || f.c === cat);

  // Las preguntas entran escalonadas la primera vez que se ven
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e], o) => {
        if (e.isIntersecting) {
          setShown(true);
          o.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Píldora que se desliza bajo el tema activo
  useLayoutEffect(() => {
    const move = () => {
      const bar = barRef.current;
      const pill = pillRef.current;
      const b = bar?.querySelector<HTMLElement>("[data-state=active]");
      if (!bar || !pill || !b) return;
      pill.style.width = `${b.offsetWidth}px`;
      pill.style.height = `${b.offsetHeight}px`;
      pill.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
    };
    move();
    window.addEventListener("resize", move);
    document.fonts?.ready.then(move);
    return () => window.removeEventListener("resize", move);
  }, [cat]);

  const changeCategory = (value: string) => {
    setCat(value);
    setOpen("");
    const bar = barRef.current;
    const b = bar?.querySelector<HTMLElement>(`[data-value="${value}"]`);
    if (bar && b) bar.scrollTo({ left: b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2, behavior: "smooth" });
    // vuelve a escalonar la entrada con el filtro nuevo
    setShown(false);
    requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
  };

  return (
    <section id="preguntas" className="bg-[linear-gradient(180deg,#fff,var(--lav))] py-[clamp(72px,10vw,130px)]">
      <div className="wrap grid grid-cols-[minmax(0,1fr)_minmax(0,1.7fr)] items-start gap-14 max-[860px]:grid-cols-1 max-[860px]:gap-6">
        <div className="sticky top-[90px] max-[860px]:static" data-rv>
          <h2 className="text-[clamp(30px,3.2vw,44px)] leading-[1.05]">
            Preguntas frecuentes sobre el software para APR
          </h2>
          <p className="text-muted-foreground mt-4 text-[17px]">
            Lo que más nos preguntan los comités antes de pasar a Facilapr.
          </p>{" "}
          <a
            href={`${WHATSAPP_URL}?text=${encodeURIComponent("Hola, tengo una pregunta sobre Facilapr")}`}
            className="group mt-[26px] block no-underline"
          >
            <Card className="from-brand to-deep flex-row items-center gap-3.5 rounded-[18px] border-0 bg-gradient-to-br px-5 py-[18px] text-white shadow-[0_20px_40px_-24px_rgb(29_15_134/0.8)] transition-transform duration-200 group-hover:-translate-y-0.5">
              <span className="grid size-[46px] flex-none place-items-center rounded-[14px] bg-[#25d366]">
                <WhatsAppIcon className="size-[26px] text-white" />
              </span>
              <span className="flex-1 text-sm text-[#d9d3ff]">
                <b className="block text-[17px] text-white">¿No está tu pregunta?</b>
                Escríbenos por WhatsApp y te respondemos dentro de 1 día hábil.
              </span>
              <ChevronRight className="size-6 text-white" />
            </Card>
          </a>
        </div>
        <div className="space-y-4">
          <Tabs value={cat} onValueChange={changeCategory}>
            <TabsList
              ref={barRef}
              aria-label="Temas"
              className="relative h-auto w-full justify-start overflow-x-auto [scrollbar-width:none]"
            >
              <span
                ref={pillRef}
                aria-hidden="true"
                className="bg-background absolute top-0 left-0 rounded-md shadow-lp-sm transition-[transform,width] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
              />
              {FAQ_CATEGORIES.map((c) => (
                <TabsTrigger
                  key={c.id}
                  value={c.id}
                  data-value={c.id}
                  className="relative z-10 flex-none px-3 py-1.5 data-[state=active]:bg-transparent data-[state=active]:shadow-none"
                >
                  {c.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <Card className="py-2">
            <CardContent ref={listRef}>
              <Accordion type="single" collapsible value={open} onValueChange={setOpen}>
                {items.map((f, i) => (
                  <AccordionItem
                    key={f.id}
                    value={f.id}
                    style={{ transitionDelay: shown ? `${i * 60}ms` : "0ms" } as React.CSSProperties}
                    className={`transition-[opacity,translate] duration-500 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${
                      shown ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
                    }`}
                  >
                    <AccordionTrigger className="text-[17px] leading-snug font-semibold tracking-normal hover:no-underline">
                      {f.q}
                    </AccordionTrigger>
                    <AccordionContent className="text-muted-foreground text-base leading-relaxed">
                      {f.a}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
