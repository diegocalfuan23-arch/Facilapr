import type React from "react";

import { Badge } from "@/components/landing/ui/badge";
import { Card } from "@/components/landing/ui/card";
import { Separator } from "@/components/landing/ui/separator";
import { cn } from "@/lib/utils";
import { Meter } from "./odometer";
import { RegisterPayButton } from "./register-pay-button";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2 py-[5px]">
      <span className="text-muted-foreground">{label}</span>
      <b className="whitespace-nowrap">{value}</b>
    </div>
  );
}

const CARD = "w-full max-w-[250px] gap-0 p-4 text-[13.5px]";

const MOROSOS = [
  { socio: "Socio N.º 31", detalle: "62 días · $16.800", corte: false },
  { socio: "Socio N.º 77", detalle: "95 días", corte: true },
  { socio: "Socio N.º 12", detalle: "35 días · $8.400", corte: false },
];

export function FlowSection() {
  return (
    <section className="relative overflow-hidden [background:radial-gradient(40%_50%_at_95%_10%,rgb(54_7_243/0.07),transparent_70%),#fff] py-[clamp(72px,10vw,130px)]">
      <div className="wrap">
        {" "}
        <h2 data-rv>
          Del estanque a cada casa:{" "}
          <em className="bg-[linear-gradient(transparent_62%,rgb(94_240_180/0.55)_62%)] not-italic">
            arranques, lecturas y boletas
          </em>
        </h2>{" "}
        <p
          className="text-muted-foreground mt-4 max-w-[30em] text-[19px]"
          data-rv
          style={{ "--rd": "1" } as React.CSSProperties}
        >
          Cada arranque de tu red de agua potable rural con su lectura, su
          boleta y su pago, en el mismo sistema.
        </p>{" "}
        <div className="relative mt-16 grid grid-cols-4 gap-7 max-[1000px]:grid-cols-2 max-[1000px]:gap-y-12 max-[560px]:grid-cols-1">
          <div className="group relative flex flex-col" data-rv data-step>
            <div className="relative z-[1] flex justify-center transition-transform duration-500 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:-translate-y-2.5 group-hover:scale-[1.03] h-[236px] items-center min-[561px]:h-[300px]">
              <Meter start={664} interval={1700}>
                <span className="gpsb">
                  <i></i>Ubicación del arranque marcada
                </span>
              </Meter>
            </div>{" "}
            <div className="text-brand mt-[22px] flex items-center gap-2.5 text-[15px] font-extrabold">
              <span className="bg-brand grid size-[30px] place-items-center rounded-full text-sm text-white shadow-[0_0_0_6px_#ece9ff]">
                1
              </span>
              En terreno
            </div>
            <h3 className="mt-3 text-[22px] leading-[1.15] tracking-[-0.02em]">
              El operador sigue su ruta
            </h3>
            <p className="text-muted-foreground mt-1.5 text-[15.5px]">
              Cada arranque de su ruta tiene una labor: lectura, corte,
              reposición, revisión o cambio de medidor. Marca la ubicación, saca
              la foto al llegar y registra, aunque no haya señal.
            </p>
          </div>{" "}
          <div className="group relative flex flex-col" data-rv data-step>
            <div className="relative z-[1] flex justify-center transition-transform duration-500 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:-translate-y-2.5 group-hover:scale-[1.03] items-center min-[561px]:h-[300px]">
              <Card className={CARD}>
                <div className="mb-1.5 flex justify-between font-bold">
                  Boleta N.º 1.204
                  <span className="text-muted-foreground font-medium">
                    Nov 2026
                  </span>
                </div>
                <Row label="Consumo" value="14 m³" />
                <Row label="Cargo fijo" value="$2.100" />
                <Row label="Vence" value="10 dic" />
                <div className="text-brand mt-1 text-[32px] font-extrabold tracking-[-0.045em]">
                  $8.400
                </div>
                <div className="tim" aria-hidden="true" />
                <Badge className="mt-2 rounded-full bg-[#dff5e8] px-2.5 py-1 font-semibold text-[#0b7a46]">
                  <span className="size-[7px] rounded-full bg-[#1faa63]" />
                  Enviada por WhatsApp
                </Badge>
              </Card>
            </div>
            <div className="text-brand mt-[22px] flex items-center gap-2.5 text-[15px] font-extrabold">
              <span className="bg-brand grid size-[30px] place-items-center rounded-full text-sm text-white shadow-[0_0_0_6px_#ece9ff]">
                2
              </span>
              Cobro
            </div>
            <h3 className="mt-3 text-[22px] leading-[1.15] tracking-[-0.02em]">
              Se emite la boleta
            </h3>
            <p className="text-muted-foreground mt-1.5 text-[15.5px]">
              Cargo fijo más consumo, con la tarifa de cada arranque, y le llega
              al socio por WhatsApp. Boleta electrónica SII en certificación.
            </p>
          </div>{" "}
          <div className="group relative flex flex-col" data-rv data-step>
            <div className="relative z-[1] flex justify-center transition-transform duration-500 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:-translate-y-2.5 group-hover:scale-[1.03] items-center min-[561px]:h-[300px]">
              <Card className={CARD}>
                <div className="mb-2 flex items-center gap-2.5">
                  <span className="grid h-10 w-8 flex-none place-items-center rounded-[5px] bg-[#e24c3d] text-[10px] font-bold text-white">
                    PDF
                  </span>
                  <div>
                    <b>Comprobante.pdf</b>
                    <span className="text-muted-foreground block text-[12.5px]">
                      Recibido por WhatsApp
                    </span>
                  </div>
                </div>
                <Row label="Socio" value="Marta Huenchumán" />
                <Row label="Transferencia" value="$8.400" />
                <RegisterPayButton />
              </Card>
            </div>
            <div className="text-brand mt-[22px] flex items-center gap-2.5 text-[15px] font-extrabold">
              <span className="bg-brand grid size-[30px] place-items-center rounded-full text-sm text-white shadow-[0_0_0_6px_#ece9ff]">
                3
              </span>
              Pago
            </div>
            <h3 className="mt-3 text-[22px] leading-[1.15] tracking-[-0.02em]">
              El socio paga
            </h3>
            <p className="text-muted-foreground mt-1.5 text-[15.5px]">
              Transfiere a la cuenta del comité y manda el comprobante por
              WhatsApp. También en efectivo o Caja Vecina.
            </p>
          </div>{" "}
          <div className="group relative flex flex-col" data-rv data-step>
            <div className="relative z-[1] flex justify-center transition-transform duration-500 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:-translate-y-2.5 group-hover:scale-[1.03] items-center min-[561px]:h-[300px]">
              <Card className={CARD}>
                {MOROSOS.map((m, i) => (
                  <div key={m.socio}>
                    {i > 0 && <Separator className="bg-[#f0eff7]" />}
                    <div className="flex items-center justify-between gap-2 py-[5px]">
                      <div>
                        <b className="block">{m.socio}</b>
                        <span className="text-muted-foreground text-xs">
                          {m.detalle}
                        </span>
                      </div>
                      <Badge
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[11.5px] font-semibold",
                          m.corte
                            ? "bg-[#ffe9ec] text-[#c41e3a]"
                            : "text-brand bg-[#efedff]",
                        )}
                      >
                        {m.corte ? "Orden de corte" : "Avisar"}
                      </Badge>
                    </div>
                  </div>
                ))}
              </Card>
            </div>
            <div className="text-brand mt-[22px] flex items-center gap-2.5 text-[15px] font-extrabold">
              <span className="bg-brand grid size-[30px] place-items-center rounded-full text-sm text-white shadow-[0_0_0_6px_#ece9ff]">
                4
              </span>
              Morosidad
            </div>
            <h3 className="mt-3 text-[22px] leading-[1.15] tracking-[-0.02em]">
              Avisos y cortes a tiempo
            </h3>
            <p className="text-muted-foreground mt-1.5 text-[15.5px]">
              Aviso antes del corte, orden para el operador y reposición cuando
              paga.
            </p>
          </div>{" "}
        </div>{" "}
      </div>
    </section>
  );
}
