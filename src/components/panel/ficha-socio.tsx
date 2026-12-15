"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, ClipboardList, Droplets, FileText, Gauge, Loader2, Mail, MapPin, Pencil, Phone, Receipt, Wallet } from "lucide-react";
import { consultarFicha } from "@/app/panel/socios/consulta-actions";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { formatearPeriodo } from "@/lib/boletas";
import type { FichaSocio } from "@/lib/ficha-socio";
import { formatearRut, formatearTelefono, iniciales } from "@/lib/formato";
import { cn } from "@/lib/utils";

const clp = (n: number) => `$${n.toLocaleString("es-CL")}`;
const diaCorto = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short" });

/** Los datos del arranque elegido más lo que suman todos los arranques de esa persona. */
export type PersonaFicha = {
  id: string;
  nombre: string;
  rut: string | null;
  numeroCliente: string | null;
  uso: "RESIDENCIAL" | "COMERCIAL";
  telefono: string | null;
  direccion: string | null;
  medidor: string | null;
  conCuenta: boolean;
  deudaVencida: number;
  boletasVencidas: number;
  diasAtraso: number;
};

export function FichaSocioSheet({ socio, onCerrar, onEditar }: { socio: PersonaFicha | null; onCerrar: () => void; onEditar: () => void }) {
  // Al cerrar, el panel se sigue dibujando mientras se desliza hacia afuera.
  const [ultimo, setUltimo] = useState(socio);
  if (socio && socio !== ultimo) setUltimo(socio);
  const s = socio ?? ultimo;

  return (
    <Sheet open={Boolean(socio)} onOpenChange={(o) => !o && onCerrar()}>
      <SheetContent className="w-full gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[520px]">
        {s && <Cuerpo key={s.id} s={s} onEditar={onEditar} />}
      </SheetContent>
    </Sheet>
  );
}

const accion = "flex flex-col items-center gap-1.5 rounded-xl border bg-white py-2.5 text-[12px] font-medium hover:bg-muted/60";

function Cuerpo({ s, onEditar }: { s: PersonaFicha; onEditar: () => void }) {
  const { data, isPending, isError } = useQuery({ queryKey: ["ficha-socio", s.id], queryFn: () => consultarFicha(s.id) });
  const verBoletas = `/panel/boletas?buscar=${encodeURIComponent(s.nombre)}`;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b px-6 pt-6 pb-5">
        <div className="flex items-center gap-4 pr-8">
          <span className="grid size-14 flex-none place-items-center rounded-2xl bg-[#efeafe] text-[18px] font-bold text-primary">{iniciales(s.nombre)}</span>
          <div className="min-w-0">
            <SheetTitle className="truncate text-[19px] font-bold text-[#1d0f86]">{s.nombre}</SheetTitle>
            <SheetDescription className="text-[13px]">
              {[s.rut ? formatearRut(s.rut) : null, s.numeroCliente ? `Arranque N.º ${s.numeroCliente}` : null, s.uso === "COMERCIAL" ? "Comercial" : "Residencial"]
                .filter(Boolean)
                .join(" · ")}
            </SheetDescription>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2">
          <Link href={verBoletas} className={accion}>
            <Receipt className="size-[18px] text-primary" />
            Ver boletas
          </Link>
          <a href={`/panel/socios/estado-cuenta/${s.id}`} download className={accion}>
            <FileText className="size-[18px] text-primary" />
            Estado de cuenta
          </a>
          <button type="button" onClick={onEditar} className={accion}>
            <Pencil className="size-[18px] text-muted-foreground" />
            Editar
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {isPending ? (
          <Loader2 className="mx-auto my-8 size-6 animate-spin text-muted-foreground" aria-label="Cargando" />
        ) : isError || !data ? (
          <p role="alert" className="py-8 text-center text-sm text-destructive">
            No se pudo abrir la ficha.
          </p>
        ) : (
          <Contenido s={s} ficha={data} verBoletas={verBoletas} />
        )}
      </div>
    </div>
  );
}

type Pestana = "boletas" | "pagos" | "solicitudes" | "datos";

function Contenido({ s, ficha, verBoletas }: { s: PersonaFicha; ficha: FichaSocio; verBoletas: string }) {
  const [pestana, setPestana] = useState<Pestana>("boletas");
  const varios = ficha.arranques.length > 1;
  const ultimoPago = ficha.pagos[0];

  const consumo = ficha.consumo.slice(-7);
  const prom = consumo.length ? Math.round(consumo.reduce((a, c) => a + c.m3, 0) / consumo.length) : 0;
  const max = Math.max(1, prom, ...consumo.map((c) => c.m3)) * 1.15;
  const ultimo = consumo[consumo.length - 1];
  const delta = ultimo && prom ? Math.round(((ultimo.m3 - prom) / prom) * 100) : 0;
  const mes = (periodo: string) => formatearPeriodo(periodo).split(" ")[0];

  return (
    <>
      {s.deudaVencida > 0 ? (
        <div className="rounded-2xl border border-[#f6c9d1] bg-[#fff6f7] p-4">
          <p className="text-[12.5px] font-semibold text-[#b3122e]">Saldo vencido</p>
          <div className="mt-0.5 flex items-end justify-between gap-3">
            <p className="text-[28px] leading-none font-bold tracking-tight text-[#8f0e24] tabular-nums">{clp(s.deudaVencida)}</p>
            <Link href={verBoletas} className="flex h-8 items-center gap-1.5 rounded-lg border border-[#f1b9c3] bg-white px-3 text-[13px] font-medium text-[#8f0e24] hover:bg-[#fff0f2]">
              <Receipt className="size-4" />
              Ver boletas
            </Link>
          </div>
          <p className="mt-2 text-[12.5px] text-[#8f3a48]">
            {s.boletasVencidas} {s.boletasVencidas === 1 ? "boleta vencida" : "boletas vencidas"} · la más antigua hace {s.diasAtraso} {s.diasAtraso === 1 ? "día" : "días"}
            {ultimoPago ? ` · último pago el ${diaCorto.format(new Date(ultimoPago.fecha))}` : ""}
          </p>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-2xl border border-[#c9eedb] bg-[#f3fcf7] p-4">
          <span className="grid size-10 place-items-center rounded-xl bg-[#e3f9ee] text-[#0b7a46]">
            <CircleCheck className="size-5" />
          </span>
          <div>
            <p className="text-[15px] font-bold text-[#0b5d36]">Al día</p>
            <p className="text-[12.5px] text-[#2f6b4d]">
              {ultimoPago ? `Último pago ${clp(ultimoPago.monto)} el ${diaCorto.format(new Date(ultimoPago.fecha))} · ` : ""}sin boletas vencidas
            </p>
          </div>
        </div>
      )}

      {consumo.length > 0 && (
        <div className="mt-5">
          <div className="flex items-baseline justify-between">
            <h3 className="text-[14px] font-bold">Consumo</h3>
            <p className="text-[12.5px] text-muted-foreground">
              Promedio <b className="text-foreground">{prom} m³</b> ·{" "}
              <span className={delta > 15 ? "font-semibold text-[#9a3412]" : ""}>
                {mes(ultimo.periodo).toLowerCase()} {delta >= 0 ? "+" : ""}
                {delta}%
              </span>
            </p>
          </div>
          <div className="relative mt-3 h-[160px] rounded-xl border bg-[#fbfaff] px-3 pt-4 pb-2">
            <div className="pointer-events-none absolute inset-x-3 border-t border-dashed border-[#9a94b8]" style={{ bottom: `${28 + (prom / max) * 96}px` }}>
              <span className="absolute -top-[15px] left-0 rounded bg-[#fbfaff] px-1 text-[10.5px] text-muted-foreground">prom.</span>
            </div>
            <div className="flex h-full items-end gap-2">
              {consumo.map((c, i) => {
                const actual = i === consumo.length - 1;
                return (
                  <div key={c.periodo} className="flex h-full flex-1 flex-col items-center justify-end" title={`${formatearPeriodo(c.periodo)}: ${c.m3} m³`}>
                    <span className={cn("mb-1 text-[11px] font-semibold", actual ? "text-primary" : "text-muted-foreground")}>{c.m3}</span>
                    <span className={cn("w-full max-w-7 rounded-t-md", actual ? "bg-primary" : "bg-[#c9bffb]")} style={{ height: `${(c.m3 / max) * 96}px` }} />
                    <span className="mt-1.5 h-[14px] text-[11px] leading-none text-muted-foreground">{mes(c.periodo).slice(0, 3)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <div className="mt-5">
        <div role="tablist" className="flex h-9 gap-1 rounded-lg bg-muted p-1">
          {(
            [
              ["boletas", "Boletas"],
              ["pagos", "Pagos"],
              ["solicitudes", "Solicitudes"],
              ["datos", "Datos"],
            ] as const
          ).map(([id, texto]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={pestana === id}
              onClick={() => setPestana(id)}
              className={cn("flex-1 rounded-md text-[13px] font-medium", pestana === id ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              {texto}
            </button>
          ))}
        </div>

        {pestana === "boletas" &&
          (ficha.boletas.length === 0 ? (
            <Vacio texto="Sin boletas" />
          ) : (
            <ul className="mt-2 divide-y">
              {ficha.boletas.map((b) => (
                <li key={b.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid size-8 place-items-center rounded-lg bg-muted text-muted-foreground">
                    <Receipt className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold">{formatearPeriodo(b.periodo)}</p>
                    <p className="text-[12px] text-muted-foreground">{[varios ? b.arranque : null, b.m3 !== null ? `${b.m3} m³` : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[13.5px] font-semibold tabular-nums">{clp(b.total)}</p>
                    <span
                      className={cn(
                        "rounded px-1.5 text-[10.5px] font-bold",
                        b.saldo === 0 ? "bg-[#e3f9ee] text-[#0b7a46]" : b.vencida ? "bg-[#fdecef] text-[#b3122e]" : "bg-[#fff1d6] text-[#8a5a00]"
                      )}
                    >
                      {b.saldo === 0 ? "Pagada" : b.vencida ? "Vencida" : "Pendiente"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ))}

        {pestana === "pagos" &&
          (ficha.pagos.length === 0 ? (
            <Vacio texto="Sin pagos" />
          ) : (
            <ul className="mt-2 divide-y">
              {ficha.pagos.map((p) => (
                <li key={p.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid size-8 place-items-center rounded-lg bg-[#e3f9ee] text-[#0b7a46]">
                    <Wallet className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold">{p.medio}</p>
                    <p className="truncate text-[12px] text-muted-foreground">
                      {p.que} · {diaCorto.format(new Date(p.fecha))}
                    </p>
                  </div>
                  <p className="text-[13.5px] font-semibold tabular-nums">{clp(p.monto)}</p>
                </li>
              ))}
            </ul>
          ))}

        {pestana === "solicitudes" &&
          (ficha.solicitudes.length === 0 ? (
            <Vacio texto="Sin solicitudes" />
          ) : (
            <ul className="mt-2 divide-y">
              {ficha.solicitudes.map((o) => (
                <li key={o.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid size-8 place-items-center rounded-lg bg-[#efeafe] text-primary">
                    <ClipboardList className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold">{o.tipo}</p>
                    <p className="truncate text-[12px] text-muted-foreground">{[diaCorto.format(new Date(o.fecha)), varios ? o.arranque : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  <span className="rounded bg-muted px-1.5 text-[10.5px] font-bold">{o.estado}</span>
                </li>
              ))}
            </ul>
          ))}

        {pestana === "datos" && (
          <dl className="mt-2 divide-y text-[13.5px]">
            {[
              { i: MapPin, l: "Dirección", v: s.direccion || "Falta registrarla", falta: !s.direccion },
              { i: Phone, l: "Teléfono", v: s.telefono ? formatearTelefono(s.telefono) : "Falta registrarlo", falta: !s.telefono },
              { i: Droplets, l: "Tarifa", v: s.uso === "COMERCIAL" ? "Comercial" : "Residencial" },
              { i: Gauge, l: "Medidor", v: s.medidor || "—" },
              { i: Mail, l: "Portal", v: s.conCuenta ? "Tiene cuenta" : "Sin cuenta" },
            ].map(({ i: I, l, v, falta }) => (
              <div key={l} className="flex items-center gap-3 py-2.5">
                <I className="size-4 text-muted-foreground" />
                <dt className="w-24 text-muted-foreground">{l}</dt>
                <dd className={cn("min-w-0 font-medium", falta && "text-[#8a5a00]")}>{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{texto}</p>;
}
