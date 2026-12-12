"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, Check, ChevronLeft, ChevronRight, CircleHelp, Download, FileSpreadsheet, History, RotateCcw, Search, Unlink, Upload } from "lucide-react";
import {
  borrarLineas,
  conciliar,
  conciliarVarias,
  consultarConciliacion,
  desconciliar,
  ignorar,
  importarCartola,
  registrarEnCaja,
  registrarPagoDesdeLinea,
  type ResultadoConciliacion,
} from "@/app/panel/conciliacion/actions";
import type { DatosConciliacion, ItemLibro, LineaConciliacion, SocioConciliacion } from "@/lib/conciliacion";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

/* ───────────── Modelo ─────────────
 * Cada línea de la cartola se cruza con lo que ya está en el sistema (lib/conciliacion). Aquí se reparte en:
 *  - «Para confirmar»: hay un registro que calza, o la glosa nombra a un socio y el monto es justo lo de sus boletas.
 *  - «Revisar»: hay que elegir (nombre repetido, o paga menos que su deuda).
 *  - «Sin coincidencia»: no hay nada que calce.
 */

type Match = {
  id: string;
  titulo: string;
  detalle: string;
  /** Qué pasa al confirmar, si el sistema registra algo nuevo */
  efecto?: string;
  /** Lo que se hace al confirmarlo. */
  hacer: { tipo: "enlazar"; clave: string } | { tipo: "pago"; socioId: string };
};

type Estado = "auto" | "revisar" | "sin" | "ok";

type Mov = {
  id: string;
  fecha: string;
  glosa: string;
  monto: number;
  estado: Estado;
  razon?: string;
  /** Confianza del cruce, 0–100 */
  conf?: number;
  match?: Match;
  opciones?: Match[];
  resuelto?: string;
  por?: string;
};

type Log = { t: string; quien: string; texto: string };

const clp = (n: number) => (n < 0 ? "−" : "") + "$" + Math.abs(n).toLocaleString("es-CL");
const dia = (f: string) => new Date(f + "T12:00:00").toLocaleDateString("es-CL", { day: "numeric", month: "short" }).replace(".", "");
const nombreMes = (mes: string) => {
  const t = new Date(`${mes}-15T12:00:00`).toLocaleDateString("es-CL", { month: "long", year: "numeric" }).replace(" de ", " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const mesVecino = (mes: string, n: number) => {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
const cuando = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).replace(".", "") : "");

/** ¿El abono es justo lo que falta de sus boletas más antiguas? */
const cuadraBoletas = (monto: number, boletas: number[]) => {
  let suma = 0;
  return boletas.some((b) => (suma += b) === monto);
};

const efectoPago = (monto: number, s: SocioConciliacion) =>
  cuadraBoletas(monto, s.boletas) ? "Se registra el pago y la boleta queda pagada" : `Se abona a lo más antiguo · quedan ${clp(s.deuda - monto)} pendientes`;

const matchPago = (monto: number, s: SocioConciliacion): Match => ({
  id: `pago-${s.id}`,
  titulo: `${s.nombre}${s.numeroCliente ? ` · socio ${s.numeroCliente}` : ""}`,
  detalle: `Debe ${clp(s.deuda)} en ${s.boletas.length} ${s.boletas.length === 1 ? "boleta" : "boletas"}`,
  efecto: efectoPago(monto, s),
  hacer: { tipo: "pago", socioId: s.id },
});

/** En qué pestaña cae una línea, y con qué se le puede cruzar. */
function clasificar(l: LineaConciliacion): Mov {
  const base = { id: l.id, fecha: l.fecha, glosa: l.descripcion, monto: l.monto };
  if (l.estado !== "PENDIENTE") {
    return {
      ...base,
      estado: "ok",
      resuelto: l.estado === "IGNORADA" ? "Ignorada: no va en el libro" : (l.enlace?.texto ?? "Conciliada"),
      por: [l.conciliadaPor?.split(" ")[0], cuando(l.conciliadaAt)].filter(Boolean).join(" · "),
    };
  }
  if (l.sugerencia) {
    const dias = Math.abs(Date.parse(`${l.sugerencia.fecha}T00:00:00Z`) - Date.parse(`${l.fecha}T00:00:00Z`)) / 86_400_000;
    const porNumero = Boolean(l.documento && l.sugerencia.detalle?.includes(l.documento));
    return {
      ...base,
      estado: "auto",
      razon: porNumero ? "Mismo número de operación" : dias === 0 ? "Mismo monto y fecha" : `Mismo monto, ${dias} ${dias === 1 ? "día" : "días"} de diferencia`,
      conf: porNumero ? 100 : dias === 0 ? 98 : dias <= 2 ? 95 : 90,
      match: { id: l.sugerencia.clave, titulo: l.sugerencia.texto, detalle: [dia(l.sugerencia.fecha), l.sugerencia.detalle].filter(Boolean).join(" · "), hacer: { tipo: "enlazar", clave: l.sugerencia.clave } },
    };
  }
  const s = l.socioSugerido;
  if (s && s.deuda >= l.monto && l.monto > 0) {
    const match = matchPago(l.monto, s);
    return cuadraBoletas(l.monto, s.boletas)
      ? { ...base, estado: "auto", razon: "Nombre y monto de sus boletas", conf: 96, match }
      : { ...base, estado: "revisar", razon: "Paga menos que su deuda", opciones: [match] };
  }
  const pueden = l.candidatos.filter((c) => c.deuda >= l.monto);
  if (pueden.length) return { ...base, estado: "revisar", razon: `${l.candidatos.length} socios coinciden con el nombre`, opciones: pueden.map((c) => matchPago(l.monto, c)) };
  return { ...base, estado: "sin" };
}

/** Lo que las piezas de «Sin coincidencia» necesitan para elegir a mano. */
const ElegirCtx = createContext<{ socios: SocioConciliacion[]; disponibles: ItemLibro[] }>({ socios: [], disponibles: [] });

/* ───────────── Página ───────────── */

export function ConciliacionVista({ inicial, soloLectura }: { inicial: DatosConciliacion; soloLectura: boolean }) {
  const router = useRouter();
  const cliente = useQueryClient();
  const mes = inicial.mes;
  const { data } = useQuery({ queryKey: ["conciliacion", mes], queryFn: () => consultarConciliacion(mes), initialData: inicial, refetchInterval: 30_000 });

  const [tab, setTab] = useState<Estado | "transito">("auto");
  /** Lo que se desmarcó: por defecto va todo lo seguro. */
  const [desmarcados, setDesmarcados] = useState<Set<string>>(new Set());
  /** Lo que se mandó a mano a Revisar o a Sin coincidencia. */
  const [movidos, setMovidos] = useState<Record<string, "revisar" | "sin">>({});
  const [toast, setToast] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tipo, setTipo] = useState<"todos" | "abonos" | "cargos">("todos");
  const [conClave, setConClave] = useState<{ archivo: File; error: string } | null>(null);
  const [borrar, setBorrar] = useState(false);
  const reemplazar = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(id);
  }, [toast]);

  const refrescar = () => cliente.invalidateQueries({ queryKey: ["conciliacion"] });

  /** Toda acción pasa por aquí: avisa cómo fue y vuelve a pedir los datos. */
  const accion = useMutation({
    mutationFn: async ({ hacer }: { hacer: () => Promise<ResultadoConciliacion>; aviso?: string }) => {
      const r = await hacer();
      if (!r.ok) throw new Error(r.error);
      return r;
    },
    onSuccess: (r, { aviso }) => setToast(aviso ?? r.mensaje ?? "Listo"),
    onError: (e) => setToast(e.message),
    onSettled: refrescar,
  });
  const correr = (hacer: () => Promise<ResultadoConciliacion>, aviso?: string) => accion.mutate({ hacer, aviso });

  const subida = useMutation({
    mutationFn: async ({ archivo, clave }: { archivo: File; clave?: string }) => {
      const form = new FormData();
      form.set("archivo", archivo);
      if (clave) form.set("clave", clave);
      return importarCartola(form);
    },
    onSuccess: (r, { archivo }) => {
      if (!r.ok) {
        if (r.pideClave) setConClave({ archivo, error: r.error });
        else setToast(r.error);
        return;
      }
      setConClave(null);
      setToast(r.mensaje ?? "Cartola cargada");
      void refrescar();
      if (r.mes && r.mes !== mes) router.push(`/panel/conciliacion?mes=${r.mes}`);
    },
    onError: () => setToast("No pudimos subir la cartola. Revisa tu conexión."),
  });
  const subir = (archivo: File, clave?: string) => subida.mutate({ archivo, clave });

  const movs: Mov[] = data.lineas.map((l) => {
    const m = clasificar(l);
    const a = movidos[l.id];
    if (!a || m.estado === "ok") return m;
    return a === "revisar" && m.match ? { ...m, estado: "revisar", razon: "Lo enviaste a revisar", opciones: [m.match] } : { ...m, estado: "sin", match: undefined, opciones: undefined };
  });
  const sel = new Set(movs.filter((m) => m.estado === "auto" && !desmarcados.has(m.id)).map((m) => m.id));
  const setSel = (s: Set<string>) => setDesmarcados(new Set(movs.filter((m) => m.estado === "auto" && !s.has(m.id)).map((m) => m.id)));

  const term = q.trim().toLowerCase();
  const filtro = (m: Mov) =>
    (tipo === "todos" || (tipo === "abonos" ? m.monto > 0 : m.monto < 0)) &&
    (!term ||
      m.glosa.toLowerCase().includes(term) ||
      String(Math.abs(m.monto)).includes(term.replace(/\D/g, "") || "~") ||
      [m.match?.titulo, m.resuelto, ...(m.opciones ?? []).map((o) => o.titulo)].join(" ").toLowerCase().includes(term));
  const all = (e: Estado) => movs.filter((m) => m.estado === e);
  const by = (e: Estado) => all(e).filter(filtro);
  const n = { auto: all("auto").length, revisar: all("revisar").length, sin: all("sin").length, ok: all("ok").length };

  // ── Totales ──
  const abonos = data.lineas.filter((l) => l.monto > 0).reduce((s, l) => s + l.monto, 0);
  const cargos = data.lineas.filter((l) => l.monto < 0).reduce((s, l) => s + l.monto, 0);
  const transito = data.sinCartola.reduce((s, i) => s + i.monto, 0);
  const primera = data.lineas.find((l) => l.saldo !== null);
  const inicialCartola = primera ? primera.saldo! - primera.monto : null;
  const banco = data.saldoBanco;
  const libro = data.saldoLibro;
  // Lo que está en el libro y todavía no en el banco explica parte de la diferencia; el resto es lo que hay que resolver.
  const sinExplicar = banco !== null && libro !== null ? banco + transito - libro : null;

  const total = movs.length;
  const pendientes = n.auto + n.revisar + n.sin;
  const cuadra = total > 0 && pendientes === 0 && (sinExplicar === 0 || sinExplicar === null);

  const log: Log[] = data.lineas
    .filter((l) => l.conciliadaAt)
    .sort((a, b) => b.conciliadaAt!.localeCompare(a.conciliadaAt!))
    .slice(0, 8)
    .map((l) => ({ t: cuando(l.conciliadaAt), quien: l.conciliadaPor?.split(" ")[0] ?? "Alguien", texto: `${l.estado === "IGNORADA" ? "ignoró" : "concilió"} ${l.descripcion}` }));

  function confirmarAuto() {
    const elegidos = all("auto").filter((m) => sel.has(m.id) && m.match);
    if (!elegidos.length) return;
    accion.mutate({
      hacer: async () => {
        const enlaces = elegidos.flatMap((m) => (m.match!.hacer.tipo === "enlazar" ? [{ lineaId: m.id, clave: m.match!.hacer.clave }] : []));
        let hechas = 0;
        let fallo = "";
        if (enlaces.length) {
          const r = await conciliarVarias(enlaces);
          if (r.ok) hechas += enlaces.length;
          else fallo = r.error;
        }
        let registrados = 0;
        for (const m of elegidos) {
          if (m.match!.hacer.tipo !== "pago") continue;
          const r = await registrarPagoDesdeLinea(m.id, m.match!.hacer.socioId);
          if (r.ok) {
            hechas++;
            registrados++;
          } else fallo = r.error;
        }
        if (!hechas) return { ok: false, error: fallo || "No pudimos conciliar." };
        return { ok: true, mensaje: `${hechas} movimientos conciliados${registrados ? ` · ${registrados} pagos registrados` : ""}${fallo ? ` · ${fallo}` : ""}` };
      },
    });
  }

  function elegirOpcion(m: Mov, op: Match) {
    const h = op.hacer;
    if (h.tipo === "pago") correr(() => registrarPagoDesdeLinea(m.id, h.socioId), "Pago registrado y conciliado");
    else correr(() => conciliar(m.id, h.clave), "Movimiento conciliado");
  }

  /** El mes como planilla: cada movimiento con su estado y con qué quedó. */
  function descargarInforme() {
    const celda = (t: string | number) => `"${String(t).replace(/"/g, '""')}"`;
    const texto = { auto: "Para confirmar", revisar: "Revisar", sin: "Sin coincidencia", ok: "Conciliado" };
    const filas = [
      ["Fecha", "Glosa", "Monto", "Estado", "Registro"],
      ...movs.map((m) => [m.fecha, m.glosa, m.monto, texto[m.estado], m.resuelto ?? m.match?.titulo ?? ""]),
      ...data.sinCartola.map((i) => [i.fecha, i.texto, i.monto, "En tránsito", "Está en el libro y no en la cartola"]),
    ];
    const url = URL.createObjectURL(new Blob(["﻿" + filas.map((f) => f.map(celda).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `conciliacion-${mes}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const irMes = (m: string) => router.push(`/panel/conciliacion?mes=${m}`);

  return (
    <ElegirCtx.Provider value={{ socios: data.socios, disponibles: data.disponibles }}>
      <div className="-mx-4 -mt-4 -mb-28 flex-1 px-4 pt-6 pb-28 sm:-m-6 sm:px-8 sm:pt-8 sm:pb-12 xl:px-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-extrabold tracking-tight sm:text-[32px]">Conciliación bancaria</h1>
            <div className="mt-3 flex items-center gap-2">
              <Button variant="outline" size="icon" className="size-9" aria-label="Mes anterior" onClick={() => irMes(mesVecino(mes, -1))}>
                <ChevronLeft />
              </Button>
              <p className="w-40 text-center text-base font-bold">{nombreMes(mes)}</p>
              <Button variant="outline" size="icon" className="size-9" aria-label="Mes siguiente" onClick={() => irMes(mesVecino(mes, 1))}>
                <ChevronRight />
              </Button>
            </div>
          </div>
          {total > 0 && (
            <Button variant="outline" className="h-10 bg-white" onClick={descargarInforme}>
              <Download /> Informe
            </Button>
          )}
        </div>

        {subida.isPending ? (
          <Procesando />
        ) : total === 0 ? (
          soloLectura ? (
            <p className="mt-6 rounded-2xl border bg-white px-6 py-14 text-center text-sm text-muted-foreground">No hay cartola cargada en {nombreMes(mes).toLowerCase()}.</p>
          ) : (
            <Dropzone mes={nombreMes(mes).toLowerCase()} onFile={(f) => subir(f)} />
          )
        ) : (
          <>
            {/* Totales */}
            <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border lg:grid-cols-4">
              <Kpi label="Según el banco" value={banco === null ? "—" : clp(banco)} sub={data.alDia ? `Saldo de la cartola al ${dia(data.alDia)}` : "La cartola no trae saldo"} />
              <Kpi label="Según el libro" value={libro === null ? "—" : clp(libro)} sub={libro === null ? "Falta el saldo inicial en Caja" : "Caja al mismo día"} />
              <Kpi
                label="Diferencia sin explicar"
                value={sinExplicar === null ? "—" : clp(sinExplicar)}
                sub={sinExplicar === null ? "Sin saldos para comparar" : sinExplicar === 0 ? "Cuadra con lo que está en tránsito" : `${pendientes} movimientos aún sin conciliar`}
                tone={sinExplicar === null ? undefined : sinExplicar === 0 ? "ok" : "warn"}
              />
              <div className="bg-white p-4 sm:p-5">
                <dt className="text-xs font-medium text-muted-foreground">Avance</dt>
                <dd className="mt-1 text-2xl font-extrabold tracking-tight">
                  {n.ok} <span className="text-base font-semibold text-muted-foreground">de {total}</span>
                </dd>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-[#1faa63] transition-all" style={{ width: `${(n.ok / total) * 100}%` }} />
                </div>
              </div>
            </dl>

            <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0">
                {cuadra && (
                  <div className="mb-6 flex flex-wrap items-center gap-4 rounded-2xl border border-[#bfe8d0] bg-[#f1fbf5] p-4 sm:p-5">
                    <span className="grid size-10 place-items-center rounded-full bg-[#1faa63] text-white">
                      <Check className="size-5" strokeWidth={3} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">Todo cuadra</p>
                      <p className="text-sm text-muted-foreground">Cada movimiento de la cartola tiene su registro.</p>
                    </div>
                    <Button variant="outline" onClick={descargarInforme}>
                      <Download /> Descargar informe
                    </Button>
                  </div>
                )}

                <div className="overflow-hidden rounded-2xl border bg-white">
                  <div className="flex flex-wrap items-center gap-3 border-b p-3 sm:px-5">
                    <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
                      <TabsList className="h-auto w-full flex-wrap justify-start sm:w-auto">
                        <Tab value="auto" label="Para confirmar" n={n.auto} />
                        <Tab value="revisar" label="Revisar" n={n.revisar} tone="warn" />
                        <Tab value="sin" label="Sin coincidencia" n={n.sin} tone="danger" />
                        <Tab value="ok" label="Conciliados" n={n.ok} />
                        <Tab value="transito" label="En tránsito" n={data.sinCartola.length} />
                      </TabsList>
                    </Tabs>
                    <div className="flex w-full gap-2 xl:ml-auto xl:w-auto">
                      <div className="relative min-w-0 flex-1 xl:w-56">
                        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Glosa, socio o monto" className="h-9 pl-9" aria-label="Buscar movimientos" />
                      </div>
                      <Select value={tipo} onValueChange={(v) => setTipo(v as typeof tipo)}>
                        <SelectTrigger className="h-9 w-32" aria-label="Tipo de movimiento">
                          <SelectValue>{(v: string | null) => (v === "abonos" ? "Abonos" : v === "cargos" ? "Cargos" : "Todos")}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="todos">Todos</SelectItem>
                          <SelectItem value="abonos">Abonos</SelectItem>
                          <SelectItem value="cargos">Cargos</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <fieldset disabled={soloLectura || accion.isPending} className="min-w-0">
                    {tab === "auto" && (
                      <AutoList
                        movs={by("auto")}
                        sel={sel}
                        setSel={setSel}
                        onConfirm={confirmarAuto}
                        onReview={(m) => {
                          setMovidos((x) => ({ ...x, [m.id]: "revisar" }));
                          setToast("Movido a Revisar");
                        }}
                      />
                    )}
                    {tab === "revisar" && (
                      <ReviewList
                        movs={by("revisar")}
                        onConfirm={elegirOpcion}
                        onUnmatch={(m) => {
                          setMovidos((x) => ({ ...x, [m.id]: "sin" }));
                          setToast("Movido a Sin coincidencia");
                        }}
                      />
                    )}
                    {tab === "sin" && (
                      <UnmatchedList
                        movs={by("sin")}
                        onSocio={(m, socioId) => correr(() => registrarPagoDesdeLinea(m.id, socioId), "Pago registrado y conciliado")}
                        onCaja={(m, concepto) => correr(() => registrarEnCaja(m.id, concepto), m.monto > 0 ? "Ingreso registrado en Caja" : "Egreso registrado en Caja")}
                        onEnlazar={(m, clave) => correr(() => conciliar(m.id, clave), "Movimiento conciliado")}
                        onIgnorar={(m) => correr(() => ignorar(m.id), "Movimiento ignorado")}
                      />
                    )}
                    {tab === "ok" && <DoneList movs={by("ok")} onUndo={(m) => correr(() => desconciliar(m.id), "Movimiento devuelto a pendientes")} />}
                    {tab === "transito" && <Transito items={data.sinCartola} />}
                  </fieldset>
                </div>

                <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
                  <CircleHelp className="mt-px size-3.5 flex-none" />
                  Cada movimiento se cruza con pagos registrados, boletas pendientes y movimientos de Caja. Se considera el monto, el nombre en la glosa y la fecha (hasta 5 días de diferencia).
                </p>
              </div>

              <aside className="grid gap-4 xl:sticky xl:top-6">
                <section className="rounded-2xl border bg-white p-5">
                  <p className="font-bold">Resumen de conciliación</p>
                  {data.alDia && <p className="text-xs text-muted-foreground">Al {dia(data.alDia)}</p>}
                  <dl className="mt-3">
                    <Fila label="Saldo inicial cartola" value={inicialCartola === null ? "—" : clp(inicialCartola)} />
                    <Fila label="(+) Abonos" value={clp(abonos)} />
                    <Fila label="(−) Cargos" value={clp(cargos)} />
                    <Fila label="Saldo según banco" value={banco === null ? "—" : clp(banco)} strong />
                    <Fila label="(+) En tránsito" value={clp(transito)} />
                    <Fila label="Saldo bancario ajustado" value={banco === null ? "—" : clp(banco + transito)} strong />
                    <Fila label="Saldo según libro" value={libro === null ? "—" : clp(libro)} />
                    <Fila label="Diferencia" value={sinExplicar === null ? "—" : clp(sinExplicar)} strong tone={sinExplicar === null ? undefined : sinExplicar === 0 ? "ok" : "warn"} />
                  </dl>
                </section>

                <section className="rounded-2xl border bg-white p-5">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 flex-none place-items-center rounded-lg bg-[#e7f7ee] text-[#0b7a46]">
                      <FileSpreadsheet className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1 text-xs">
                      <p className="truncate text-[13px] font-semibold">Cartola de {nombreMes(mes).toLowerCase()}</p>
                      <p className="text-muted-foreground">
                        {dia(data.lineas[0].fecha)} al {dia(data.lineas[data.lineas.length - 1].fecha)} · {total} movimientos
                      </p>
                    </div>
                    {!soloLectura && (
                      <Button variant="ghost" size="sm" className="text-primary" onClick={() => reemplazar.current?.click()}>
                        Subir otra
                      </Button>
                    )}
                  </div>
                  {!soloLectura && pendientes > 0 && (
                    <button type="button" className="mt-3 text-xs font-semibold text-muted-foreground hover:text-[#b3122e]" onClick={() => setBorrar(true)}>
                      Quitar los movimientos sin conciliar
                    </button>
                  )}
                  <input
                    ref={reemplazar}
                    type="file"
                    accept=".xlsx,.xls,.csv,.pdf"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) subir(f);
                      e.target.value = "";
                    }}
                  />
                </section>

                {log.length > 0 && (
                  <section className="rounded-2xl border bg-white p-5">
                    <p className="flex items-center gap-1.5 font-bold">
                      <History className="size-4" /> Actividad
                    </p>
                    <ol className="mt-3 grid gap-3">
                      {log.map((l, i) => (
                        <li key={i} className="grid grid-cols-[48px_minmax(0,1fr)] gap-2 text-xs">
                          <span className="text-muted-foreground">{l.t}</span>
                          <span className="truncate">
                            <span className="font-semibold">{l.quien}</span> <span className="text-muted-foreground">{l.texto}</span>
                          </span>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
              </aside>
            </div>
          </>
        )}

        <Dialog open={borrar} onOpenChange={setBorrar}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>¿Quitar los movimientos sin conciliar?</DialogTitle>
              <DialogDescription>Se borran de {nombreMes(mes).toLowerCase()} las líneas de la cartola que no están conciliadas. Lo conciliado se mantiene y puedes volver a subir el archivo.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={() => setBorrar(false)}>
                Cancelar
              </Button>
              <Button
                className="bg-[#c8102e] text-white hover:bg-[#a50d26]"
                onClick={() => {
                  setBorrar(false);
                  correr(() => borrarLineas(data.lineas.filter((l) => l.estado === "PENDIENTE").map((l) => l.id)));
                }}
              >
                Quitar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {conClave && <ClaveDialog error={conClave.error} ocupado={subida.isPending} onCerrar={() => setConClave(null)} onAbrir={(clave) => subir(conClave.archivo, clave)} />}

        {toast && (
          <div role="status" className="fixed bottom-6 left-1/2 z-[60] max-w-[92vw] -translate-x-1/2 animate-in truncate rounded-xl bg-foreground px-4 py-3 text-sm font-medium text-white shadow-lg fade-in slide-in-from-bottom-2">
            {toast}
          </div>
        )}
      </div>
    </ElegirCtx.Provider>
  );
}

/** La clave del PDF de la cartola (en BancoEstado suele ser el RUT sin dígito verificador). Solo se usa para abrirlo. */
function ClaveDialog({ error, ocupado, onCerrar, onAbrir }: { error: string; ocupado: boolean; onCerrar: () => void; onAbrir: (clave: string) => void }) {
  const [clave, setClave] = useState("");
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (clave.trim()) onAbrir(clave.trim());
          }}
        >
          <DialogHeader>
            <DialogTitle>El PDF tiene clave</DialogTitle>
            <DialogDescription>{error}</DialogDescription>
          </DialogHeader>
          <Input type="password" autoFocus value={clave} onChange={(e) => setClave(e.target.value)} aria-label="Clave del PDF" />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCerrar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={ocupado || !clave.trim()}>
              Abrir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Piezas ───────────── */

function Kpi({
  label,
  value,
  sub,
  tone,
}: {
  label: string;
  value: string;
  sub: string;
  tone?: "ok" | "warn";
}) {
  return (
    <div className="bg-white p-4 sm:p-5">
      <dt className="text-muted-foreground text-xs font-medium">{label}</dt>
      <dd
        className={cn(
          "mt-1 text-xl font-extrabold tracking-tight sm:text-2xl",
          tone === "ok" && "text-[#0b7a46]",
          tone === "warn" && "text-[#8a5a00]",
        )}
      >
        {value}
      </dd>
      <p className="text-muted-foreground mt-0.5 text-xs">{sub}</p>
    </div>
  );
}

function Tab({
  value,
  label,
  n,
  tone,
}: {
  value: string;
  label: string;
  n: number;
  tone?: "warn" | "danger";
}) {
  return (
    <TabsTrigger value={value} className="flex-none gap-1.5 px-3">
      {label}
      <span
        className={cn(
          "rounded-full px-1.5 text-[11px] font-bold",
          n === 0
            ? "text-muted-foreground"
            : tone === "warn"
              ? "bg-[#fff1d6] text-[#8a5a00]"
              : tone === "danger"
                ? "bg-[#fde8eb] text-[#b3122e]"
                : "bg-[#ECE8FD] text-primary",
        )}
      >
        {n}
      </span>
    </TabsTrigger>
  );
}

function BankLine({ m }: { m: Mov }) {
  const abono = m.monto > 0;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        className={cn(
          "grid size-9 flex-none place-items-center rounded-full",
          abono ? "bg-[#e7f7ee] text-[#0b7a46]" : "bg-[#fde8eb] text-[#b3122e]",
        )}
        aria-label={abono ? "Abono" : "Cargo"}
      >
        {abono ? (
          <ArrowDownLeft className="size-4" />
        ) : (
          <ArrowUpRight className="size-4" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold">{m.glosa}</p>
        <p className="text-muted-foreground text-xs">{dia(m.fecha)} · Banco</p>
      </div>
      <p
        className={cn(
          "flex-none text-sm font-bold",
          abono ? "text-[#0b7a46]" : "text-foreground",
        )}
      >
        {clp(m.monto)}
      </p>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="p-10 text-center">
      <span className="mx-auto grid size-10 place-items-center rounded-full bg-[#e7f7ee] text-[#0b7a46]">
        <Check className="size-5" />
      </span>
      <p className="text-muted-foreground mt-2 text-sm">{text}</p>
    </div>
  );
}

function AutoList({
  movs,
  sel,
  setSel,
  onConfirm,
  onReview,
}: {
  movs: Mov[];
  sel: Set<string>;
  setSel: (s: Set<string>) => void;
  onConfirm: () => void;
  onReview: (m: Mov) => void;
}) {
  if (!movs.length)
    return <Empty text="No quedan cruces automáticos por confirmar." />;
  const all = movs.every((m) => sel.has(m.id));
  const count = movs.filter((m) => sel.has(m.id)).length;
  const pagos = movs.filter((m) => sel.has(m.id) && m.match?.efecto).length;
  return (
    <>
      <div className="bg-[#ECE8FD]/50 flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:px-5">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <Checkbox
            checked={all}
            onCheckedChange={(v) =>
              setSel(new Set(v ? movs.map((m) => m.id) : []))
            }
            aria-label="Seleccionar todos"
          />
          {movs.length} cruces encontrados
        </label>
        <span className="text-muted-foreground text-xs max-sm:basis-full">
          {pagos > 0 &&
            `Al confirmar se registran ${pagos} pagos de boletas pendientes.`}
        </span>
        <Button
          className="ml-auto max-sm:w-full"
          disabled={!count}
          onClick={onConfirm}
        >
          <Check /> Confirmar {count}
        </Button>
      </div>
      <div className="text-muted-foreground grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_150px_36px] gap-x-3 border-b px-5 py-2 text-[11px] font-semibold max-lg:hidden">
        <span className="w-4" />
        <span>Movimiento en el banco</span>
        <span>Registro en Facilapr</span>
        <span>Coincidencia</span>
        <span />
      </div>
      <ul className="divide-y">
        {movs.map((m) => (
          <li
            key={m.id}
            className="hover:bg-muted/30 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_150px_36px] max-lg:[&>*:nth-child(5)]:-mt-9 max-lg:[&>*:nth-child(5)]:justify-self-end"
          >
            <Checkbox
              checked={sel.has(m.id)}
              onCheckedChange={(v) => {
                const s = new Set(sel);
                if (v) s.add(m.id);
                else s.delete(m.id);
                setSel(s);
              }}
              aria-label={`Seleccionar ${m.glosa}`}
            />
            <BankLine m={m} />

            <SystemSide match={m.match!} className="max-lg:col-start-2" />
            <Confianza
              conf={m.conf}
              razon={m.razon}
              className="max-lg:col-start-2"
            />
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground hover:text-[#b3122e] size-8 max-lg:col-start-2"
              onClick={() => onReview(m)}
              title="No es este registro: enviar a Revisar"
              aria-label={`Desvincular ${m.glosa}`}
            >
              <Unlink className="size-4" />
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}

function SystemSide({
  match,
  className,
}: {
  match: Match;
  className?: string;
}) {
  return (
    <div className={cn("bg-muted/40 min-w-0 rounded-lg px-3 py-2", className)}>
      <p className="truncate text-[13px] font-semibold">{match.titulo}</p>
      <p className="text-muted-foreground truncate text-xs">
        {match.detalle}
        {match.efecto && (
          <span className="text-primary"> · {match.efecto.toLowerCase()}</span>
        )}
      </p>
    </div>
  );
}

function ReviewList({
  movs,
  onConfirm,
  onUnmatch,
}: {
  movs: Mov[];
  onConfirm: (m: Mov, op: Match) => void;
  onUnmatch: (m: Mov) => void;
}) {
  if (!movs.length) return <Empty text="Nada por revisar." />;
  return (
    <ul className="divide-y">
      {movs.map((m) => (
        <ReviewItem
          key={m.id}
          m={m}
          onConfirm={onConfirm}
          onUnmatch={onUnmatch}
        />
      ))}
    </ul>
  );
}

function ReviewItem({
  m,
  onConfirm,
  onUnmatch,
}: {
  m: Mov;
  onConfirm: (m: Mov, op: Match) => void;
  onUnmatch: (m: Mov) => void;
}) {
  const [val, setVal] = useState(m.opciones?.[0]?.id ?? "");
  const op = m.opciones?.find((o) => o.id === val);
  return (
    <li className="grid gap-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-6">
      <div>
        <BankLine m={m} />
        <p className="mt-2 ml-12 inline-flex rounded-full bg-[#fff1d6] px-2.5 py-0.5 text-xs font-semibold text-[#8a5a00]">
          {m.razon}
        </p>
      </div>
      <div className="grid gap-2">
        <RadioGroup value={val} onValueChange={(v) => setVal(v as string)} className="grid gap-2">
          {m.opciones?.map((o) => (
            <label
              key={o.id}
              htmlFor={`${m.id}-${o.id}`}
              className="has-[[data-checked]]:border-primary has-[[data-checked]]:bg-[#ECE8FD]/40 flex cursor-pointer items-start gap-3 rounded-xl border p-3"
            >
              <RadioGroupItem
                id={`${m.id}-${o.id}`}
                value={o.id}
                className="mt-0.5"
              />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold">
                  {o.titulo}
                </span>
                <span className="text-muted-foreground block text-xs">
                  {o.detalle}
                </span>
                {o.efecto && (
                  <span className="text-primary block text-xs">{o.efecto}</span>
                )}
              </span>
            </label>
          ))}
        </RadioGroup>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={!op}
            onClick={() => op && onConfirm(m, op)}
          >
            <Check /> Confirmar
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            onClick={() => onUnmatch(m)}
          >
            Ninguna de estas
          </Button>
        </div>
      </div>
    </li>
  );
}

type Resolver = {
  onSocio: (m: Mov, socioId: string) => void;
  onCaja: (m: Mov, concepto: string) => void;
  onEnlazar: (m: Mov, clave: string) => void;
  onIgnorar: (m: Mov) => void;
};

function UnmatchedList({ movs, ...hacer }: { movs: Mov[] } & Resolver) {
  if (!movs.length) return <Empty text="Todos los movimientos tienen dónde ir." />;
  return (
    <ul className="divide-y">
      {movs.map((m) => (
        <UnmatchedItem key={m.id} m={m} {...hacer} />
      ))}
    </ul>
  );
}

function UnmatchedItem({ m, onSocio, onCaja, onEnlazar, onIgnorar }: { m: Mov } & Resolver) {
  const { socios, disponibles } = useContext(ElegirCtx);
  const abono = m.monto > 0;
  const esCargoBanco = /comisi|mantenc|impuesto|iva\b/i.test(m.glosa);
  const [accion, setAccion] = useState<"socio" | "caja" | "libro">(abono ? "socio" : "caja");
  const [socio, setSocio] = useState("");
  const [concepto, setConcepto] = useState(esCargoBanco ? "Gastos bancarios" : "");
  const [clave, setClave] = useState("");
  const delMonto = disponibles.filter((i) => i.monto === m.monto);
  const elegido = socios.find((s) => s.id === socio);
  const sobra = elegido ? m.monto > elegido.deuda : false;
  const listo = accion === "socio" ? !!elegido && !sobra : accion === "caja" ? !!concepto.trim() : !!clave;
  const opciones = [
    ...(abono ? [["socio", "Es pago de un socio"] as const] : []),
    ["caja", abono ? "Otro ingreso" : "Registrar egreso"] as const,
    ...(delMonto.length ? [["libro", "Ya está anotado"] as const] : []),
  ];

  return (
    <li className="grid gap-3 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-6">
      <div>
        <BankLine m={m} />
        <p className="mt-2 ml-12 text-xs text-muted-foreground">No hay pago, boleta ni movimiento con este monto y nombre.</p>
      </div>
      <div className="grid gap-2">
        <div className="flex flex-wrap gap-1.5">
          {opciones.map(([v, t]) => (
            <button
              key={v}
              type="button"
              onClick={() => setAccion(v)}
              className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", accion === v ? "border-primary bg-[#ECE8FD] text-primary" : "text-muted-foreground hover:bg-muted")}
            >
              {t}
            </button>
          ))}
        </div>
        {accion === "socio" && (
          <Select value={socio} onValueChange={(v) => setSocio(v as string)}>
            <SelectTrigger className="h-10 w-full">
              <SelectValue>{(v: string | null) => socios.find((s) => s.id === v)?.nombre ?? "Buscar socio"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {socios
                .filter((s) => s.deuda > 0)
                .map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.nombre} · debe {clp(s.deuda)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        )}
        {accion === "caja" && <Input value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder={abono ? "Qué ingreso fue" : "Qué se pagó"} className="h-10" aria-label="Concepto" />}
        {accion === "libro" && (
          <Select value={clave} onValueChange={(v) => setClave(v as string)}>
            <SelectTrigger className="h-10 w-full">
              <SelectValue>{(v: string | null) => delMonto.find((i) => i.clave === v)?.texto ?? "Elegir registro"}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {delMonto.map((i) => (
                <SelectItem key={i.clave} value={i.clave}>
                  {dia(i.fecha)} · {i.texto}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {accion === "socio" && elegido && (
          <p className={cn("text-xs", sobra ? "text-[#b3122e]" : "text-primary")}>{sobra ? `El abono es más de lo que debe (${clp(elegido.deuda)}).` : efectoPago(m.monto, elegido)}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!listo} onClick={() => (accion === "socio" ? onSocio(m, socio) : accion === "caja" ? onCaja(m, concepto) : onEnlazar(m, clave))}>
            <Check /> Registrar y conciliar
          </Button>
          <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => onIgnorar(m)}>
            Ignorar
          </Button>
        </div>
      </div>
    </li>
  );
}

function DoneList({ movs, onUndo }: { movs: Mov[]; onUndo: (m: Mov) => void }) {
  if (!movs.length)
    return (
      <p className="text-muted-foreground p-10 text-center text-sm">
        Aún no confirmas ningún movimiento.
      </p>
    );
  return (
    <ul className="divide-y">
      {movs.map((m) => (
        <li
          key={m.id}
          className="grid items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
        >
          <BankLine m={m} />
          <p className="text-muted-foreground flex min-w-0 items-center gap-1.5 truncate text-xs max-lg:ml-12">
            <Check className="size-3.5 flex-none text-[#0b7a46]" />{" "}
            <span className="truncate">
              {m.resuelto}
              {m.por && (
                <span className="text-muted-foreground/80"> · {m.por}</span>
              )}
            </span>
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground max-lg:ml-10 max-lg:justify-self-start"
            onClick={() => onUndo(m)}
          >
            <RotateCcw /> Deshacer
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Transito({ items }: { items: ItemLibro[] }) {
  if (!items.length) return <Empty text="Todo lo del libro aparece en la cartola." />;
  return (
    <div className="p-4 sm:p-5">
      <p className="text-muted-foreground mb-3 text-sm">
        Están en el libro pero el banco aún no los muestra. No necesitas hacer
        nada: explican la diferencia y pasan al mes siguiente si no aparecen.
      </p>
      <ul className="divide-y rounded-xl border">
        {items.map((t) => (
          <li key={t.clave} className="flex items-center gap-3 px-4 py-3">
            <span className="bg-muted text-muted-foreground grid size-9 place-items-center rounded-full">
              <ArrowUpRight className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold">{t.texto}</p>
              <p className="text-muted-foreground text-xs">
                {dia(t.fecha)}{t.detalle ? ` · ${t.detalle}` : ""} · aún no está en la cartola
              </p>
            </div>
            <p className="text-sm font-bold">{clp(t.monto)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Dropzone({ mes, onFile }: { mes: string; onFile: (archivo: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files[0];
          if (f) onFile(f);
        }}
        className={cn(
          "grid place-items-center rounded-2xl border-2 border-dashed bg-white px-6 py-12 text-center transition-colors",
          over ? "border-primary bg-[#ECE8FD]/40" : "border-border",
        )}
      >
        <span className="bg-[#ECE8FD] text-primary grid size-12 place-items-center rounded-2xl">
          <Upload className="size-5" />
        </span>
        <p className="mt-4 text-lg font-bold">Sube la cartola de {mes}</p>
        <p className="text-muted-foreground mt-1 max-w-sm text-sm">
          Arrástrala aquí. Excel, CSV o PDF, tal como la descargas del banco.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button onClick={() => input.current?.click()}>
            <Upload /> Elegir archivo
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          accept=".xlsx,.xls,.csv,.pdf"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
      </div>
      <div className="rounded-2xl border bg-white p-5">
        <p className="font-bold">Qué hace el sistema</p>
        <ol className="mt-3 grid gap-3 text-sm">
          {[
            [
              "Lee cada movimiento",
              "Reconoce el formato de BancoEstado, Banco de Chile, Santander, BCI y otros.",
            ],
            [
              "Lo cruza con lo registrado",
              "Pagos en línea, comprobantes de socios, boletas pendientes y egresos de Caja.",
            ],
            [
              "Tú solo confirmas",
              "Lo seguro se confirma de una vez. Lo dudoso te lo muestra con opciones.",
            ],
          ].map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="bg-[#ECE8FD] text-primary grid size-6 flex-none place-items-center rounded-full text-xs font-bold">
                {i + 1}
              </span>
              <span>
                <span className="block font-semibold">{t}</span>
                <span className="text-muted-foreground text-xs">{d}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function Procesando() {
  const pasos = [
    "Leyendo la cartola",
    "Cruzando con pagos y boletas",
    "Cruzando con egresos de Caja",
  ];
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(
      () => setI((x) => Math.min(x + 1, pasos.length)),
      1000,
    );
    return () => clearInterval(id);
  }, [pasos.length]);
  return (
    <div
      className="mt-6 grid place-items-center rounded-2xl border bg-white px-6 py-14"
      aria-live="polite"
    >
      <ol className="grid w-full max-w-xs gap-3">
        {pasos.map((p, k) => (
          <li key={p} className="flex items-center gap-3 text-sm">
            <span
              className={cn(
                "grid size-6 place-items-center rounded-full border-2",
                k < i
                  ? "border-[#1faa63] bg-[#1faa63] text-white"
                  : k === i
                    ? "border-primary"
                    : "border-border",
              )}
            >
              {k < i ? (
                <Check className="size-3.5" strokeWidth={3} />
              ) : k === i ? (
                <span className="bg-primary size-2 animate-pulse rounded-full" />
              ) : null}
            </span>
            <span
              className={cn(
                k > i && "text-muted-foreground",
                k === i && "font-semibold",
              )}
            >
              {p}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Confianza({
  conf,
  razon,
  className,
}: {
  conf?: number;
  razon?: string;
  className?: string;
}) {
  const c = conf ?? 0;
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-2 lg:flex-col lg:items-start lg:gap-0.5",
        className,
      )}
    >
      <span
        className={cn(
          "rounded-md px-1.5 py-0.5 text-[11px] font-bold",
          c >= 95
            ? "bg-[#e7f7ee] text-[#0b7a46]"
            : "bg-[#fff1d6] text-[#8a5a00]",
        )}
      >
        {c}% coincide
      </span>
      <span className="text-muted-foreground max-w-full min-w-0 truncate text-xs">{razon}</span>
    </div>
  );
}

function Fila({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: "ok" | "warn";
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3 py-1.5",
        strong && "border-t pt-2.5",
      )}
    >
      <dt
        className={cn(
          "text-muted-foreground text-[13px]",
          strong && "text-foreground font-semibold",
        )}
      >
        {label}
      </dt>
      <dd
        className={cn(
          "text-[13px] font-semibold whitespace-nowrap",
          strong && "text-sm font-bold",
          tone === "ok" && "text-[#0b7a46]",
          tone === "warn" && "text-[#b3122e]",
        )}
      >
        {value}
      </dd>
    </div>
  );
}
