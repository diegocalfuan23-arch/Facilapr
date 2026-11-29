"use client";

import { useState, useTransition } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { agregarRegistro, guardarFicha, quitarRegistro } from "@/app/panel/tarifa/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FICHA, SECCIONES, type Campo, type Ficha, type Registro, type Seccion } from "@/lib/informe-comun";

const TARJETA = "gap-4 rounded-2xl border-0 p-4 shadow-[0_8px_24px_rgba(58,12,227,0.08)] sm:p-6";
const SELECTOR = "h-9 rounded-md border border-input bg-background px-2 text-sm";
const dia = (iso: string) => iso.split("-").reverse().join("-");

function Entrada({ campo, valor, alCambiar, prefijo }: { campo: Campo; valor: string; alCambiar: (v: string) => void; prefijo: string }) {
  const id = `${prefijo}-${campo.id}`;
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{campo.etiqueta}</Label>
      {campo.tipo === "opcion" ? (
        <select id={id} value={valor} onChange={(e) => alCambiar(e.target.value)} className={SELECTOR}>
          <option value="">Elige…</option>
          {campo.opciones!.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <Input
          id={id}
          type={campo.tipo === "fecha" ? "date" : "text"}
          inputMode={campo.tipo === "entero" ? "numeric" : campo.tipo === "decimal" ? "decimal" : undefined}
          maxLength={80}
          autoComplete="off"
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
        />
      )}
    </div>
  );
}

/** Lo que el informe necesita y no sale de otros módulos. */
export function TarifaInforme({ ficha, registros, hoy }: { ficha: Ficha; registros: Registro[]; hoy: string }) {
  const [datos, setDatos] = useState<Ficha>(ficha);
  const [guardando, guardarCon] = useTransition();
  const [seccion, setSeccion] = useState<Seccion>("INTERRUPCION");
  const [fecha, setFecha] = useState(hoy);
  const [valores, setValores] = useState<Record<string, string>>({});
  const [agregando, agregarCon] = useTransition();
  const [quitando, quitarCon] = useTransition();

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    guardarCon(async () => {
      const r = await guardarFicha(datos);
      if (r.ok) toast.success("Guardado");
      else toast.error(r.error);
    });
  };

  const agregar = (e: React.FormEvent) => {
    e.preventDefault();
    agregarCon(async () => {
      const r = await agregarRegistro(seccion, fecha, valores);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setValores({});
      toast.success("Agregado");
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <Card className={TARJETA}>
        <h2 className="text-base font-semibold">Operador y directiva</h2>
        <form onSubmit={guardar} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {FICHA.map((c) => (
              <Entrada key={c.id} prefijo="ficha" campo={c} valor={datos[c.id] ?? ""} alCambiar={(v) => setDatos((d) => ({ ...d, [c.id]: v }))} />
            ))}
          </div>
          <Button type="submit" disabled={guardando} className="self-start">
            {guardando && <Loader2 className="animate-spin" />}
            Guardar
          </Button>
        </form>
      </Card>

      <Card className={TARJETA}>
        <h2 className="text-base font-semibold">Registros</h2>
        <form onSubmit={agregar} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="seccion">Qué</Label>
              <select
                id="seccion"
                value={seccion}
                onChange={(e) => {
                  setSeccion(e.target.value as Seccion);
                  setValores({});
                }}
                className={SELECTOR}
              >
                {(Object.keys(SECCIONES) as Seccion[]).map((s) => (
                  <option key={s} value={s}>
                    {SECCIONES[s].nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="fecha">Fecha</Label>
              <Input id="fecha" type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
            </div>
            {SECCIONES[seccion].campos.map((c) => (
              <Entrada key={`${seccion}-${c.id}`} prefijo="registro" campo={c} valor={valores[c.id] ?? ""} alCambiar={(v) => setValores((x) => ({ ...x, [c.id]: v }))} />
            ))}
          </div>
          <Button type="submit" disabled={agregando} className="self-start">
            {agregando ? <Loader2 className="animate-spin" /> : <Plus />}
            Agregar
          </Button>
        </form>
        {registros.length > 0 && (
          <ul className="divide-y divide-[#F0EEF6]">
            {registros.map((r) => (
              <li key={r.id} className="flex items-center gap-4 py-2 text-sm">
                <span className="w-24 shrink-0 tabular-nums">{dia(r.fecha)}</span>
                <span className="min-w-0 flex-1 truncate">
                  <b>{SECCIONES[r.seccion].nombre}</b> ·{" "}
                  {SECCIONES[r.seccion].campos
                    .filter((c) => r.datos[c.id] !== undefined)
                    .map((c) => (c.tipo === "fecha" ? dia(String(r.datos[c.id])) : r.datos[c.id].toLocaleString("es-CL")))
                    .join(" · ")}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Quitar el registro del ${dia(r.fecha)}`}
                  disabled={quitando}
                  onClick={() =>
                    quitarCon(async () => {
                      const x = await quitarRegistro(r.id);
                      if (x.ok) toast.success("Quitado");
                      else toast.error(x.error);
                    })
                  }
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
