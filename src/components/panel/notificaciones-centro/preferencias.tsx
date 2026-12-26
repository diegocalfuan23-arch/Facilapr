"use client";

import { useState } from "react";
import { BellRing, Loader2, Mail, Moon, Volume2, type LucideIcon } from "lucide-react";
import { CAT } from "@/components/panel/notificaciones-centro/categorias";
import { useGuardarPreferencias } from "@/components/panel/use-campana";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { HORAS, HORAS_RESUMEN, type Canal, type Categoria, type PreferenciasAvisos } from "@/lib/avisos-comun";
import { cn } from "@/lib/utils";

type Props = { categorias: Categoria[]; valor: PreferenciasAvisos; correo: string };

export function PreferenciasHoja({ abierta, alCambiar, ...props }: Props & { abierta: boolean; alCambiar: (v: boolean) => void }) {
  return (
    <Sheet open={abierta} onOpenChange={alCambiar}>
      <SheetContent className="gap-0 bg-white p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[460px]">
        <Formulario {...props} alCerrar={() => alCambiar(false)} />
      </SheetContent>
    </Sheet>
  );
}

/** Se monta al abrir la hoja, así que siempre parte de lo guardado. */
function Formulario({ categorias, valor, correo, alCerrar }: Props & { alCerrar: () => void }) {
  const [inicial] = useState(valor);
  const [p, setP] = useState(valor);
  const guardar = useGuardarPreferencias();

  const cambiado = JSON.stringify(p) !== JSON.stringify(inicial);
  const poner = <K extends keyof PreferenciasAvisos>(k: K, v: PreferenciasAvisos[K]) => setP((x) => ({ ...x, [k]: v }));
  const ponerTipos = (cuales: Categoria[], canal: Canal, v: boolean) =>
    setP((x) => ({ ...x, tipos: { ...x.tipos, ...Object.fromEntries(cuales.map((c) => [c, { ...x.tipos[c], [canal]: v }])) } }));
  const todos = (canal: Canal) => categorias.every((c) => p.tipos[c][canal]);

  return (
    <>
      <SheetHeader className="border-b border-[#f0eef8] px-6 pt-6 pb-5">
        <SheetTitle className="text-[19px] font-bold text-[#1f1d33]">Preferencias de avisos</SheetTitle>
        <SheetDescription className="text-[13.5px]">Elige qué te llega y por dónde.</SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <section>
          <div className="grid grid-cols-[minmax(0,1fr)_64px_64px] items-end gap-2 pr-2 pb-2">
            <h3 className="text-[12.5px] font-semibold text-[#6f6b8f]">Tipo de aviso</h3>
            <CabeceraCanal icono={BellRing} texto="Panel" todos={todos("panel")} alCambiar={(v) => ponerTipos(categorias, "panel", v)} />
            <CabeceraCanal icono={Mail} texto="Correo" todos={todos("correo")} alCambiar={(v) => ponerTipos(categorias, "correo", v)} />
          </div>
          <ul className="divide-y divide-[#f2f0f9] rounded-2xl border border-[#efedf8]">
            {categorias.map((c) => {
              const C = CAT[c];
              return (
                <li key={c} className="grid grid-cols-[minmax(0,1fr)_64px_64px] items-center gap-2 py-2.5 pr-2 pl-3">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span className={cn("grid size-7 flex-none place-items-center rounded-lg", C.tono)}>
                      <C.icono className="size-[15px]" />
                    </span>
                    <span className="truncate text-[13.5px] font-semibold text-[#2a2745]">{C.texto}</span>
                  </span>
                  <span className="grid place-items-center">
                    <Switch checked={p.tipos[c].panel} onCheckedChange={(v) => ponerTipos([c], "panel", v)} aria-label={`${C.texto} en el panel`} />
                  </span>
                  <span className="grid place-items-center">
                    <Switch checked={p.tipos[c].correo} onCheckedChange={(v) => ponerTipos([c], "correo", v)} aria-label={`${C.texto} por correo`} />
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 truncate text-[12.5px] text-[#8f8bab]">
            Correos a <b className="font-semibold text-[#5f5a85]">{correo}</b>
          </p>
        </section>

        <hr className="my-5 border-[#f0eef8]" />

        <section className="grid gap-1">
          <Ajuste icono={Mail} id="pr-resumen" titulo="Resumen diario" sub="Un correo con lo pendiente" activo={p.resumen} alCambiar={(v) => poner("resumen", v)}>
            {p.resumen && <Hora etiqueta="Hora del resumen" horas={HORAS_RESUMEN} valor={p.resumenHora} alCambiar={(v) => poner("resumenHora", v)} />}
          </Ajuste>
          <Ajuste icono={Moon} id="pr-silencio" titulo="Horario silencioso" sub="Sin correos ni sonido" activo={p.silencio} alCambiar={(v) => poner("silencio", v)}>
            {p.silencio && (
              <div className="flex items-center gap-2">
                <Hora etiqueta="Desde" horas={HORAS} valor={p.desde} alCambiar={(v) => poner("desde", v)} />
                <span className="text-[12.5px] text-[#8f8bab]">a</span>
                <Hora etiqueta="Hasta" horas={HORAS} valor={p.hasta} alCambiar={(v) => poner("hasta", v)} />
              </div>
            )}
          </Ajuste>
          <Ajuste icono={Volume2} id="pr-sonido" titulo="Sonido en el panel" sub="Al llegar un aviso nuevo" activo={p.sonido} alCambiar={(v) => poner("sonido", v)} />
        </section>
      </div>

      <SheetFooter className="flex-row justify-end gap-2 border-t border-[#f0eef8] px-6 py-4">
        <Button variant="outline" className="h-9 rounded-xl px-4 text-[13px] font-semibold" onClick={alCerrar}>
          Cancelar
        </Button>
        <Button disabled={!cambiado || guardar.isPending} className="h-9 rounded-xl px-4 text-[13px] font-semibold" onClick={() => guardar.mutate(p, { onSuccess: alCerrar })}>
          {guardar.isPending && <Loader2 className="animate-spin" />}
          Guardar cambios
        </Button>
      </SheetFooter>
    </>
  );
}

function CabeceraCanal({ icono: Icono, texto, todos, alCambiar }: { icono: LucideIcon; texto: string; todos: boolean; alCambiar: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => alCambiar(!todos)}
      title={todos ? `Apagar todos: ${texto}` : `Encender todos: ${texto}`}
      className="flex flex-col items-center gap-1 rounded-lg py-1 text-[11.5px] font-semibold text-[#6f6b8f] outline-none transition-colors hover:text-primary focus-visible:text-primary"
    >
      <Icono className="size-4" />
      {texto}
    </button>
  );
}

function Ajuste({ icono: Icono, id, titulo, sub, activo, alCambiar, children }: { icono: LucideIcon; id: string; titulo: string; sub: string; activo: boolean; alCambiar: (v: boolean) => void; children?: React.ReactNode }) {
  return (
    <div className={cn("rounded-2xl px-3 py-3 transition-colors", activo && children && "bg-[#faf9ff]")}>
      <div className="flex items-center gap-3">
        <span className="grid size-9 flex-none place-items-center rounded-xl bg-[#f3f1fb] text-[#5f5a85]">
          <Icono className="size-[17px]" />
        </span>
        <Label htmlFor={id} className="min-w-0 flex-1 cursor-pointer flex-col items-start gap-0">
          <span className="block text-[14px] leading-snug font-semibold text-[#2a2745]">{titulo}</span>
          <span className="mt-0.5 block text-[12.5px] leading-snug font-normal text-[#8f8bab]">{sub}</span>
        </Label>
        <Switch id={id} checked={activo} onCheckedChange={alCambiar} />
      </div>
      {children && <div className="mt-3 animate-in pl-12 fade-in slide-in-from-top-1">{children}</div>}
    </div>
  );
}

function Hora({ etiqueta, horas, valor, alCambiar }: { etiqueta: string; horas: string[]; valor: string; alCambiar: (v: string) => void }) {
  return (
    <Select value={valor} onValueChange={(v) => v && alCambiar(v)}>
      <SelectTrigger aria-label={etiqueta} className="w-[104px] rounded-xl bg-white text-[13.5px] tabular-nums data-[size=default]:h-9">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-64" alignItemWithTrigger={false}>
        {horas.map((h) => (
          <SelectItem key={h} value={h} className="tabular-nums">
            {h}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
