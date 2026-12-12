"use client";

import type React from "react";
import { useEffect, useRef } from "react";

import { useReducedMotion } from "./use-reduced-motion";
import { useRunning } from "./use-in-view-running";

const DRUMS = 5;
const DIGIT_H = 24;

/**
 * Posición de cada tambor como un odómetro real: el último gira continuo y los demás
 * avanzan solo cuando el de su derecha pasa del 9 al 0 (acarreo).
 */
function drumPositions(value: number) {
  const pos: number[] = [];
  for (let k = 0; k < DRUMS; k++) {
    const place = 10 ** k;
    const digit = Math.floor(value / place) % 10;
    let frac = 0;
    if (k === 0) frac = value - Math.floor(value);
    else {
      const below = value % place; // lo que llevan los tambores de la derecha
      if (below > place - 1) frac = below - (place - 1); // la última unidad antes del acarreo
    }
    pos.unshift(digit + frac);
  }
  return pos;
}

/** Medidor de agua: tambores, diales y aguja se mueven según la lectura, con agua corriendo por la cañería. */
export function Meter({ start, interval, children }: { start: number; interval: number; children?: React.ReactNode }) {
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const running = useRunning(rootRef);
  const drums = useRef<(HTMLDivElement | null)[]>([]);
  const needle = useRef<HTMLDivElement>(null);
  const dial1 = useRef<HTMLElement>(null);
  const dial2 = useRef<HTMLElement>(null);
  const star = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let value = start;
    let last = performance.now();
    let raf = 0;
    const paint = () => {
      drumPositions(value).forEach((p, i) => {
        const el = drums.current[i];
        if (el) el.style.transform = `translateY(${-p * DIGIT_H}px)`;
      });
      const frac = value - Math.floor(value);
      if (needle.current) needle.current.style.transform = `rotate(${frac * 360}deg)`;
      if (dial1.current) dial1.current.style.transform = `rotate(${frac * 360}deg)`;
      if (dial2.current) dial2.current.style.transform = `rotate(${((frac * 10) % 1) * 360}deg)`;
      if (star.current) star.current.style.transform = `rotate(${((frac * 40) % 1) * 360}deg)`;
    };
    paint();
    if (reduced) return;
    const loop = (t: number) => {
      const dt = Math.min(100, t - last);
      last = t;
      if (running.current) {
        value += dt / interval;
        if (value >= start + 600) value = start; // vuelve a empezar después de mucho rato
        paint();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [start, interval, reduced, running]);

  return (
    <div
      ref={rootRef}
      className={`mx${reduced ? "" : " mx-run"}`}
      role="img"
      aria-label="Medidor de agua con la lectura avanzando"
    >
      <div className="mx-pipe" aria-hidden="true">
        <i />
      </div>
      <div className="mx-body">
        <div className="mx-bezel">
          <i className="mx-screw" style={{ "--a": "45deg" } as React.CSSProperties} />
          <i className="mx-screw" style={{ "--a": "135deg" } as React.CSSProperties} />
          <i className="mx-screw" style={{ "--a": "225deg" } as React.CSSProperties} />
          <i className="mx-screw" style={{ "--a": "315deg" } as React.CSSProperties} />
          <div className="mx-face">
            <div className="mx-ticks" />
            <div className="mx-od">
              {Array.from({ length: DRUMS }, (_, i) => (
                <div key={i} className={`mx-d${i === DRUMS - 1 ? " mx-r" : ""}`}>
                  <div
                    ref={(el) => {
                      drums.current[i] = el;
                    }}
                  >
                    {"01234567890".split("").map((x, j) => (
                      <span key={j}>{x}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="mx-un">m³</div>
            <div className="mx-dl mx-dl1">
              <i ref={dial1} />
              <b>×0,1</b>
            </div>
            <div className="mx-dl mx-dl2">
              <i ref={dial2} />
              <b>×0,01</b>
            </div>
            <svg ref={star} className="mx-star" viewBox="0 0 26 26" aria-hidden="true">
              <path d="M13 1l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill="#c41e3a" />
            </svg>
            <div ref={needle} className="mx-nd" />
            <div className="mx-hub" />
            <div className="mx-glass" />
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}
