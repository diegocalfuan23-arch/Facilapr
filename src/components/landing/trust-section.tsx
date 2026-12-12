import type React from "react";
import { Download, History, Lock, ShieldCheck } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/landing/ui/avatar";
import { Card } from "@/components/landing/ui/card";
import { DataOrbit } from "./data-orbit";

const POINTS = [
  { icon: Download, title: "Exporta a Excel", text: "Cuando quieras, sin pedírselo a nadie." },
  { icon: History, title: "Respaldo diario", text: "Lo borrado por error se recupera." },
  { icon: Lock, title: "Un usuario por cargo", text: "Cada uno con los permisos de su cargo." },
  { icon: ShieldCheck, title: "Sin permanencia", text: "Pagas mes a mes, con factura." },
];

export function TrustSection() {
  return (
    <section
      id="confianza"
      className="overflow-hidden py-[clamp(72px,10vw,120px)] text-white [background:radial-gradient(50%_60%_at_80%_45%,rgb(94_240_180/0.14),transparent_70%),linear-gradient(170deg,#140a5c,var(--deep)_55%,#2a10c9)]"
    >
      <div className="wrap grid grid-cols-2 items-center gap-[clamp(32px,6vw,80px)] max-[900px]:grid-cols-1">
        {" "}
        <div>
          {" "}
          <h2 data-rv className="text-white">
            Los datos de tu comité son del comité
          </h2>{" "}
          <p
            className="mt-3.5 max-w-[30em] text-lg leading-[1.55] text-[#cfc8ff]"
            data-rv
            style={{ "--rd": "1" } as React.CSSProperties}
          >
            Socios, lecturas, boletas y pagos quedan guardados y respaldados. Si un día decides irte, te los llevas.
          </p>{" "}
          <ul className="mt-[34px] grid grid-cols-2 gap-x-7 gap-y-[26px] max-[520px]:grid-cols-1 max-[520px]:gap-[18px]">
            {POINTS.map(({ icon: Icon, title, text }, i) => (
              <li
                key={title}
                data-rv
                style={{ "--rd": String(i + 2) } as React.CSSProperties}
                className="grid grid-cols-[auto_1fr] items-center gap-x-3"
              >
                <span className="text-mint row-span-2 grid size-11 place-items-center rounded-[13px] bg-[rgb(94_240_180/0.14)] shadow-[inset_0_0_0_1px_rgb(94_240_180/0.3)]">
                  <Icon className="size-[22px]" />
                </span>
                <b className="self-end text-[17px] tracking-[-0.01em]">{title}</b>
                <span className="self-start text-[14.5px] leading-snug text-[#b9b1f2]">{text}</span>
              </li>
            ))}
          </ul>{" "}
          <Card
            data-rv
            style={{ "--rd": "6" } as React.CSSProperties}
            className="mt-9 inline-flex flex-row items-center gap-3 rounded-[14px] border-0 bg-white/7 py-2.5 pr-4 pl-2.5 text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)]"
          >
            <Avatar className="size-9 rounded-[9px]">
              <AvatarImage src="/landing/img/logo.png" alt="" />
              <AvatarFallback className="bg-brand rounded-[9px] text-white">f</AvatarFallback>
            </Avatar>
            <div>
              <b className="block text-[12.5px] tracking-[0.02em]">DESARROLLO DE SOFTWARES A MEDIDAS SpA</b>
              <span className="text-[13px] text-[#b9b1f2]">RUT 78.324.975-8 · Temuco, La Araucanía</span>
            </div>
          </Card>{" "}
        </div>{" "}
        <DataOrbit />{" "}
      </div>
    </section>
  );
}
