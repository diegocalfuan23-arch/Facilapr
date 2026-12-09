"use client";

import { useEffect, useRef } from "react";

/**
 * Devuelve un ref con `true` mientras el elemento está en pantalla y la pestaña visible.
 * Las animaciones lo consultan para no gastar batería cuando nadie las ve.
 */
export function useRunning(ref: React.RefObject<Element | null>) {
  const running = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let inView = false;
    const update = () => {
      running.current = inView && document.visibilityState === "visible";
      // Las animaciones CSS de la ilustración solo corren con este atributo puesto
      if (running.current) el.setAttribute("data-running", "");
      else el.removeAttribute("data-running");
    };
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      update();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [ref]);
  return running;
}
