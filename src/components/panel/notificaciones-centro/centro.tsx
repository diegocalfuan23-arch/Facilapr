"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, BellOff, CheckCheck, ChevronRight, Ellipsis, KeyRound, Mail, MailOpen, Moon, Search, Settings2, X } from "lucide-react";
import { toast } from "sonner";
import { CAT } from "@/components/panel/notificaciones-centro/categorias";
import { PreferenciasHoja } from "@/components/panel/notificaciones-centro/preferencias";
import { useAvisos } from "@/components/panel/use-campana";
import { Button, buttonVariants } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { diaDe, horaDe, urgentes, type Aviso, type Categoria, type Dia } from "@/lib/avisos-comun";
import { cn } from "@/lib/utils";

const DIAS: { id: Dia; texto: string }[] = [
  { id: "hoy", texto: "Hoy" },
  { id: "ayer", texto: "Ayer" },
  { id: "semana", texto: "Esta semana" },
  { id: "antes", texto: "Anteriores" },
];

const TARJETA = "rounded-[20px] border border-[#ebe9f5] bg-white shadow-[0_1px_2px_rgb(29_15_134/0.04)]";
const BOTON = "h-9 rounded-xl px-3.5 text-[13px] font-semibold";
const sinTildes = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function CentroNotificaciones({ correo }: { correo: string }) {
  const { datos, avisos, marcar, archivar } = useAvisos();
  const [soloSinLeer, setSoloSinLeer] = useState(false);
  const [cat, setCat] = useState<Categoria | null>(null);
  const [preferencias, setPreferencias] = useState(false);
  const [q, setQ] = useState("");

  const categorias = datos?.categorias ?? [];
  const sinLeer = avisos.filter((a) => !a.leida);
  const urgentesTodos = urgentes(avisos).length;
  const buscado = sinTildes(q.trim());
  const lista = avisos.filter((a) => (!soloSinLeer || !a.leida) && (!cat || a.cat === cat) && (!buscado || sinTildes(`${a.titulo} ${a.sub}`).includes(buscado)));
  const urg = urgentes(lista);
  const nuevasDe = (c: Categoria) => sinLeer.filter((a) => a.cat === c);
  const alternar = (c: Categoria) => setCat(cat === c ? null : c);

  const todasLeidas = () => {
    marcar(sinLeer, true);
    toast.success("Todo marcado como leído", datos?.sinTabla ? undefined : { action: { label: "Deshacer", onClick: () => marcar(sinLeer, false) } });
  };
  const alArchivar = (a: Aviso) => archivar(a, true, () => toast("Notificación archivada", { action: { label: "Deshacer", onClick: () => archivar(a, false) } }));

  const fila = (a: Aviso) => <Fila key={a.id} a={a} alLeer={() => !a.leida && marcar([a], true)} alMarcar={() => marcar([a], !a.leida)} alArchivar={() => alArchivar(a)} />;

  return (
    <div className="w-full pb-6">
      <div className="flex items-end justify-between gap-3 pb-5">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-tight font-bold tracking-[-0.02em] text-[#1f1d33]">Notificaciones</h1>
          {datos && (
            <p className="mt-0.5 text-[13.5px] text-[#77739a]">
              {sinLeer.length > 0 ? `${sinLeer.length} sin leer` : "Estás al día"}
              {urgentesTodos > 0 && (
                <span className="font-semibold text-[#c8102e]">
                  {" "}
                  · {urgentesTodos} {urgentesTodos === 1 ? "urgente" : "urgentes"}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="flex flex-none items-center gap-2">
          <Button variant="outline" disabled={sinLeer.length === 0} onClick={todasLeidas} aria-label="Marcar todo como leído" className={cn(BOTON, "bg-white max-sm:size-10 max-sm:p-0")}>
            <CheckCheck />
            <span className="max-sm:hidden">Marcar todo leído</span>
          </Button>
          <Button variant="outline" size="icon" disabled={!datos} className="size-10 rounded-xl bg-white" aria-label="Preferencias" onClick={() => setPreferencias(true)}>
            <Settings2 />
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className={cn(TARJETA, "min-w-0 overflow-hidden")}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f0eef8] px-3 sm:px-4">
            <div className="-mb-px flex gap-1 pt-1" role="group" aria-label="Vista">
              {[false, true].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={soloSinLeer === v}
                  onClick={() => setSoloSinLeer(v)}
                  className={cn(
                    "flex h-11 items-center gap-1.5 border-b-2 px-2.5 text-[13.5px] font-semibold outline-none transition-colors focus-visible:bg-[#f6f5fc]",
                    soloSinLeer === v ? "border-primary text-primary" : "border-transparent text-[#6f6b8f] hover:text-[#2a2745]"
                  )}
                >
                  {v ? "Sin leer" : "Todas"}
                  {v && sinLeer.length > 0 && (
                    <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums", soloSinLeer ? "bg-primary text-white" : "bg-[#f1effa] text-[#6f6b8f]")}>{sinLeer.length}</span>
                  )}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 max-sm:mb-2 max-sm:w-full sm:ml-auto">
              {cat && (
                <span className="flex h-8 flex-none items-center gap-1 rounded-full bg-[#f1eefe] pr-1 pl-3 text-[12.5px] font-semibold text-primary">
                  {CAT[cat].texto}
                  <button type="button" onClick={() => setCat(null)} aria-label="Quitar filtro" className="grid size-6 place-items-center rounded-full outline-none hover:bg-[#e7e1fd] focus-visible:bg-[#e7e1fd]">
                    <X className="size-3.5" />
                  </button>
                </span>
              )}
              <div className="flex h-9 w-full items-center rounded-xl border border-[#e4e2f2] bg-white text-[#a19eba] shadow-[0_1px_2px_rgb(29_15_134/0.04)] transition-[border-color,box-shadow] focus-within:border-primary/70 focus-within:text-primary focus-within:shadow-[0_0_0_4px_rgb(54_7_243/0.10)] hover:border-[#d3cfea] sm:w-60">
                <Search className="ml-3 size-[18px] flex-none" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar aviso" aria-label="Buscar aviso" className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-[13.5px] text-[#1f1d33] outline-none placeholder:text-[#aeabc6] max-sm:text-[16px]" />
                {q && (
                  <button type="button" onClick={() => setQ("")} aria-label="Limpiar búsqueda" className="mr-1.5 grid size-6 flex-none place-items-center rounded-md text-[#8f8bab] outline-none hover:bg-[#f3f1fb] focus-visible:bg-[#f3f1fb]">
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Filtro por tipo (celular y tablet) */}
          {categorias.length > 1 && (
            <div className="flex flex-wrap gap-1.5 border-b border-[#f0eef8] px-3 py-2.5 xl:hidden" role="group" aria-label="Filtrar por tipo">
              {categorias.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={cat === c}
                  onClick={() => alternar(c)}
                  className={cn(
                    "flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-primary/20",
                    cat === c ? "border-primary/30 bg-[#f1eefe] text-primary" : "border-[#ebe9f5] bg-white text-[#5f5a85] hover:border-[#d9d5ee] hover:text-[#2a2745]"
                  )}
                >
                  {CAT[c].texto}
                  {nuevasDe(c).length > 0 && <span className="size-1.5 rounded-full bg-primary" role="img" aria-label="Con avisos sin leer" />}
                </button>
              ))}
            </div>
          )}

          {!datos ? (
            <ul className="divide-y divide-[#f2f0f9]" aria-busy="true" aria-label="Cargando avisos">
              {[0, 1, 2, 3].map((k) => (
                <li key={k} className="flex items-center gap-3.5 px-5 py-4">
                  <span className="size-10 flex-none animate-pulse rounded-xl bg-[#f1effa]" />
                  <span className="grid flex-1 gap-2">
                    <span className="h-3.5 w-1/2 animate-pulse rounded-full bg-[#f1effa]" />
                    <span className="h-3 w-1/3 animate-pulse rounded-full bg-[#f5f4fa]" />
                  </span>
                  <span className="h-8 w-28 animate-pulse rounded-lg bg-[#f5f4fa] max-sm:hidden" />
                </li>
              ))}
            </ul>
          ) : lista.length === 0 ? (
            <div className="grid place-items-center gap-3 px-6 py-16 text-center">
              <span className="grid size-12 place-items-center rounded-2xl bg-[#f3f1fb] text-[#9a97b5]">
                <BellOff className="size-5" />
              </span>
              <p className="text-[14px] font-semibold text-[#2a2745]">{buscado || cat ? "Sin resultados" : soloSinLeer ? "Estás al día" : "Sin notificaciones"}</p>
              {(buscado || cat || soloSinLeer) && (
                <Button
                  variant="outline"
                  className={BOTON}
                  onClick={() => {
                    setQ("");
                    setCat(null);
                    setSoloSinLeer(false);
                  }}
                >
                  Ver todas
                </Button>
              )}
            </div>
          ) : (
            <>
              {urg.length > 0 && (
                <section>
                  <h2 className="flex items-center gap-2 border-b border-[#f9dde3] bg-[#fff7f8] px-5 py-2 text-[12px] font-semibold text-[#c8102e]">
                    <span className="relative flex size-2">
                      <span className="absolute inset-0 rounded-full bg-[#c8102e] opacity-60 motion-safe:animate-ping" />
                      <span className="relative size-2 rounded-full bg-[#c8102e]" />
                    </span>
                    Requiere atención
                    <span className="ml-auto font-medium text-[#e0738a] tabular-nums">{urg.length}</span>
                  </h2>
                  <ul className="divide-y divide-[#f2f0f9]">{urg.map(fila)}</ul>
                </section>
              )}
              {DIAS.map((d) => {
                const grupo = lista.filter((a) => diaDe(a.cuando) === d.id && !urg.includes(a));
                if (grupo.length === 0) return null;
                return (
                  <section key={d.id}>
                    <h2 className="flex items-center border-b border-[#f4f2fa] bg-[#fbfaff] px-5 py-2 text-[12px] font-semibold text-[#9a97b5]">
                      {d.texto}
                      <span className="ml-auto font-medium tabular-nums">{grupo.length}</span>
                    </h2>
                    <ul className="divide-y divide-[#f2f0f9]">{grupo.map(fila)}</ul>
                  </section>
                );
              })}
            </>
          )}
        </div>

        {/* Por tipo (escritorio) */}
        {datos && (
          <aside className={cn(TARJETA, "sticky top-4 hidden flex-col p-2 xl:flex")}>
            <p className="px-3 pt-2 pb-1.5 text-[12px] font-semibold text-[#9a97b5]">Por tipo</p>
            <div className="flex flex-col gap-0.5" role="group" aria-label="Filtrar por tipo">
              {categorias.map((c) => {
                const C = CAT[c];
                const nuevas = nuevasDe(c);
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={cat === c}
                    onClick={() => alternar(c)}
                    className={cn(
                      "flex h-11 w-full items-center gap-3 rounded-xl px-3 text-[13.5px] font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-primary/20",
                      cat === c ? "bg-[#f1eefe] text-primary" : "text-[#2a2745] hover:bg-[#f7f6fd]"
                    )}
                  >
                    <span className={cn("grid size-7 flex-none place-items-center rounded-lg", C.tono)}>
                      <C.icono className="size-[15px]" />
                    </span>
                    <span className="flex-1 text-left">{C.texto}</span>
                    {nuevas.length > 0 ? (
                      <span className={cn("grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-semibold text-white tabular-nums", nuevas.some((a) => a.urgente) ? "bg-[#c8102e]" : "bg-primary")}>{nuevas.length}</span>
                    ) : (
                      <span className="text-[12px] font-normal text-[#a19eba] tabular-nums">{avisos.filter((a) => a.cat === c).length}</span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mx-1 mt-2 mb-1 rounded-xl bg-[#faf9ff] p-3 ring-1 ring-[#efedf8] ring-inset">
              <p className="text-[12px] font-semibold text-[#9a97b5]">Tus avisos</p>
              <ul className="mt-1.5 grid gap-1 text-[12.5px] text-[#5f5a85]">
                <li className="flex items-center gap-2">
                  <Mail className="size-3.5 text-[#a19eba]" />
                  {porCorreo(categorias.filter((c) => datos.preferencias.tipos[c].correo).length)}
                </li>
                <li className="flex items-center gap-2">
                  <Moon className="size-3.5 text-[#a19eba]" />
                  {datos.preferencias.silencio ? `Silencio ${datos.preferencias.desde}–${datos.preferencias.hasta}` : "Sin horario silencioso"}
                </li>
              </ul>
              <button type="button" onClick={() => setPreferencias(true)} className="mt-1 text-[12.5px] font-semibold text-primary underline-offset-4 outline-none hover:underline focus-visible:underline">
                Cambiar
              </button>
            </div>
          </aside>
        )}
      </div>

      {datos && <PreferenciasHoja abierta={preferencias} alCambiar={setPreferencias} categorias={categorias} valor={datos.preferencias} correo={correo} />}
    </div>
  );
}

const porCorreo = (n: number) => (n === 0 ? "Sin avisos por correo" : `${n} ${n === 1 ? "tipo" : "tipos"} por correo`);

function Fila({ a, alLeer, alMarcar, alArchivar }: { a: Aviso; alLeer: () => void; alMarcar: () => void; alArchivar: () => void }) {
  const router = useRouter();
  const C = CAT[a.cat];
  const urgente = a.urgente && !a.leida;
  const hora = a.cuando ? horaDe(a.cuando) : "";
  return (
    // El clic en toda la fila es una comodidad del mouse: con teclado se usa el botón.
    <li
      onClick={() => {
        alLeer();
        if (a.href) router.push(a.href);
      }}
      className={cn(
        "relative flex cursor-pointer items-start gap-3.5 px-4 py-4 transition-colors sm:items-center sm:px-5 sm:py-3.5",
        urgente ? "bg-[#fffafb] hover:bg-[#fff3f5]" : a.leida ? "hover:bg-[#fbfaff]" : "bg-[#faf9ff] hover:bg-[#f5f3ff]"
      )}
    >
      {!a.leida && <span className={cn("absolute inset-y-3 left-0 w-[3px] rounded-r-full", urgente ? "bg-[#c8102e]" : "bg-primary")} />}
      <span className={cn("relative grid size-10 flex-none place-items-center rounded-xl", C.tono)}>
        <C.icono className="size-[18px]" />
        {a.cat === "accesos" && a.titulo.includes("no puede") && (
          <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-white text-primary shadow-sm ring-1 ring-[#ebe9f5]">
            <KeyRound className="size-3" />
          </span>
        )}
      </span>

      <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <p className={cn("min-w-0 text-[14px] leading-snug break-words", a.leida ? "font-medium text-[#2a2745]" : "font-semibold text-[#1f1d33]")}>
              {urgente && <span className="mr-1.5 inline-flex h-5 items-center rounded-full bg-[#fdecef] px-2 align-[1px] text-[11px] font-semibold text-[#b3122e]">Urgente</span>}
              {a.titulo}
            </p>
            <span className="flex flex-none items-center gap-2 pt-0.5 text-[12px] text-[#a19eba] tabular-nums sm:hidden">
              {hora}
              {!a.leida && <span className={cn("size-2 rounded-full", urgente ? "bg-[#c8102e]" : "bg-primary")} role="img" aria-label="Sin leer" />}
            </span>
          </div>
          <p className="mt-0.5 truncate text-[13px] text-[#8f8bab]">
            {a.sub}
            <span className="max-sm:hidden">
              {a.sub && hora && " · "}
              {hora}
            </span>
          </p>
        </div>
        <div className="mt-2.5 flex flex-none items-center gap-1.5 sm:mt-0" onClick={(e) => e.stopPropagation()}>
          {a.href && (
            <Link
              href={a.href}
              onClick={alLeer}
              className={cn(
                buttonVariants({ variant: a.leida ? "outline" : "default" }),
                "h-8 rounded-lg px-3 text-[12.5px] no-underline sm:min-w-[124px]",
                urgente && "bg-[#c8102e] hover:bg-[#a90d27]"
              )}
            >
              {a.accion}
              <ChevronRight className="-mr-1" />
            </Link>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-8 rounded-lg text-[#8f8bab] data-popup-open:bg-[#f1eefe]" aria-label="Más opciones" />}>
              <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={alMarcar}>
                {a.leida ? <Mail /> : <MailOpen />}
                {a.leida ? "Marcar como no leída" : "Marcar como leída"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={alArchivar}>
                <Archive />
                Archivar
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <span className={cn("size-2 rounded-full max-sm:hidden", urgente ? "bg-[#c8102e]" : "bg-primary", a.leida && "invisible")} role="img" aria-label="Sin leer" />
        </div>
      </div>
    </li>
  );
}
