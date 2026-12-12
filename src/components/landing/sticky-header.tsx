"use client";

import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";
import { NAV_LINKS } from "./nav-links";
import { SiteNav } from "./site-nav";

/** Barra que aparece al pasar la portada, con la sección activa marcada. */
export function StickyHeader() {
  const [visible, setVisible] = useState(false);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const hero = document.getElementById("top");
    if (!hero) return;
    const io = new IntersectionObserver(([e]) => setVisible(!e.isIntersecting), {
      threshold: 0,
      rootMargin: "-120px 0px 0px 0px",
    });
    io.observe(hero);

    const sections = NAV_LINKS.map((l) => (l.href.startsWith("#") ? document.querySelector<HTMLElement>(l.href) : null));
    const spy = () => {
      let k = -1;
      let best = -1e9;
      const mid = window.innerHeight * 0.4;
      sections.forEach((x, i) => {
        if (!x) return;
        const r = x.getBoundingClientRect();
        if (r.top < mid && r.bottom > mid && r.top > best) {
          best = r.top;
          k = i;
        }
      });
      setActive(k);
    };
    window.addEventListener("scroll", spy, { passive: true });
    spy();
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", spy);
    };
  }, []);

  const tab = visible ? 0 : -1;
  return (
    <div
      aria-hidden={!visible}
      className={cn(
        "fixed inset-x-0 top-0 z-40 bg-[rgb(59_31_224/0.86)] text-white shadow-[0_10px_30px_-18px_rgb(10_4_60/0.8)] backdrop-blur-[14px] transition-transform duration-[450ms] ease-[cubic-bezier(.2,.8,.2,1)]",
        visible ? "translate-y-0" : "-translate-y-full",
      )}
    >
      <div className="wrap flex h-[62px] items-center gap-6 max-[420px]:gap-2">
        <SiteNav active={active} tabIndex={tab} />
      </div>
    </div>
  );
}
