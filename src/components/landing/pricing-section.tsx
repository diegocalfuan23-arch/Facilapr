"use client";

import { Check, X } from "lucide-react";
import { useEffect, useRef } from "react";

import { Badge } from "@/components/landing/ui/badge";
import { Button } from "@/components/landing/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/landing/ui/card";
import { Separator } from "@/components/landing/ui/separator";
import { Slider } from "@/components/landing/ui/slider";
import { PLANS, planFor } from "@/components/landing/datos/plans";
import { cn } from "@/lib/utils";
import { formatSocios, useSocios } from "./socios-context";
import { useReducedMotion } from "./use-reduced-motion";

const EASE = "cubic-bezier(.2,.8,.2,1)";
const MIN = 20;
const MAX = 1500;
const PRESET: Record<string, number> = {
  Pequeño: 150,
  Estándar: 500,
  Grande: 1000,
};

export function PricingSection() {
  const { socios, setSocios } = useSocios();
  const plan = planFor(socios);
  const reduced = useReducedMotion();
  const planRef = useRef<HTMLDivElement>(null);
  const priceRef = useRef<HTMLSpanElement>(null);
  const lastPlan = useRef(plan.name);

  // Pequeño salto de la tarjeta cuando cambia de plan
  useEffect(() => {
    if (lastPlan.current === plan.name) return;
    lastPlan.current = plan.name;
    if (!reduced)
      planRef.current?.animate(
        [{ transform: "translateY(8px) scale(.98)" }, { transform: "none" }],
        {
          duration: 420,
          easing: EASE,
        },
      );
  }, [plan.name, reduced]);

  // Pulso del precio al soltar la barra
  const onCommit = () => {
    if (!reduced)
      priceRef.current?.animate(
        [
          { transform: "scale(.92)", opacity: 0.4 },
          { transform: "none", opacity: 1 },
        ],
        {
          duration: 350,
          easing: EASE,
        },
      );
  };

  return (
    <section
      id="precios"
      className="relative overflow-hidden py-[clamp(64px,9vw,120px)] [background:radial-gradient(45%_55%_at_85%_55%,rgb(54_7_243/0.12),transparent_70%),radial-gradient(35%_45%_at_10%_90%,rgb(94_240_180/0.18),transparent_70%),var(--lav)]"
    >
      <div className="wrap">
        <h2 data-rv>Precios del software para APR según tus socios</h2>

        <div className="mt-10 grid items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                ¿Cuántos socios tiene tu comité?
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-center gap-6">
              <div className="flex items-baseline gap-2">
                <span className="text-primary text-6xl font-bold tracking-tight tabular-nums">
                  {formatSocios(socios)}
                </span>
                <span className="text-muted-foreground">socios</span>
              </div>
              <Slider
                aria-label="Cantidad de socios"
                min={MIN}
                max={MAX}
                step={10}
                value={[socios]}
                onValueChange={([v]) => setSocios(v)}
                onValueCommit={onCommit}
              />
              <div
                className="text-muted-foreground -mt-3 flex justify-between text-xs"
                aria-hidden="true"
              >
                <span>{MIN}</span>
                <span>1.500+</span>
              </div>
              <div className="grid gap-2" role="list" aria-label="Planes">
                {PLANS.map((p) => {
                  const active = p.name === plan.name;
                  return (
                    <button
                      key={p.name}
                      type="button"
                      role="listitem"
                      aria-current={active || undefined}
                      onClick={() => {
                        const v = PRESET[p.name] ?? 150;
                        setSocios(v);
                        onCommit();
                      }}
                      className={cn(
                        "flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors",
                        active
                          ? "border-primary bg-primary/5 text-foreground"
                          : "hover:bg-accent text-muted-foreground",
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            "grid size-4 place-items-center rounded-full border",
                            active
                              ? "border-primary bg-primary"
                              : "border-input",
                          )}
                        >
                          {active && (
                            <span className="size-1.5 rounded-full bg-white" />
                          )}
                        </span>
                        <span
                          className={cn(
                            "font-semibold",
                            active && "text-foreground",
                          )}
                        >
                          {p.name}
                        </span>
                        <span className="text-xs">{p.fits.toLowerCase()}</span>
                      </span>
                      <span
                        className={cn(
                          "font-semibold",
                          active && "text-primary",
                        )}
                      >
                        {p.uf}
                      </span>
                    </button>
                  );
                })}
              </div>
            </CardContent>
            <CardFooter>
              <p className="text-muted-foreground text-sm">
                Sin permanencia pagando por mes. Plan anual: 1 mes gratis.
              </p>
            </CardFooter>
          </Card>

          <Card
            ref={planRef}
            className="ring-primary ring-2"
            aria-live="polite"
          >
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <CardTitle className="text-2xl">{plan.name}</CardTitle>
                <Badge variant="secondary">{plan.fits}</Badge>
              </div>
              <div className="mt-3 flex items-baseline gap-1">
                <span
                  ref={priceRef}
                  className="inline-block origin-left text-5xl font-bold tracking-tight"
                >
                  {plan.uf}
                </span>
                <span className="text-muted-foreground">/mes</span>
              </div>
              <CardDescription>{plan.clp}</CardDescription>
            </CardHeader>
            <Separator />
            <CardContent>
              <ul className="grid gap-3 text-sm sm:grid-cols-2">
                {plan.features.map((f) => (
                  <li
                    key={f.text}
                    className={`flex gap-2 ${f.included ? "" : "text-muted-foreground line-through"}`}
                  >
                    {f.included ? (
                      <Check className="text-primary mt-0.5 size-4 shrink-0" />
                    ) : (
                      <X className="mt-0.5 size-4 shrink-0" />
                    )}
                    <span>
                      {f.text}
                      {f.certifying && (
                        <Badge
                          variant="outline"
                          className="bg-cert-bg text-cert ml-2 rounded-full border-transparent font-bold"
                        >
                          En certificación
                        </Badge>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
            <CardFooter className="flex-col items-stretch gap-3">
              <Button size="lg" asChild>
                <a href="#demo" className="no-underline">
                  {plan.cta}
                </a>
              </Button>
              <p className="text-muted-foreground text-center text-xs">
                Pesos aproximados, según la UF del mes. Se aplican límites al
                uso de la IA.
              </p>
            </CardFooter>
          </Card>
        </div>
      </div>
    </section>
  );
}
