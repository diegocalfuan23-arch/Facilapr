"use client";

import { useEffect } from "react";

/**
 * Efectos globales de la página:
 * - aparición suave de los elementos con [data-rv] al entrar en pantalla
 * - brillo que sigue al puntero en los botones con efecto vidrio (.lg)
 */
export function PageEffects() {
  useEffect(() => {
    document.querySelectorAll<HTMLElement>("[data-step]").forEach((e, i) => e.style.setProperty("--rd", String(i)));
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("vis");
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" },
    );
    document.querySelectorAll("[data-rv]").forEach((e) => io.observe(e));

    const onMove = (e: PointerEvent) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>(".glass");
      if (!b) return;
      const r = b.getBoundingClientRect();
      b.style.setProperty("--x", `${e.clientX - r.left}px`);
      b.style.setProperty("--y", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      io.disconnect();
      document.removeEventListener("pointermove", onMove);
    };
  }, []);
  return null;
}
