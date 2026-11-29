"use client";

import { useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { agregarRegistro, consultarDatosInforme, guardarFicha, quitarRegistro } from "@/app/panel/rendiciones/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FICHA, SECCIONES, type Campo, type Ficha, type Registro, type Seccion } from "@/lib/informe-comun";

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

const CLAVE = ["datos-informe"];

/** El botón «Datos del informe» y su ventana: lo que el PDF necesita y no sale de otros módulos. */
export function RendicionesDatos({ hoy }: { hoy: string }) {
  const [abierta, setAbierta] = useState(false);
  const { data, isError } = useQuery({ queryKey: CLAVE, queryFn: () => consultarDatosInforme(), enabled: abierta });

  return (
    <>
      <Button
        type="button"
        variant="outline"
        aria-label="Datos del informe"
        onClick={() => setAbierta(true)}
        className="h-10 shrink-0 rounded-lg border-[#E4E1F0] bg-white px-3 font-semibold"
      >
        <ClipboardList className="size-4" />
        <span className="hidden xl:inline">Datos del informe</span>
      </Button>
      <Dialog open={abierta} onOpenChange={setAbierta}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>Datos del informe</DialogTitle>
          </DialogHeader>
          {data ? (
            <Contenido ficha={data.ficha} registros={data.registros} hoy={hoy} />
          ) : isError ? (
            <p className="text-sm text-destructive">No se pudieron cargar.</p>
          ) : (
            <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" aria-label="Cargando" />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Contenido({ ficha, registros, hoy }: { ficha: Ficha; registros: Registro[]; hoy: string }) {
  const cliente = useQueryClient();
  const recargar = () => cliente.invalidateQueries({ queryKey: CLAVE });
  const [pestana, setPestana] = useState<"ficha" | "registros">("ficha");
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
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      await recargar();
      toast.success("Guardado");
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
      await recargar();
      toast.success("Agregado");
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" className="flex gap-1 rounded-xl bg-[#F0EEF6] p-1">
        {(
          [
            ["ficha", "Operador y directiva"],
            ["registros", "Registros"],
          ] as const
        ).map(([id, texto]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={pestana === id}
            onClick={() => setPestana(id)}
            className={`h-8 flex-1 rounded-lg px-2 text-sm font-medium ${pestana === id ? "bg-white shadow-sm" : "text-[#5B5970]"}`}
          >
            {texto}
          </button>
        ))}
      </div>

      {/* Las dos quedan montadas: cambiar de pestaña no borra lo escrito. */}
      <div className={pestana === "ficha" ? "" : "hidden"}>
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
      </div>

      <div className={pestana === "registros" ? "flex flex-col gap-4" : "hidden"}>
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
                      if (!x.ok) {
                        toast.error(x.error);
                        return;
                      }
                      await recargar();
                      toast.success("Quitado");
                    })
                  }
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
