"use client";

import { useEffect, useRef } from "react";

/** El panel índigo de la maqueta: es decorativo y fijo, así que va como HTML con su guion. */
const HTML = "<div class=\"drops\" aria-hidden=\"true\" id=\"drops\"></div>\n  <h2>El agua la administra tu comité. <span>Las respuestas, nosotros.</span></h2>\n  <div class=\"dots\" id=\"dots\"><button class=\"on\" aria-label=\"Medidor\"><i></i></button><button aria-label=\"WhatsApp\"><i></i></button><button aria-label=\"Recaudación\"><i></i></button></div>\n  <div class=\"stage\" id=\"stg\"><div class=\"glow\" aria-hidden=\"true\"></div>\n   <div class=\"scn on\"><div class=\"hm\"><div class=\"mtr\" aria-hidden=\"true\"><div class=\"bz\"><div class=\"fc\">\n      <div class=\"od\" id=\"od\"></div><div class=\"un\">m³</div>\n      <div class=\"dl s1\" style=\"--t:4s\"><i></i><b>×0,1</b></div><div class=\"dl s2\" style=\"--t:1.6s\"><i></i><b>×0,01</b></div>\n      <svg class=\"star\" viewBox=\"0 0 26 26\"><path d=\"M13 1l3 9 9 3-9 3-3 9-3-9-9-3 9-3z\" fill=\"#c41e3a\"/></svg>\n      <div class=\"nd\"></div><div class=\"hub\"></div></div></div></div></div>\n    <div class=\"toast t1\"><i>✓</i><div><b>Lectura registrada</b><span>Medidor N.º 148 · 14 m³ este mes</span></div></div>\n    <div class=\"toast t2\"><i class=\"f\"></i><div><b>Aviso enviado por WhatsApp</b><span>Boleta de noviembre · 49 socios</span></div></div>\n    <div class=\"toast t3\"><i>$</i><div><b>Pago registrado</b><span>Transferencia · $8.400</span></div></div>\n  </div>\n   <div class=\"scn\"><div class=\"chat\"><div class=\"hdc\"><i>A</i><div><b>Comité APR El Arrayán</b><small>en línea</small></div></div>\n     <div class=\"bd\"><div class=\"m me\">Hola, cuánto debo?</div><div class=\"m\"><em>Agente de IA</em>Hola Jorge. Tienes 1 boleta pendiente por <b>$8.400</b>. Vence el 10 de diciembre.</div><div class=\"m me\">me mandas la boleta?</div><div class=\"m\"><em>Agente de IA</em><b style=\"display:inline-block;background:#e24c3d;color:#fff;border-radius:3px;font-size:10px;padding:2px 5px;margin-right:6px\">PDF</b>Boleta_noviembre.pdf</div><div class=\"typ\"><i></i><i></i><i></i></div></div></div>\n     <div class=\"toast t2 tx\" style=\"top:6%\"><i class=\"f\"></i><div><b>Respondido por el agente de IA</b><span>Con la cuenta real del socio</span></div></div></div>\n   <div class=\"scn\"><div class=\"rec\"><div class=\"r\"><div><small>Recaudado en noviembre</small><div class=\"big\" id=\"rv\">$0</div><small>de $529.200 facturado</small></div>\n     <svg class=\"ring\" viewBox=\"0 0 100 100\"><circle class=\"bg\" cx=\"50\" cy=\"50\" r=\"40\"/><circle class=\"fg\" id=\"rg\" cx=\"50\" cy=\"50\" r=\"40\" transform=\"rotate(-90 50 50)\"/><text x=\"50\" y=\"57\" text-anchor=\"middle\" id=\"rp\">0%</text></svg></div>\n     <div class=\"bars\"><i style=\"--h:62%\"></i><i style=\"--h:70%\"></i><i style=\"--h:58%\"></i><i style=\"--h:74%\"></i><i style=\"--h:66%\"></i><i style=\"--h:80%\"></i><i style=\"--h:71%\"></i></div>\n     <div class=\"mos\"><div><b>49</b>socios</div><div><b>6</b>morosos</div><div><b>46/49</b>lecturas</div></div></div>\n     <div class=\"toast t3 tx\" style=\"bottom:4%\"><i>$</i><div><b>Pago registrado</b><span>Transferencia · $8.400</span></div></div></div>\n  </div>\n  <div class=\"waves\" aria-hidden=\"true\"><svg class=\"w1\" viewBox=\"0 0 1200 140\" preserveAspectRatio=\"none\"><path d=\"M0 60 Q 150 20 300 60 T 600 60 T 900 60 T 1200 60 V140 H0Z\" fill=\"#fff\"/></svg><svg class=\"w2\" viewBox=\"0 0 1200 140\" preserveAspectRatio=\"none\" style=\"bottom:-14px\"><path d=\"M0 60 Q 150 20 300 60 T 600 60 T 900 60 T 1200 60 V140 H0Z\" fill=\"#fff\"/></svg></div>\n  <div class=\"badge\"><i>✓</i><div><b>Tech Provider oficial de Meta</b>Avisos y agente de IA por WhatsApp para tu comité</div></div>\n";

export function PanelMarca() {
  const caja = useRef<HTMLElement>(null);

  useEffect(() => {
    const raiz = caja.current;
    if (!raiz) return;
    const rm = matchMedia("(prefers-reduced-motion:reduce)").matches;
    const uno = <T extends Element = HTMLElement>(q: string) => raiz.querySelector<T & HTMLElement>(q)!;
    const todos = (q: string) => [...raiz.querySelectorAll<HTMLElement>(q)];
    const relojes: number[] = [];
    let pasos: number[] = [];
    let ciclo = 0;
    let cuadro = 0;

    // Medidor
    const od = uno("#od");
    od.innerHTML = Array.from({ length: 5 }, (_, i) => `<div class="d${i === 4 ? " r" : ""}"><div>${[..."0123456789"].map((x) => `<span>${x}</span>`).join("")}</div></div>`).join("");
    const cifras = todos("#od .d>div");
    let v = 1247;
    const poner = (n: number) => {
      const t = String(n).padStart(5, "0");
      cifras.forEach((c, i) => (c.style.transform = `translateY(-${Number(t[i]) * 24}px)`));
    };
    poner(v);
    if (!rm) relojes.push(window.setInterval(() => poner((v = v >= 1262 ? 1247 : v + 1)), 1400));

    // Escenas
    const escenas = todos(".scn");
    const puntos = todos("#dots button");
    let i = 0;
    const luego = (f: () => void, ms: number) => pasos.push(window.setTimeout(f, ms));
    const jugar = (n: number) => {
      pasos.forEach(clearTimeout);
      pasos = [];
      const s = escenas[n];
      const avisos = [...s.querySelectorAll<HTMLElement>(".toast")];
      if (rm) {
        s.querySelectorAll(".toast,.m").forEach((t) => t.classList.add("on"));
        return;
      }
      avisos.forEach((t) => t.classList.remove("on"));
      if (n === 0) avisos.forEach((t, k) => luego(() => t.classList.add("on"), 400 + k * 900));
      if (n === 1) {
        const mensajes = [...s.querySelectorAll<HTMLElement>(".m")];
        const escribe = s.querySelector<HTMLElement>(".typ")!;
        mensajes.forEach((m) => m.classList.remove("on"));
        let d = 300;
        mensajes.forEach((m) => {
          if (!m.classList.contains("me")) {
            luego(() => escribe.classList.add("on"), d);
            d += 900;
            luego(() => escribe.classList.remove("on"), d);
          }
          luego(() => m.classList.add("on"), d);
          d += 700;
        });
        luego(() => avisos[0].classList.add("on"), d);
      }
      if (n === 2) {
        const anillo = uno<SVGCircleElement>("#rg");
        const monto = uno("#rv");
        const porciento = uno("#rp");
        const barras = [...s.querySelectorAll<HTMLElement>(".bars i")];
        anillo.style.strokeDashoffset = "251";
        barras.forEach((b) => (b.style.transform = ""));
        luego(() => {
          anillo.style.strokeDashoffset = String(251 * (1 - 0.71));
          barras.forEach((b, k) => luego(() => (b.style.transform = "none"), k * 90));
          const t0 = performance.now();
          const f = (t: number) => {
            const k = Math.min(1, Math.max(0, (t - t0) / 1500));
            const e = 1 - Math.pow(1 - k, 3);
            monto.textContent = "$" + Math.round(373600 * e).toLocaleString("es-CL");
            porciento.textContent = Math.round(71 * e) + "%";
            if (k < 1) cuadro = requestAnimationFrame(f);
          };
          cuadro = requestAnimationFrame(f);
        }, 350);
        luego(() => avisos[0].classList.add("on"), 1900);
      }
    };
    const ir = (n: number) => {
      i = n;
      escenas.forEach((s, k) => s.classList.toggle("on", k === n));
      puntos.forEach((b, k) => {
        b.classList.remove("on");
        void b.offsetWidth;
        b.classList.toggle("on", k === n);
      });
      jugar(n);
    };
    const reiniciar = () => {
      clearInterval(ciclo);
      if (!rm) ciclo = window.setInterval(() => ir((i + 1) % 3), 6000);
    };
    puntos.forEach((b, k) => (b.onclick = () => (ir(k), reiniciar())));
    // En «reducir movimiento» el monto queda puesto, sin animar.
    if (rm) {
      uno("#rv").textContent = "$373.600";
      uno("#rp").textContent = "71%";
    }
    ir(0);
    reiniciar();

    // Gotas y paralaje
    if (!rm) uno("#drops").innerHTML = Array.from({ length: 14 }, () => `<i style="--s:${4 + Math.random() * 10}px;--l:${Math.random() * 100}%;--t:${9 + Math.random() * 10}s;--dl:${-Math.random() * 15}s"></i>`).join("");
    const escenario = uno("#stg");
    const mover = (e: MouseEvent) => {
      const b = raiz.getBoundingClientRect();
      escenario.style.transform = `translate(${-((e.clientX - b.left) / b.width - 0.5) * 14}px,${-((e.clientY - b.top) / b.height - 0.5) * 14}px)`;
    };
    if (!rm && matchMedia("(pointer:fine)").matches) raiz.addEventListener("mousemove", mover);

    return () => {
      relojes.forEach(clearInterval);
      pasos.forEach(clearTimeout);
      clearInterval(ciclo);
      cancelAnimationFrame(cuadro);
      raiz.removeEventListener("mousemove", mover);
    };
  }, []);

  return <aside ref={caja} className="right" aria-label="Facilapr en uso: medidor, lecturas, pagos y avisos" dangerouslySetInnerHTML={{ __html: HTML }} />;
}
