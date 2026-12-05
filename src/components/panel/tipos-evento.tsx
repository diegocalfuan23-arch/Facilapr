"use client";

import { Fragment, useState, useTransition } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import {
  crearTipoEvento,
  editarTipoEvento,
  eliminarTipoEvento,
} from "@/app/panel/calendario/actions";
import {
  FERIADO_ESTILO,
  PALETA_TIPOS,
  TIPO_OTRO,
  type TipoEvento,
} from "@/lib/calendario-comun";

/** Los círculos de color para elegir uno de la paleta. */
function Colores({
  valor,
  onElegir,
}: {
  valor: string;
  onElegir: (c: string) => void;
}) {
  return (
    <div className="flex gap-1.5">
      {PALETA_TIPOS.map((p, k) => (
        <button
          key={p.c}
          type="button"
          onClick={() => onElegir(p.c)}
          aria-label={`Color ${k + 1}`}
          aria-pressed={valor === p.c}
          className={`size-6 rounded-full transition ${valor === p.c ? "ring-2 ring-offset-2" : ""}`}
          style={{ background: p.c, ["--tw-ring-color" as string]: p.c }}
        />
      ))}
    </div>
  );
}

/** Crear un tipo: nombre y color. Devuelve la clave del tipo creado. */
export function CrearTipo({
  usados,
  onCreado,
  onCancelar,
}: {
  usados: string[];
  onCreado: (clave: string, nombre: string, color: string) => void;
  onCancelar: () => void;
}) {
  const [nombre, setNombre] = useState("");
  const [color, setColor] = useState<string>(
    () =>
      (PALETA_TIPOS.find((p) => !usados.includes(p.c)) ?? PALETA_TIPOS[0]).c,
  );
  const [error, setError] = useState("");
  const [pendiente, iniciar] = useTransition();

  const crear = () => {
    if (!nombre.trim() || pendiente) return;
    iniciar(async () => {
      const r = await crearTipoEvento(nombre.trim(), color);
      if (r.ok && r.clave) onCreado(r.clave, nombre.trim(), color);
      else if (!r.ok) setError(r.error);
    });
  };

  return (
    <div className="rounded-2xl bg-[#F7F6FB] p-3">
      <input
        autoFocus
        value={nombre}
        onChange={(e) => setNombre(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            crear();
          }
        }}
        maxLength={40}
        placeholder="Ej.: Operativo de cloración"
        aria-label="Nombre del tipo"
        className="h-10 w-full rounded-xl bg-white px-3 text-[14px] ring-1 ring-[#E7E5F0] outline-none focus:ring-[#B9ACFF]"
      />
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <Colores valor={color} onElegir={setColor} />
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onCancelar}
            className="h-8 rounded-lg px-2.5 text-[12.5px] font-medium text-[#6E6A86] hover:bg-white"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!nombre.trim() || pendiente}
            onClick={crear}
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#3A0CE3] px-3 text-[12.5px] font-semibold text-white disabled:opacity-40"
          >
            {pendiente && <Loader2 className="size-3 animate-spin" />}
            Crear
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[12.5px] text-[#A32020]">
          {error}
        </p>
      )}
    </div>
  );
}

/** El panel «Tipos de evento del comité»: renombrar, cambiar el color, eliminar y agregar. */
export function GestionTipos({
  tipos,
  uso,
  usoFeriados,
  onCambio,
}: {
  tipos: TipoEvento[];
  uso: (clave: string) => number;
  usoFeriados: number;
  onCambio: (mensaje?: string) => void;
}) {
  const [creando, setCreando] = useState(false);
  const [color, setColor] = useState<string | null>(null);
  const [, iniciar] = useTransition();

  const ejecutar = (
    accion: () => Promise<{ ok: true } | { ok: false; error: string }>,
    mensaje?: string,
  ) =>
    iniciar(async () => {
      const r = await accion();
      onCambio(r.ok ? mensaje : r.error);
    });
  const eventos = (n: number) =>
    n ? `${n} ${n === 1 ? "evento" : "eventos"}` : "";
  // Los feriados van justo después de «Otro»; si no hay «Otro», al final.
  const conOtro = tipos.some((t) => t.clave === TIPO_OTRO);
  const feriados = (
    <li className="rounded-xl ring-1 ring-[#EEEDF5]">
      <div className="flex items-center gap-2.5 px-2.5 py-2">
        <span className="grid size-8 shrink-0 place-items-center">
          <span
            className="size-3.5 rounded-full"
            style={{ background: FERIADO_ESTILO.c }}
          />
        </span>
        <span className="min-w-0 flex-1 truncate px-2 text-[14px] font-medium">
          {FERIADO_ESTILO.texto}
          <span className="ml-2 text-[12px] font-normal text-[#A9A6B8]">
            Automático
          </span>
        </span>
        <span className="shrink-0 pr-2 text-[12px] text-[#A9A6B8] tabular-nums">
          {eventos(usoFeriados)}
        </span>
      </div>
    </li>
  );

  return (
    <div className="px-6 py-5">
      <p className="text-[13.5px] leading-relaxed text-[#6E6A86]">
        Crea los tipos que usa tu comité. Aparecen al crear un evento y como
        filtro en el calendario.
      </p>
      <ul className="mt-4 space-y-1.5">
        {tipos.map((t) => (
          <Fragment key={t.clave}>
            <li className="rounded-xl ring-1 ring-[#EEEDF5]">
              <div className="flex items-center gap-2.5 px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => setColor(color === t.clave ? null : t.clave)}
                  aria-label="Cambiar color"
                  className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-[#F4F3FA]"
                >
                  <span
                    className="size-3.5 rounded-full"
                    style={{ background: t.color }}
                  />
                </button>
                <input
                  defaultValue={t.nombre}
                  maxLength={40}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    if (v && v !== t.nombre)
                      ejecutar(
                        () => editarTipoEvento(t.clave, { nombre: v }),
                        "Tipo renombrado",
                      );
                  }}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  aria-label="Nombre del tipo"
                  className="h-8 min-w-0 flex-1 rounded-lg bg-transparent px-2 text-[14px] font-medium outline-none hover:bg-[#F7F6FB] focus:bg-[#F7F6FB] focus:ring-1 focus:ring-[#D9D1FF]"
                />
                <span className="shrink-0 text-[12px] text-[#A9A6B8] tabular-nums">
                  {eventos(uso(t.clave))}
                </span>
                {t.clave !== TIPO_OTRO && (
                  <button
                    type="button"
                    onClick={() =>
                      ejecutar(
                        () => eliminarTipoEvento(t.clave),
                        "Tipo eliminado. Sus eventos pasaron a Otro.",
                      )
                    }
                    aria-label={`Eliminar ${t.nombre}`}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-[#A9A6B8] hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
              {color === t.clave && (
                <div className="border-t border-[#F3F2F8] px-3.5 py-2.5">
                  <Colores
                    valor={t.color}
                    onElegir={(c) => {
                      setColor(null);
                      ejecutar(() => editarTipoEvento(t.clave, { color: c }));
                    }}
                  />
                </div>
              )}
            </li>
            {t.clave === TIPO_OTRO && feriados}
          </Fragment>
        ))}
        {!conOtro && feriados}
      </ul>
      <div className="mt-3">
        {creando ? (
          <CrearTipo
            usados={tipos.map((t) => t.color)}
            onCancelar={() => setCreando(false)}
            onCreado={(_, nombre) => {
              setCreando(false);
              onCambio(`Tipo "${nombre}" creado`);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setCreando(true)}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#D6D1EC] text-[13.5px] font-semibold text-[#3A0CE3] hover:bg-[#F8F6FF]"
          >
            <Plus className="size-4" />
            Agregar tipo
          </button>
        )}
      </div>
      <p className="mt-4 text-[12.5px] leading-relaxed text-[#8D89A6]">
        Si eliminas un tipo, sus eventos pasan a &quot;Otro&quot;. Los feriados
        se cargan solos.
      </p>
    </div>
  );
}
