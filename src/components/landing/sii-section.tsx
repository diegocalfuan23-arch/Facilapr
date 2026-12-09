import type React from "react";
import { Check } from "lucide-react";

import { Badge } from "@/components/landing/ui/badge";
import { Card } from "@/components/landing/ui/card";

const FEATURES = [
  "Afecta (39) y exenta (41)",
  "Pide los folios sola",
  "Subsidio como descuento",
  "Aviso cuando quedan pocos folios",
  "Reemite las rechazadas",
  "PDF con timbre y talonario",
];

const DETALLE = [
  ["Socio", "Marta Huenchumán"],
  ["Consumo noviembre", "14 m³"],
  ["Cargo fijo", "$2.100"],
  ["Subsidio", "− $1.200"],
];

export function SiiSection() {
  return (
    <section
      id="boleta-sii"
      className="bg-[linear-gradient(180deg,#fff,#f6f4ff)] pt-[clamp(28px,4vw,56px)] pb-[clamp(56px,8vw,96px)]"
    >
      <div className="wrap grid grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] items-center gap-[clamp(32px,6vw,80px)] max-[900px]:grid-cols-1">
        {" "}
        <div>
          {" "}
          <Badge data-rv className="bg-cert-bg text-cert gap-2 rounded-full px-3.5 py-1.5 text-sm font-bold">
            <span className="size-2 animate-[cfp2_2s_infinite] rounded-full bg-[#f0a500]" />
            En certificación con el primer comité
          </Badge>
          <h2 data-rv className="mt-4">
            Boleta electrónica del SII, desde Facilapr
          </h2>{" "}
          <p
            className="text-muted-foreground mt-3.5 max-w-[30em] text-lg leading-[1.55]"
            data-rv
            style={{ "--rd": "1" } as React.CSSProperties}
          >
            Cuando la directiva aprueba las lecturas, Facilapr emite las boletas con timbre y firma, las envía al SII y
            le llegan al socio por WhatsApp.
          </p>{" "}
          <ul
            data-rv
            style={{ "--rd": "2" } as React.CSSProperties}
            className="mt-[26px] grid grid-cols-2 gap-x-6 gap-y-3 max-[520px]:grid-cols-1"
          >
            {FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2.5 text-[15.5px] font-semibold">
                <span className="bg-brand mt-px grid size-5 flex-none place-items-center rounded-md text-white">
                  <Check className="size-3" strokeWidth={3.2} />
                </span>
                {f}
              </li>
            ))}
          </ul>{" "}
          <p
            className="text-muted-foreground mt-[22px] max-w-[34em] text-[14.5px]"
            data-rv
            style={{ "--rd": "3" } as React.CSSProperties}
          >
            Ya funciona en el ambiente de pruebas del SII. Para activarla en tu comité se necesita inicio de
            actividades, el certificado digital del representante y su firma en la declaración del SII. Te acompañamos
            en el trámite. Planes Estándar y Grande.
          </p>{" "}
        </div>{" "}
        <Card
          data-rv
          style={{ "--rd": "2" } as React.CSSProperties}
          className="relative mx-auto w-full max-w-[400px] gap-0 px-[22px] pt-[22px] pb-5 text-[13.5px] shadow-[0_0_0_1px_rgb(29_15_134/0.06),0_34px_60px_-30px_rgb(29_15_134/0.55)] max-[900px]:order-first"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <b className="block text-[15px]">Comité APR El Arrayán</b>
              <span className="text-muted-foreground text-[12.5px]">Agua potable rural · Temuco</span>
            </div>
            <div className="flex-none rounded-md border-2 border-[#c41e3a] px-2.5 py-1.5 text-center text-xs leading-[1.35] font-extrabold text-[#c41e3a]">
              R.U.T. 65.123.456-7
              <br />
              BOLETA ELECTRÓNICA
              <br />
              N.º 1.204
            </div>
          </div>
          <div className="mt-3.5">
            {DETALLE.map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-dashed py-1.5">
                <span className="text-muted-foreground">{k}</span>
                <b>{v}</b>
              </div>
            ))}
          </div>
          <div className="mt-2.5 flex items-baseline justify-between">
            <span>Total</span>
            <b className="text-brand text-[28px] tracking-[-0.04em]">$8.400</b>
          </div>
          <div className="tim mt-4 h-[58px]" aria-hidden="true" />
          <div className="text-muted-foreground mt-1.5 text-center text-[11px]">
            Timbre electrónico SII · Verifique documento en facilapr.cl
          </div>
          <Badge className="absolute right-[-14px] bottom-[62px] -rotate-8 rounded-[10px] border-2 border-[#14a35c] bg-[#dff5e8] px-2.5 py-1.5 text-[12.5px] font-extrabold text-[#0b7a46] shadow-[0_12px_24px_-12px_rgb(0_0_0/0.35)] max-[520px]:right-1.5">
            <Check strokeWidth={3} /> Aceptada por el SII
          </Badge>
        </Card>
      </div>
    </section>
  );
}
