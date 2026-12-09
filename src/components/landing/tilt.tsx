"use client";

import { useRef, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Inclina levemente su contenido en 3D siguiendo el mouse (solo con mouse y sin "reducir movimiento"). */
export function Tilt({ children, className, max = 10 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `rotateY(${x * max}deg) rotateX(${-y * max * 0.8}deg)`;
  };
  const leave = () => {
    if (ref.current) ref.current.style.transform = "";
  };
  return (
    <div className={cn("size-full perspective-[1200px]", className)} onPointerMove={move} onPointerLeave={leave}>
      <div ref={ref} className="size-full transition-transform duration-300 ease-out transform-3d">
        {children}
      </div>
    </div>
  );
}
