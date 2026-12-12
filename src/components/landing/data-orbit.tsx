"use client";

import { useEffect, useRef } from "react";

import { Badge } from "@/components/landing/ui/badge";
import { useReducedMotion } from "./use-reduced-motion";
import { useRunning } from "./use-in-view-running";

const TILT = 0.44; // cuánto se aplasta la órbita al inclinarla (coseno del ángulo)
const CHIPS = [
  { label: "Socios", color: "#3607f3", ring: 0, angle: 0 },
  { label: "Lecturas", color: "#1e88e5", ring: 0, angle: 180 },
  { label: "Boletas", color: "#f59e0b", ring: 1, angle: 90 },
  { label: "Pagos", color: "#14a35c", ring: 1, angle: 270 },
];
const RINGS = [
  { radius: 0.5, period: 40000, dir: 1 },
  { radius: 0.35, period: 28000, dir: -1 },
];
const PARTICLE_MS = 1300;

/** Órbita inclinada: los datos del comité giran alrededor del respaldo y viajan hacia el centro al respaldarse. */
export function DataOrbit() {
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const running = useRunning(rootRef);
  const chips = useRef<(HTMLElement | null)[]>([]);
  const dots = useRef<(HTMLElement | null)[]>([]);
  const core = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let elapsed = 0;
    let last = performance.now();
    let raf = 0;
    // una partícula por dato, cada una con su propio desfase
    const born = CHIPS.map((_, i) => -i * (PARTICLE_MS / 1.6));

    const place = () => {
      const w = root.clientWidth;
      const c = w / 2;
      const pos = CHIPS.map((chip, i) => {
        const ring = RINGS[chip.ring];
        const a = ((chip.angle + (ring.dir * elapsed * 360) / ring.period) * Math.PI) / 180;
        // en pantallas chicas la órbita externa se achica para que las etiquetas no se corten
        const r = chip.ring === 0 && w < 420 ? Math.min(ring.radius * w, w / 2 - 56) : ring.radius * w;
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r * TILT;
        const depth = (Math.sin(a) + 1) / 2; // 0 = atrás, 1 = adelante
        const el = chips.current[i];
        if (el) {
          el.style.left = `${x}px`;
          el.style.top = `${y}px`;
          el.style.transform = `translate(-50%, -50%) scale(${0.72 + depth * 0.28})`;
          el.style.opacity = String(0.45 + depth * 0.55);
          el.style.zIndex = depth > 0.5 ? "6" : "2";
        }
        return { x, y };
      });
      // partículas: salen del dato y llegan al centro
      let arrived = false;
      CHIPS.forEach((_, i) => {
        const d = dots.current[i];
        if (!d) return;
        let t = (elapsed - born[i]) / PARTICLE_MS;
        if (t >= 1) {
          born[i] = elapsed + 900 + i * 250;
          arrived = true;
          t = -1;
        }
        if (t < 0) {
          d.style.opacity = "0";
          return;
        }
        const k = t * t; // acelera al acercarse
        d.style.left = `${pos[i].x + (c - pos[i].x) * k}px`;
        d.style.top = `${pos[i].y + (c - pos[i].y) * k}px`;
        d.style.opacity = String(t < 0.15 ? t / 0.15 : 1 - Math.max(0, t - 0.85) / 0.15);
      });
      if (arrived && core.current) {
        core.current.classList.remove("hit");
        void core.current.offsetWidth;
        core.current.classList.add("hit");
      }
    };

    place();
    if (reduced) {
      dots.current.forEach((d) => d && (d.style.opacity = "0"));
      return;
    }
    const loop = (t: number) => {
      const dt = Math.min(100, t - last);
      last = t;
      if (running.current) {
        elapsed += dt;
        place();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, [reduced, running]);

  return (
    <div className="orb" aria-hidden="true" ref={rootRef}>
      <div className="orb-plane">
        <div className="orr r1" />
        <div className="orr r2" />
        <div className="orr r3" />
        <div className="sweep" />
      </div>
      <div className="core" ref={core}>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
          <path
            d="M12 7.5c-1.6 2.2-2.6 3.8-2.6 5a2.6 2.6 0 0 0 5.2 0c0-1.2-1-2.8-2.6-5z"
            fill="currentColor"
            stroke="none"
          />
        </svg>
        <b>APR El Arrayán</b>
        <span>312 socios</span>
      </div>
      {CHIPS.map((c, i) => (
        <span
          key={`p${c.label}`}
          className="orb-dot"
          style={{ background: c.color, boxShadow: `0 0 10px 2px ${c.color}` }}
          ref={(el) => {
            dots.current[i] = el;
          }}
        />
      ))}
      {CHIPS.map((c, i) => (
        <Badge
          key={c.label}
          ref={(el) => {
            chips.current[i] = el;
          }}
          className="text-foreground absolute gap-1.5 rounded-full border-0 bg-white px-3 py-2 text-[13.5px] font-bold shadow-[0_12px_24px_-12px_rgb(0_0_0/0.6)] will-change-transform"
        >
          <span className="size-2 rounded-full" style={{ background: c.color }} />
          {c.label}
        </Badge>
      ))}
      <Badge className="bk gap-2 rounded-xl border-0 bg-[#dff5e8] px-3 py-2 text-[13px] font-semibold text-[#0b7a46] shadow-[0_14px_30px_-14px_rgb(0_0_0/0.6)]">
        <span className="dot size-2 rounded-full bg-[#14a35c]" />
        Respaldado hoy · 03:00
      </Badge>
      <Badge className="xp text-foreground gap-2 rounded-xl border-0 bg-white px-3 py-2 text-[13px] font-semibold shadow-[0_14px_30px_-14px_rgb(0_0_0/0.6)]">
        <span className="rounded bg-[#1d7a45] px-1 py-0.5 text-[10px] font-extrabold text-white">XLS</span>
        padron_socios.xlsx
      </Badge>
    </div>
  );
}
