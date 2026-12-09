"use client";

import { cn } from "@/lib/utils";

export type Screen = {
  src: string;
  alt: string;
  /** "slide": se abre como una pantalla nueva de la app; "fade": la misma pantalla cambia de estado */
  enter?: "slide" | "fade";
  priority?: boolean;
};

/**
 * Pantallas reales del modo terreno dentro del celular. Cambian como en la app:
 * deslizando cuando se navega a otra pantalla, o con un fundido cuando cambia la misma.
 * `tap` dibuja el toque del operador (coordenadas en % de la pantalla).
 */
export function ScreenStack({
  screens,
  index,
  tap,
}: {
  screens: Screen[];
  index: number;
  tap?: { x: number; y: number; key: number } | null;
}) {
  return (
    <>
      {screens.map((s, i) => {
        const slide = (i === index ? s.enter : screens[i + 1]?.enter) === "slide" || s.enter === "slide";
        const state = i === index ? "now" : i < index ? "past" : "next";
        return (
          <img
            key={s.src}
            src={s.src}
            alt={i === index ? s.alt : ""}
            aria-hidden={i !== index}
            width={390}
            height={830}
            fetchPriority={s.priority ? "high" : undefined}
            loading={s.priority ? undefined : "lazy"}
            className={cn(
              "absolute inset-0 block h-[830px] w-[390px] transition-[opacity,transform,filter] duration-[550ms] ease-[cubic-bezier(.3,.8,.2,1)] motion-reduce:transition-none",
              state === "now" && "z-[2] translate-x-0 opacity-100",
              state === "past" && (slide ? "z-[1] -translate-x-1/4 opacity-100 brightness-90" : "z-[1] opacity-0"),
              state === "next" && (s.enter === "slide" ? "z-[3] translate-x-full opacity-100" : "z-[1] opacity-0"),
            )}
          />
        );
      })}
      {tap && (
        <span
          key={tap.key}
          aria-hidden="true"
          className="pointer-events-none absolute z-[5] size-14 -translate-1/2 animate-[tap_.7s_ease-out_forwards] rounded-full bg-[rgb(54_7_243/0.25)] shadow-[0_0_0_3px_rgb(54_7_243/0.35)] motion-reduce:hidden"
          style={{ left: `${tap.x}%`, top: `${tap.y}%` }}
        />
      )}
    </>
  );
}
