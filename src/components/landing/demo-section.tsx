"use client";

import type React from "react";
import { useActionState, useEffect, useRef, useState } from "react";

import { Check, CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";

import { requestDemo } from "@/components/landing/demo-action";
import { DEMO_ROLES, type DemoField, type DemoState } from "@/components/landing/datos/demo-schema";

import { Button } from "@/components/landing/ui/button";
import { Badge } from "@/components/landing/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/landing/ui/card";
import { Input } from "@/components/landing/ui/input";
import { Label } from "@/components/landing/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/landing/ui/select";
import { Textarea } from "@/components/landing/ui/textarea";
import { WHATSAPP_URL } from "@/components/landing/datos/content";
import { cn } from "@/lib/utils";
import { useSocios } from "./socios-context";

const NEXT = [
  [
    "Te escribimos por WhatsApp",
    "Dentro de 1 día hábil, para coordinar la hora.",
  ],
  ["Demo de 30 minutos", "Por videollamada, con un comité de tu tamaño."],
  ["Si les sirve, partimos", "Registramos el comité y cargamos tu padrón."],
];

const GUARANTEES = [
  "Sin costo de instalación",
  "Sin permanencia",
  "Los datos son del comité",
];

const THUMB =
  "h-[150px] gap-0 overflow-hidden rounded-[14px] border-0 py-0 shadow-[0_18px_36px_-20px_rgb(0_0_0/0.6)]";
const CAPTION = "mt-2 text-[13px] font-semibold text-[#d9d3ff]";

export function DemoSection() {
  const { socios } = useSocios();
  const [sociosField, setSociosField] = useState(String(socios));
  const [state, action, pending] = useActionState<DemoState, FormData>(
    requestDemo,
    { status: "idle" },
  );
  const formRef = useRef<HTMLFormElement>(null);
  const [origen, setOrigen] = useState("");
  useEffect(() => setOrigen(document.referrer), []);
  const err = (f: DemoField) =>
    state.status === "error" ? state.fields?.[f] : undefined;
  const val = (f: string) =>
    state.status === "error" ? state.values?.[f] : undefined;

  // La calculadora de precios rellena la cantidad de socios
  useEffect(() => {
    setSociosField(socios >= 1500 ? "1500+" : String(socios));
  }, [socios]);

  // Al enviar bien, limpia el formulario y lleva el foco al mensaje de éxito
  useEffect(() => {
    if (state.status !== "ok") return;
    formRef.current?.reset();
    document.getElementById("d-ok")?.focus();
    // Para medir la conversión en Tag Manager: solo el aviso, sin ningún dato de quien escribió.
    const w = window as unknown as { dataLayer?: unknown[] };
    w.dataLayer = w.dataLayer ?? [];
    w.dataLayer.push({ event: "solicitud_demo" });
  }, [state]);

  return (
    <section
      id="demo"
      className="relative overflow-hidden py-[clamp(72px,10vw,120px)] text-white [background:radial-gradient(60%_70%_at_15%_20%,rgb(94_240_180/0.16),transparent_60%),radial-gradient(50%_60%_at_90%_90%,rgb(255_255_255/0.12),transparent_60%),linear-gradient(160deg,#4a22ff,var(--brand)_45%,var(--deep))]"
    >
      <div className="wrap grid grid-cols-2 items-center gap-14 max-[860px]:grid-cols-1 max-[860px]:gap-8">
        <div>
          {" "}
          <h2
            data-rv
            className="max-w-[13em] text-[clamp(34px,4.2vw,54px)] leading-[1.04] tracking-[-0.04em]"
          >
            Te mostramos Facilapr con los datos de tu comité
          </h2>{" "}
          <p
            className="mt-3.5 max-w-[28em] text-lg text-[#d9d3ff]"
            data-rv
            style={{ "--rd": "1" } as React.CSSProperties}
          >
            Sin costo y sin compromiso. Te responde Diego, no un formulario
            automático.
          </p>{" "}
          <ol
            data-rv
            style={{ "--rd": "2" } as React.CSSProperties}
            className="mt-7 grid gap-3.5"
          >
            {NEXT.map(([title, text], i) => (
              <li
                key={title}
                className="grid grid-cols-[34px_1fr] items-start gap-x-3.5"
              >
                <span className="text-brand row-span-2 grid size-[34px] place-items-center rounded-full bg-white text-[15px] font-extrabold">
                  {i + 1}
                </span>
                <b className="text-[17px] text-white">{title}</b>
                <span className="text-[15px] text-[#cfc8ff]">{text}</span>
              </li>
            ))}
          </ol>
          <div
            data-rv
            style={{ "--rd": "3" } as React.CSSProperties}
            className="mt-[30px] max-[860px]:hidden"
          >
            <b className="mb-3 block text-[15px] text-[#cfc8ff]">
              En la demo verás
            </b>
            <div className="grid max-w-[520px] grid-cols-[.8fr_1.5fr_1fr] gap-3">
              <figure className="m-0">
                <Card className={THUMB}>
                  <img
                    src="/landing/img/mt-labor-1.webp"
                    alt=""
                    loading="lazy"
                    width="390"
                    height="830"
                    className="size-full object-cover object-top"
                  />
                </Card>
                <figcaption className={CAPTION}>Modo terreno</figcaption>
              </figure>
              <figure className="m-0">
                <Card className={THUMB}>
                  <img
                    src="/landing/img/resumen.webp"
                    alt=""
                    loading="lazy"
                    width="1580"
                    height="560"
                    className="size-full object-cover object-[left_top]"
                  />
                </Card>
                <figcaption className={CAPTION}>Panel del comité</figcaption>
              </figure>
              <figure className="m-0">
                <Card className={cn(THUMB, "justify-center p-3")}>
                  <div className="text-foreground w-full">
                    <small className="text-muted-foreground block text-[10.5px]">
                      Boleta N.º 1.204
                    </small>
                    <b className="text-brand mt-1 mb-2 block text-2xl tracking-[-0.04em]">
                      $8.400
                    </b>
                    <span
                      aria-hidden="true"
                      className="block h-[30px] rounded-[3px] bg-[repeating-linear-gradient(90deg,#14123a_0_2px,transparent_2px_4px,#14123a_4px_5px,transparent_5px_8px)] opacity-80"
                    />
                    <Badge className="mt-2 rounded-full bg-[#dff5e8] px-2 py-[3px] text-[10.5px] font-bold text-[#0b7a46]">
                      <Check strokeWidth={3} /> Aceptada por el SII
                    </Badge>
                  </div>
                </Card>
                <figcaption className={CAPTION}>Boleta SII</figcaption>
              </figure>
            </div>
          </div>
          <ul
            data-rv
            style={{ "--rd": "4" } as React.CSSProperties}
            className="mt-[22px] flex flex-wrap gap-2"
          >
            {GUARANTEES.map((g) => (
              <li key={g}>
                <Badge className="gap-[7px] rounded-full bg-white/12 px-[13px] py-[7px] text-sm font-semibold text-white max-[860px]:px-[11px] max-[860px]:py-1.5 max-[860px]:text-[13px]">
                  <span className="bg-mint text-deep grid size-4 place-items-center rounded-full">
                    <Check className="size-2.5" strokeWidth={3.5} />
                  </span>
                  {g}
                </Badge>
              </li>
            ))}
          </ul>
          <p className="mt-[18px] text-[14.5px] text-[#cfc8ff] [&_a]:font-semibold [&_a]:text-white">
            ¿Prefieres escribir directo?{" "}
            <a href={WHATSAPP_URL}>WhatsApp +56 9 4250 6724</a> ·{" "}
            <a href="mailto:contacto@facilapr.cl">contacto@facilapr.cl</a>
          </p>{" "}
        </div>
        <Card
          data-rv
          style={{ "--rd": "1" } as React.CSSProperties}
          className="text-card-foreground shadow-lp-2xl"
        >
          <CardHeader>
            <CardTitle className="text-2xl tracking-tight">
              Pide tu demo
            </CardTitle>
            <CardDescription>
              Son 6 datos. Te escribimos dentro de 1 día hábil.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {state.status === "ok" ? (
              <div
                id="d-ok"
                tabIndex={-1}
                role="status"
                className="grid justify-items-center gap-3 rounded-xl bg-[#e7f8ef] px-6 py-10 text-center outline-none"
              >
                <CircleCheck className="text-ok size-10" />
                <p className="text-lg font-bold">Recibimos tu solicitud</p>
                <p className="text-muted-foreground max-w-[26em] text-sm">
                  Te escribiremos dentro de 1 día hábil para coordinar la demo.
                </p>
              </div>
            ) : (
              <form
                id="f"
                ref={formRef}
                action={action}
                noValidate
                aria-busy={pending}
                className="grid gap-4 sm:grid-cols-2"
              >
                {/* Campo trampa para bots */}
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="hidden"
                />
                <input type="hidden" name="origenCliente" value={origen} />
                <Field id="d-n" label="Nombre" error={err("nombre")}>
                  <Input
                    id="d-n"
                    name="nombre"
                    autoComplete="name"
                    placeholder="Tu nombre"
                    defaultValue={val("nombre")}
                    required
                    {...aria("d-n", err("nombre"))}
                  />
                </Field>
                <Field id="d-r" label="Cargo" error={err("cargo")}>
                  <Select
                    name="cargo"
                    defaultValue={val("cargo") || DEMO_ROLES[0]}
                  >
                    <SelectTrigger
                      id="d-r"
                      className="w-full"
                      {...aria("d-r", err("cargo"))}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DEMO_ROLES.map((r) => (
                        <SelectItem key={r} value={r}>
                          {r}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field
                  id="d-c"
                  label="Comité APR o SSR"
                  error={err("comite")}
                  className="sm:col-span-2"
                >
                  <Input
                    id="d-c"
                    name="comite"
                    placeholder="Ej.: Comité APR Santa Elena"
                    defaultValue={val("comite")}
                    required
                    {...aria("d-c", err("comite"))}
                  />
                </Field>
                <Field id="d-e" label="Correo" error={err("correo")}>
                  <Input
                    id="d-e"
                    name="correo"
                    type="email"
                    autoComplete="email"
                    placeholder="nombre@correo.cl"
                    defaultValue={val("correo")}
                    required
                    {...aria("d-e", err("correo"))}
                  />
                </Field>
                <Field id="d-t" label="Teléfono" error={err("telefono")}>
                  <Input
                    id="d-t"
                    name="telefono"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+56 9 …"
                    defaultValue={val("telefono")}
                    required
                    {...aria("d-t", err("telefono"))}
                  />
                </Field>
                <Field
                  id="d-s"
                  label="Cantidad de socios"
                  error={err("socios")}
                  className="sm:col-span-2"
                >
                  <Input
                    id="d-s"
                    name="socios"
                    inputMode="numeric"
                    placeholder="150"
                    value={sociosField}
                    onChange={(e) => setSociosField(e.target.value)}
                    {...aria("d-s", err("socios"))}
                  />
                </Field>
                <Field
                  id="d-m"
                  label={
                    <>
                      Mensaje{" "}
                      <span className="text-muted-foreground font-normal">
                        (opcional)
                      </span>
                    </>
                  }
                  error={err("mensaje")}
                  className="sm:col-span-2"
                >
                  <Textarea
                    id="d-m"
                    name="mensaje"
                    placeholder="Cuéntanos cómo llevan hoy las boletas y los pagos"
                    defaultValue={val("mensaje")}
                    {...aria("d-m", err("mensaje"))}
                  />
                </Field>
                {state.status === "error" && (
                  <p
                    role="alert"
                    className="text-destructive flex items-start gap-2 text-sm font-medium sm:col-span-2"
                  >
                    <CircleAlert className="mt-px size-4 shrink-0" />
                    <span>
                      {state.message}{" "}
                      {!state.fields && (
                        <a
                          href={WHATSAPP_URL}
                          target="_blank"
                          rel="noopener"
                          className="font-semibold"
                        >
                          Abrir WhatsApp
                        </a>
                      )}
                    </span>
                  </p>
                )}
                <Button
                  type="submit"
                  size="lg"
                  disabled={pending}
                  className="sm:col-span-2"
                >
                  {pending && <LoaderCircle className="animate-spin" />}
                  {pending ? "Enviando…" : "Pedir una demo"}
                </Button>
              </form>
            )}
          </CardContent>
          <CardFooter className="justify-center">
            <p className="text-muted-foreground text-xs">
              Usamos tus datos solo para contactarte por esta solicitud.
            </p>
          </CardFooter>
        </Card>
      </div>
    </section>
  );
}

const aria = (id: string, error?: string) => ({
  "aria-invalid": error ? true : undefined,
  "aria-describedby": error ? `${id}-err` : undefined,
});

function Field({
  id,
  label,
  error,
  className,
  children,
}: {
  id: string;
  label: React.ReactNode;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid content-start gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-err`} className="text-destructive text-xs font-medium">
          {error}
        </p>
      )}
    </div>
  );
}
