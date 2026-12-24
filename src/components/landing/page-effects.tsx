"use client";

import { useEffect } from "react";

/**
 * Efectos globales de la página:
 * - aparición suave de los elementos con [data-rv] al entrar en pantalla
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

    return () => {
      io.disconnect();
    };
  }, []);
  return null;
}
