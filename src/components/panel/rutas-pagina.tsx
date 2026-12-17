"use client";

import { useCallback, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, ArrowDown, ArrowUp, Check, ChevronRight, ClipboardList, ClipboardPlus, Clock, Copy, Ellipsis, Flag, Gauge, MapPin, MapPinOff, Navigation, Pencil, Plus, RotateCcw, Route, Search, Trash2, TriangleAlert, Users, X, Loader2 } from "lucide-react";
import { marcarUbicacion } from "@/app/panel/lecturas/ubicacion-actions";
import { aprobarRuta, archivarRuta, asignarLaborARuta, consultarRutas, eliminarRuta, guardarRuta, quitarLaborDeRuta, type DatosRutas, type ResultadoRuta } from "@/app/panel/lecturas/rutas-actions";
import { Editor, guardarRutaElegida, type SocioRuta } from "@/components/panel/rutas-panel";
import { LaborDialog } from "@/components/panel/labor-dialog";
import { UbicarDialog } from "@/components/panel/ubicar-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useConfirmar } from "@/components/ui/confirmar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { MedidasRuta, RutaDelMapa } from "@/components/panel/mapa-rutas";
import { cn } from "@/lib/utils";
import type { Insumo } from "@/lib/inventario-comun";
import { TEXTO_ESTADO_LABOR, textoTipoLabor, type EstadoLabor, type RutaOpcion } from "@/lib/labores-comun";
import { reordenarAlrededor } from "@/lib/rutas-reorden";
import { NuevaOrdenDialog } from "@/components/panel/nueva-orden-dialog";
import { colorRuta, fechaCorta, ubicacionesRepetidas, medirRuta, textoKm, textoMinutos, ubicacionPorConfirmar, type LaborEnRuta, type OrdenEnParada, type RutaVista } from "@/lib/rutas-comun";

const MapaRutas = dynamic(() => import("@/components/panel/mapa-rutas").then((m) => m.MapaRutas), {
  ssr: false,
  loading: () => <div className="size-full animate-pulse bg-[#ECEAF4]" />,
});

const GRIS = "text-[#5B5970]";
const TARJETA = "rounded-2xl border border-border/70 bg-white shadow-[0_1px_2px_rgb(29_15_134/0.04),0_8px_24px_-12px_rgb(29_15_134/0.12)]";
const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

type LaborAsignable = { id: string; numero: number; titulo: string; tipo: string; fecha: string; estado: EstadoLabor };
type Pestana = "activas" | "porAprobar" | "archivadas";

const CLAVE = ["rutas-pagina"];

const iniciales = (n: string) => n.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");

const IconoLabor = ({ tipo, className }: { tipo: string; className?: string }) => (tipo === "LECTURA" ? <Gauge className={className} aria-hidden /> : <ClipboardList className={className} aria-hidden />);

/** La labor que se muestra de una ruta: la que está en curso o, si no hay, la próxima programada. */
function laborActual(ls: LaborEnRuta[]): { l: LaborEnRuta; programada: boolean } | null {
  const curso = ls.find((l) => l.estado === "EN_CURSO");
  if (curso) return { l: curso, programada: false };
  const prox = ls.filter((l) => l.estado === "PROGRAMADA").sort((a, b) => a.fecha.localeCompare(b.fecha))[0];
  return prox ? { l: prox, programada: true } : null;
}

function Avance({ hechos, total, color }: { hechos: number; total: number; color: string }) {
  const pct = total ? Math.round((hechos / total) * 100) : 0;
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-[#EFEDF7]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function RutasPagina({
  socios,
  rutas: rutasIniciales,
  laboresPorRuta: laboresIniciales,
  laboresAsignables: asignablesIniciales,
  ordenesPorSocio: ordenesIniciales,
  insumos,
  conLabores,
  esDirectiva,
  operadores,
}: {
  socios: SocioRuta[];
  rutas: RutaVista[];
  /** Los operadores del comité, para elegir el habitual de cada ruta. */
  operadores: { id: string; nombre: string }[];
  laboresPorRuta: Record<string, LaborEnRuta[]>;
  laboresAsignables: LaborAsignable[];
  /** Las órdenes en trámite de cada socio: lo que hay que hacer en su parada. */
  ordenesPorSocio: Record<string, OrdenEnParada[]>;
  insumos: Insumo[];
  /** El plan incluye Labores (desde Estándar). */
  conLabores: boolean;
  /** La directiva puede ordenar también el corte; el operador pide lo demás y la directiva lo aprueba. */
  esDirectiva: boolean;
}) {
  const router = useRouter();
  const [pestana, setPestana] = useState<Pestana>("activas");
  const [q, setQ] = useState("");
  const [selId, setSelId] = useState<string | null>(null);
  const [hoja, setHoja] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [medidas, setMedidas] = useState<Record<string, MedidasRuta>>({});
  const alMedir = useCallback((m: Record<string, MedidasRuta>) => setMedidas(m), []);
  const { confirmar, dialogo } = useConfirmar();
  const [editando, setEditando] = useState<{ id: string | null; nombre: string; ids: string[]; operadorId?: string | null } | null>(null);
  const [agregando, setAgregando] = useState<RutaVista | null>(null);
  const [asignando, setAsignando] = useState<RutaVista | null>(null);
  const [quitando, setQuitando] = useState<{ rutaId: string; labor: LaborEnRuta } | null>(null);
  const [nuevaEn, setNuevaEn] = useState<string | null>(null);
  const [ordenando, setOrdenando] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(0);
  const trabajando = ocupado > 0;

  // Los datos viven en TanStack: cada cambio se ve al instante y después se confirma con el servidor.
  const cliente = useQueryClient();
  const { data } = useQuery({
    queryKey: CLAVE,
    queryFn: () => consultarRutas(),
    initialData: { rutas: rutasIniciales, laboresPorRuta: laboresIniciales, ordenesPorSocio: ordenesIniciales, laboresAsignables: asignablesIniciales },
  });
  const { rutas, laboresPorRuta, laboresAsignables, ordenesPorSocio } = data;
  const actualizar = () => void cliente.invalidateQueries({ queryKey: CLAVE });

  // Los cambios van al servidor de a uno, en orden, para que subir y bajar rápido no se pisen.
  const cola = useRef<Promise<unknown>>(Promise.resolve());
  function cambiar(accion: () => Promise<ResultadoRuta>, o: { optimista?: (d: DatosRutas) => DatosRutas; exito?: string; bloquea?: boolean; luego?: () => void } = {}) {
    const anterior = cliente.getQueryData<DatosRutas>(CLAVE);
    if (o.optimista) cliente.setQueryData<DatosRutas>(CLAVE, (d) => (d ? o.optimista!(d) : d));
    if (o.bloquea) setOcupado((n) => n + 1);
    cola.current = cola.current.then(async () => {
      try {
        const r = await accion();
        if (r.ok) {
          if (o.exito) toast.success(o.exito);
          o.luego?.();
        } else {
          if (o.optimista && anterior) cliente.setQueryData(CLAVE, anterior);
          toast.error(r.error);
        }
      } catch {
        if (o.optimista && anterior) cliente.setQueryData(CLAVE, anterior);
        toast.error("No pudimos guardar el cambio. Revisa la conexión.");
      } finally {
        if (o.bloquea) setOcupado((n) => n - 1);
        actualizar();
      }
    });
  }
  const conRuta = (id: string, f: (r: RutaVista) => RutaVista) => (d: DatosRutas) => ({ ...d, rutas: d.rutas.map((r) => (r.id === id ? f(r) : r)) });

  // Lo recién marcado se ve al instante, sin esperar a que la página vuelva del servidor.
  const [marcadas, setMarcadas] = useState<Record<string, { lat: number; lng: number; precision: number }>>({});
  const [ubicando, setUbicando] = useState<string | null>(null);
  const porId = useMemo(() => new Map(socios.map((s) => [s.id, { ...s, ...marcadas[s.id] }])), [socios, marcadas]);
  const repetidas = useMemo(() => ubicacionesRepetidas([...porId.values()]), [porId]);
  const opciones: RutaOpcion[] = rutas.filter((r) => r.aprobada && !r.archivada).map((r) => ({
    id: r.id,
    nombre: r.nombre,
    socios: r.socioIds.flatMap((id) => {
      const x = porId.get(id);
      return x ? [{ id, nombre: x.nombre, numeroCliente: x.numeroCliente ?? null }] : [];
    }),
  }));
  const activas = rutas.filter((r) => r.aprobada && !r.archivada);
  const porAprobar = rutas.filter((r) => !r.aprobada);
  const archivadas = rutas.filter((r) => r.archivada);

  // Resumen
  const cubiertos = new Set(activas.flatMap((r) => r.socioIds.filter((id) => porId.has(id))));
  const sinRuta = socios.length - cubiertos.size;
  const sueltos = socios.filter((x) => !cubiertos.has(x.id)).map((x) => x.id);
  const cobertura = socios.length ? Math.round((cubiertos.size / socios.length) * 100) : 0;

  const buscado = sinTildes(q.trim());
  const lista = (pestana === "activas" ? activas : pestana === "porAprobar" ? porAprobar : archivadas).filter((r) => !buscado || sinTildes(r.nombre).includes(buscado));
  const sel = lista.find((r) => r.id === selId) ?? lista[0] ?? null;

  // Al mapa van las activas y, si se está mirando una por aprobar o archivada, también esa.
  const enMapa: RutaDelMapa[] = [...activas, ...(sel && !activas.some((r) => r.id === sel.id) ? [sel] : [])].map((r) => ({
    id: r.id,
    nombre: r.nombre,
    color: colorRuta(r.id),
    total: r.socioIds.length,
    paradas: r.socioIds.flatMap((id, i) => {
      const x = porId.get(id);
      return x?.lat != null && x.lng != null
        ? [
            {
              id,
              n: i + 1,
              nombre: x.nombre,
              lat: x.lat,
              lng: x.lng,
              porConfirmar: ubicacionPorConfirmar(x),
              labores: [...(ordenesPorSocio[id] ?? []).map((o) => o.texto), ...(laboresPorRuta[r.id] ?? []).filter((l) => l.socioIds.includes(id)).map((l) => `L-${l.numero} ${l.titulo}`)],
            },
          ]
        : [];
    }),
  }));

  function elegirEnMapa(id: string) {
    setQ("");
    setSelId(id);
    const r = rutas.find((x) => x.id === id);
    if (r) setPestana(r.archivada ? "archivadas" : r.aprobada ? "activas" : "porAprobar");
  }

  /** Kilómetros y tiempo de una ruta: por los caminos cuando ya se calcularon; mientras tanto, en línea recta. */
  function medir(r: RutaVista) {
    const recta = medirRuta(r.socioIds, porId);
    const km = medidas[r.id] ? medidas[r.id].metros / 1000 : recta.km;
    return { km, minutos: Math.round(r.socioIds.length * 6 + km * 4), sinUbicacion: recta.sinUbicacion };
  }

  const puntoDe = (id: string) => {
    const s = porId.get(id);
    return s?.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng } : undefined;
  };

  /** El punto se ve al instante y se guarda por detrás, sin volver a cargar la página. */
  async function marcar(socioId: string, p: { lat: number; lng: number; precision: number }) {
    const antes = marcadas[socioId];
    setMarcadas((m) => ({ ...m, [socioId]: p }));
    setUbicando(null);
    const r = await marcarUbicacion(socioId, p.lat, p.lng, p.precision, false).catch(() => ({ ok: false as const, error: "No pudimos guardar. Revisa la conexión." }));
    if (r.ok) return void toast.success("Ubicación guardada");
    setMarcadas((m) => {
      const resto = { ...m };
      if (antes) resto[socioId] = antes;
      else delete resto[socioId];
      return resto;
    });
    toast.error(r.error);
  }

  function abrir(r: RutaVista) {
    setSelId(r.id);
    if (window.matchMedia("(max-width: 1023px)").matches) setHoja(true);
  }

  function cambiarSocios(r: RutaVista, ids: string[], aviso?: string) {
    cambiar(() => guardarRuta(r.id, r.nombre, ids), { optimista: conRuta(r.id, (x) => ({ ...x, socioIds: ids })), exito: aviso });
  }

  function aprobar(r: RutaVista) {
    setPestana("activas");
    setSelId(r.id);
    cambiar(() => aprobarRuta(r.id), { optimista: conRuta(r.id, (x) => ({ ...x, aprobada: true })), exito: `«${r.nombre}» aprobada y lista para usar` });
  }

  async function borrar(r: RutaVista) {
    if (!(await confirmar({ titulo: `¿Borrar la ruta «${r.nombre}»?`, descripcion: "Los socios no se borran, solo la ruta. No se puede deshacer.", boton: "Borrar" }))) return;
    setHoja(false);
    cambiar(() => eliminarRuta(r.id), { optimista: (d) => ({ ...d, rutas: d.rutas.filter((x) => x.id !== r.id) }), exito: "Ruta borrada" });
  }

  function archivar(r: RutaVista, archivar: boolean) {
    setHoja(false);
    setPestana(archivar ? "archivadas" : "activas");
    setSelId(r.id);
    cambiar(() => archivarRuta(r.id, archivar), {
      optimista: conRuta(r.id, (x) => ({ ...x, archivada: archivar })),
      exito: archivar ? `«${r.nombre}» archivada` : `«${r.nombre}» restaurada`,
    });
  }

  function duplicar(r: RutaVista) {
    cambiar(() => guardarRuta(null, `${r.nombre} (copia)`, r.socioIds), { exito: "Ruta duplicada", bloquea: true });
  }

  function tomarLecturas(r: RutaVista) {
    guardarRutaElegida(r.id);
    router.push("/panel/lecturas/terreno");
  }

  /** Una labor en varios socios pregunta de cuáles sacarla; en uno solo, la saca directo. */
  function pedirQuitarLabor(laborId: string, rutaId: string) {
    const labor = (laboresPorRuta[rutaId] ?? []).find((l) => l.id === laborId);
    if (labor && labor.socioIds.length > 1) setQuitando({ rutaId, labor });
    else quitarLabor(laborId, rutaId);
  }

  function quitarSocios(laborId: string, rutaId: string, socioIds: string[]) {
    const todos = (laboresPorRuta[rutaId] ?? []).find((l) => l.id === laborId)?.socioIds ?? [];
    if (socioIds.length >= todos.length) return quitarLabor(laborId, rutaId);
    cambiar(() => quitarLaborDeRuta(laborId, rutaId, socioIds), { exito: socioIds.length === 1 ? "Labor quitada de 1 socio" : `Labor quitada de ${socioIds.length} socios`, luego: actualizar });
  }

  function quitarLabor(laborId: string, rutaId: string) {
    cambiar(() => quitarLaborDeRuta(laborId, rutaId), {
      optimista: (d) => ({ ...d, laboresPorRuta: { ...d.laboresPorRuta, [rutaId]: (d.laboresPorRuta[rutaId] ?? []).filter((l) => l.id !== laborId) } }),
      exito: "Labor quitada de la ruta",
    });
  }

  const detalle = (r: RutaVista, enHoja: boolean) => (
    <Detalle
      key={r.id}
      ruta={r}
      porId={porId}
      repetidas={repetidas}
      medida={medir(r)}
      tramos={medidas[r.id]?.tramos}
      hover={hover}
      onHover={setHover}
      labores={laboresPorRuta[r.id] ?? []}
      ordenesPorSocio={ordenesPorSocio}
      conLabores={conLabores}
      trabajando={trabajando}
      enHoja={enHoja}
      onCerrar={() => setHoja(false)}
      onMover={(ids) => cambiarSocios(r, ids)}
      onUbicar={(id) => {
        setHoja(false);
        setUbicando(id);
      }}
      onAgregar={() => {
        setHoja(false);
        setAgregando(r);
      }}
      onEditar={() => {
        setHoja(false);
        setEditando({ id: r.id, nombre: r.nombre, ids: r.socioIds, operadorId: r.operadorId });
      }}
      onArchivar={() => archivar(r, true)}
      onRestaurar={() => archivar(r, false)}
      onDuplicar={() => duplicar(r)}
      onBorrar={() => borrar(r)}
      onAprobar={() => aprobar(r)}
      onAsignar={() => {
        setHoja(false);
        setAsignando(r);
      }}
      onTomar={() => tomarLecturas(r)}
      onQuitarLabor={(laborId) => pedirQuitarLabor(laborId, r.id)}
      onOrdenar={setOrdenando}
    />
  );

  const nuevaRuta = (ids: string[] = []) => setEditando({ id: null, nombre: "", ids });
  const editar = (r: RutaVista) => setEditando({ id: r.id, nombre: r.nombre, ids: r.socioIds, operadorId: r.operadorId });

  return (
    <div className="@container mx-auto w-full max-w-[1680px]">
      {dialogo}
      {ordenando ? (
        <NuevaOrdenDialog
          socios={[]}
          tipos={esDirectiva ? ["CORTE", "REPOSICION", "REPARACION", "REVISION", "CAMBIO_MEDIDOR"] : ["REPOSICION", "REPARACION", "REVISION", "CAMBIO_MEDIDOR"]}
          titulo={esDirectiva ? "Ordenar un trabajo" : "Pedir a la directiva"}
          descripcion={esDirectiva ? "Va a terreno de inmediato, en esta parada de la ruta." : "La directiva la revisa y, si la aprueba, aparece en esta parada."}
          socioFijo={{ id: ordenando, nombre: porId.get(ordenando)?.nombre ?? "Socio", direccion: null, deuda: null }}
          onCerrar={() => {
            setOrdenando(null);
            actualizar();
          }}
        />
      ) : null}
      <header className="flex flex-wrap items-center gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[26px] leading-tight font-bold tracking-[-0.02em]">Rutas</h1>
          <p className="mt-1 text-[14px] text-muted-foreground">El recorrido de los socios en terreno. Lo usa quien toma las lecturas, también sin señal.</p>
        </div>
        <dl className="flex items-center divide-x rounded-xl border bg-white/80 text-[13px] shadow-sm max-md:w-full">
          <div className="px-4 py-2 max-md:flex-1">
            <dt className="text-muted-foreground">Rutas activas</dt>
            <dd className="text-[17px] font-bold">{activas.length}</dd>
          </div>
          <div className="px-4 py-2 max-md:flex-1">
            <dt className="text-muted-foreground">Socios con ruta</dt>
            <dd className="flex items-center gap-2 text-[17px] font-bold">
              {cubiertos.size}
              <span className="text-[13px] font-medium text-muted-foreground">de {socios.length}</span>
              <span className="h-1.5 w-14 overflow-hidden rounded-full bg-[#efeafe]">
                <span className="block h-full rounded-full bg-primary" style={{ width: `${cobertura}%` }} />
              </span>
            </dd>
          </div>
        </dl>
        <Button className="h-10 rounded-xl px-4" onClick={() => nuevaRuta()}>
          <Plus className="size-4" />
          Nueva ruta
        </Button>
      </header>

      {sinRuta > 0 && activas.length > 0 ? (
        <div role="note" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[#f1dca8] bg-[#fffaf0] py-2 pr-2 pl-3 text-[13.5px]">
          <span className="grid size-7 flex-none place-items-center rounded-lg bg-[#fff1d6] text-[#8a5a00]">
            <TriangleAlert className="size-4" />
          </span>
          <p className="min-w-[220px] flex-1 text-[#5c3b00]">
            <b>{sinRuta} {sinRuta === 1 ? "socio no está" : "socios no están"} en ninguna ruta.</b> <span className="text-[#7a5a1c]">No aparecen en las labores de las rutas hasta que los agregues.</span>
          </p>
          <Button variant="outline" size="sm" className="h-8 rounded-lg border-[#ecd49a] bg-white text-[#5c3b00] hover:bg-[#fff6e3]" onClick={() => nuevaRuta(sueltos)}>
            Crear ruta con ellos
            <ChevronRight className="size-4" />
          </Button>
        </div>
      ) : null}

      <div className="mt-4 grid gap-4 @4xl:h-[calc(100dvh-270px)] @4xl:min-h-[640px] @4xl:grid-cols-[280px_minmax(0,1fr)_340px] @6xl:grid-cols-[320px_minmax(0,1fr)_380px]">
        <section aria-label="Rutas" className={cn(TARJETA, "flex min-h-0 flex-col overflow-hidden")}>
          <div className="space-y-2.5 border-b p-3">
            <div role="tablist" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
              {(
                [
                  ["activas", "Activas", activas.length],
                  ["porAprobar", "Por aprobar", porAprobar.length],
                  ["archivadas", "Archivadas", archivadas.length],
                ] as const
              ).map(([k, t, n]) => (
                <button key={k} type="button" role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)} className={cn("flex h-7 items-center justify-center gap-1 rounded-md text-[12.5px] font-medium", pestana === k ? "bg-white shadow-sm" : "text-muted-foreground")}>
                  {t}
                  {n ? <span className="rounded-full bg-[#efeafe] px-1.5 text-[11px] font-bold text-primary">{n}</span> : null}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar ruta" aria-label="Buscar ruta" className="h-9 rounded-lg pl-9" />
            </div>
          </div>
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
            {lista.map((r) => (
              <FilaRuta
                key={r.id}
                ruta={r}
                on={sel?.id === r.id}
                porId={porId}
                medida={medir(r)}
                labor={conLabores ? laborActual(laboresPorRuta[r.id] ?? []) : null}
                conLabores={conLabores}
                trabajando={trabajando}
                onElegir={() => abrir(r)}
                onEditar={() => editar(r)}
                onDuplicar={() => duplicar(r)}
                onArchivar={() => archivar(r, true)}
                onRestaurar={() => archivar(r, false)}
                onAprobar={() => aprobar(r)}
                onBorrar={() => borrar(r)}
              />
            ))}
            {lista.length === 0 ? (
              <li className="flex flex-col items-center px-6 py-12 text-center">
                <span className="grid size-11 place-items-center rounded-xl bg-[#efeafe] text-primary">
                  <Route className="size-5" />
                </span>
                <p className="mt-3 text-[14px] font-semibold">{q ? "Sin resultados" : pestana === "porAprobar" ? "Nada por aprobar" : pestana === "archivadas" ? "Sin rutas archivadas" : "Aún no hay rutas"}</p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {q ? "Ninguna ruta coincide con la búsqueda." : pestana === "porAprobar" ? "Las rutas que proponga un operador llegan aquí para que las revises." : pestana === "archivadas" ? "Las rutas que archives quedan aquí y puedes reactivarlas." : "Crea un recorrido con los socios de un sector."}
                </p>
              </li>
            ) : null}
          </ul>
          <p className="border-t px-4 py-2.5 text-[12px] text-muted-foreground">Se sincronizan con el modo terreno al abrir la app.</p>
        </section>

        <section aria-label="Mapa" className={cn(TARJETA, "relative min-h-[400px] overflow-hidden bg-[#eef1e8]")}>
          <div className="absolute inset-0">
            <MapaRutas rutas={enMapa} selId={sel?.id ?? null} hover={hover} onHover={setHover} onElegir={elegirEnMapa} onMedidas={alMedir} />
          </div>
        </section>

        <aside className={cn(TARJETA, "hidden min-h-0 overflow-hidden lg:block @max-4xl:h-[640px]")}>
          {sel ? detalle(sel, false) : <div className="flex h-full items-center justify-center p-8 text-center text-sm text-muted-foreground">Elige una ruta para ver su recorrido.</div>}
        </aside>
      </div>

      {/* Detalle en el celular */}
      <Dialog open={hoja && !!sel} onOpenChange={setHoja}>
        <DialogContent showCloseButton={false} className="top-auto bottom-0 left-0 flex h-[90dvh] max-h-[90dvh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none bg-white p-0 sm:p-0 lg:hidden">
          <DialogTitle className="sr-only">{sel?.nombre ?? "Ruta"}</DialogTitle>
          {sel ? detalle(sel, true) : null}
        </DialogContent>
      </Dialog>

      {/* Crear o editar */}
      {editando ? (
        <Dialog open onOpenChange={(v) => !v && setEditando(null)}>
          <DialogContent showCloseButton={false} className="top-auto bottom-0 left-0 flex max-h-[94dvh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none bg-white p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:max-h-[90vh] sm:w-[560px] sm:max-w-[560px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-0">
            <div className="flex items-start gap-3 border-b border-[#F0EEF6] px-6 pt-5 pb-4">
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-lg font-semibold">{editando.id ? "Editar ruta" : "Nueva ruta"}</DialogTitle>
                <p className={`mt-0.5 text-[13px] ${GRIS}`}>Los socios en el orden en que se visitan.</p>
              </div>
              <DialogClose aria-label="Cerrar" className="flex size-9 items-center justify-center rounded-lg text-[#5B5970] hover:bg-[#F4F3F9]">
                <X className="size-[18px]" />
              </DialogClose>
            </div>
            <Editor socios={socios} porId={porId} inicial={editando} esAdmin operadores={operadores} enOtra={(id) => activas.find((x) => x.id !== editando.id && x.socioIds.includes(id))?.nombre ?? null} onVolver={() => {
              setEditando(null);
              actualizar();
            }} />
          </DialogContent>
        </Dialog>
      ) : null}

      {ubicando && porId.get(ubicando) ? (
        <UbicarDialog
          socio={{ id: ubicando, nombre: porId.get(ubicando)!.nombre, punto: puntoDe(ubicando) }}
          cerca={(sel?.socioIds ?? []).map(puntoDe).find(Boolean)}
          onCerrar={() => setUbicando(null)}
          onGuardar={(p) => void marcar(ubicando, p)}
        />
      ) : null}

      {agregando ? (
        <AgregarSocios
          ruta={agregando}
          socios={socios}
          enOtra={(id) => activas.find((x) => x.id !== agregando.id && x.socioIds.includes(id))?.nombre ?? null}
          onCerrar={() => setAgregando(null)}
          onAgregar={(ids, pos) => {
            const c = [...agregando.socioIds];
            c.splice(pos, 0, ...ids);
            cambiarSocios(agregando, c, ids.length === 1 ? `${porId.get(ids[0])?.nombre ?? "Socio"} agregado a la ruta` : `${ids.length} socios agregados a la ruta`);
            setAgregando(null);
          }}
        />
      ) : null}

      {asignando ? (
        <AsignarLabor
          ruta={asignando}
          socios={asignando.socioIds.flatMap((id) => {
            const x = porId.get(id);
            return x ? [{ id, nombre: x.nombre, numeroCliente: x.numeroCliente ?? null }] : [];
          })}
          labores={laboresAsignables.filter((l) => l.estado !== "HECHA" && !(laboresPorRuta[asignando.id] ?? []).some((x) => x.id === l.id))}
          onNueva={() => {
            setNuevaEn(asignando.id);
            setAsignando(null);
          }}
          onCerrar={() => {
            setAsignando(null);
            actualizar();
          }}
        />
      ) : null}
      {quitando ? (
        <QuitarLabor
          labor={quitando.labor}
          socios={quitando.labor.socioIds.flatMap((id) => {
            const x = porId.get(id);
            return x ? [{ id, nombre: x.nombre, numeroCliente: x.numeroCliente ?? null }] : [];
          })}
          onCerrar={() => setQuitando(null)}
          onQuitar={(ids) => {
            quitarSocios(quitando.labor.id, quitando.rutaId, ids);
            setQuitando(null);
          }}
        />
      ) : null}
      {nuevaEn ? (
        <LaborDialog
          key={nuevaEn}
          labor={null}
          insumos={insumos}
          rutas={opciones}
          responsables={operadores.map((o) => o.nombre)}
          rutaInicial={nuevaEn}
          onCerrar={() => {
            setNuevaEn(null);
            actualizar();
          }}
        />
      ) : null}
    </div>
  );
}

type Medida = { km: number; minutos: number; sinUbicacion: number };

function FilaRuta({
  ruta: r,
  on,
  porId,
  medida,
  labor,
  conLabores,
  trabajando,
  onElegir,
  onEditar,
  onDuplicar,
  onArchivar,
  onRestaurar,
  onAprobar,
  onBorrar,
}: {
  ruta: RutaVista;
  on: boolean;
  porId: Map<string, SocioRuta>;
  medida: Medida;
  labor: { l: LaborEnRuta; programada: boolean } | null;
  conLabores: boolean;
  trabajando: boolean;
  onElegir: () => void;
  onEditar: () => void;
  onDuplicar: () => void;
  onArchivar: () => void;
  onRestaurar: () => void;
  onAprobar: () => void;
  onBorrar: () => void;
}) {
  const color = colorRuta(r.id);
  const total = r.socioIds.length;
  const ubicados = total - medida.sinUbicacion;
  const conf = r.socioIds.filter((id) => ubicacionPorConfirmar(porId.get(id))).length;
  const chip = "flex h-5 items-center gap-1 rounded-full px-2 text-[11px] font-semibold";
  return (
    <li className={cn("group relative rounded-xl border transition-colors", on ? "border-primary/25 bg-[#f8f6ff]" : "border-transparent hover:bg-muted/50")}>
      {on ? <span aria-hidden className="absolute top-3 bottom-3 -left-px w-[3px] rounded-r" style={{ background: color }} /> : null}
      <button type="button" onClick={onElegir} aria-current={on ? "true" : undefined} className="w-full rounded-xl p-3 pr-10 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
        <span className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-9 flex-none place-items-center rounded-lg" style={{ background: `${color}18`, color }}>
            <Route className="size-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14.5px] font-semibold">{r.nombre}</span>
            <span className="block text-[12.5px] text-muted-foreground">
              {total} {total === 1 ? "socio" : "socios"}
              {medida.km > 0 ? ` · ${textoKm(medida.km)} · ${textoMinutos(medida.minutos)}` : ""}
            </span>
          </span>
        </span>
        <span className="mt-3 flex items-center justify-between text-[11.5px] text-muted-foreground">
          <span>Ubicados con GPS</span>
          <span className="font-semibold text-foreground">
            {ubicados}/{total}
          </span>
        </span>
        <span aria-hidden className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-muted">
          <span className="h-full" style={{ width: `${total ? ((ubicados - conf) / total) * 100 : 0}%`, background: color }} />
          <span className="h-full bg-[#e0a100]" style={{ width: `${total ? (conf / total) * 100 : 0}%` }} />
        </span>
        <span className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {medida.sinUbicacion > 0 ? (
            <span className={cn(chip, "bg-[#fff1d6] text-[#8a5a00]")}>
              <MapPinOff className="size-3" />
              {medida.sinUbicacion} sin ubicación
            </span>
          ) : null}
          {conf > 0 ? <span className={cn(chip, "bg-[#fff1d6] text-[#8a5a00]")}>{conf} por confirmar</span> : null}
          {!r.aprobada ? (
            <span className={cn(chip, "ml-auto bg-[#fff1d6] text-[#8a5a00]")}>Por aprobar</span>
          ) : r.archivada || !conLabores ? null : labor && !labor.programada ? (
            <span className={cn(chip, "ml-auto max-w-full bg-[#e3f9ee] text-[#0b7a46]")}>
              <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-[#1faa63]" />
              <span className="truncate">
                {textoTipoLabor(labor.l.tipo)} {labor.l.hechas}/{labor.l.paradas}
              </span>
            </span>
          ) : (
            <span className="ml-auto text-[11.5px] text-muted-foreground">{labor ? `Programada ${fechaCorta(labor.l.fecha)}` : "Sin labor"}</span>
          )}
        </span>
      </button>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button type="button" aria-label={`Más acciones de ${r.nombre}`} disabled={trabajando} className="absolute top-3 right-2 grid size-7 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100 lg:data-[popup-open]:opacity-100">
              <Ellipsis className="size-4" />
            </button>
          }
        />
        <DropdownMenuContent align="end" className="w-44">
          {r.archivada ? (
            <>
              <DropdownMenuItem onClick={onRestaurar}>
                <RotateCcw className="size-4" /> Restaurar
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onBorrar}>
                <Trash2 className="size-4" /> Eliminar
              </DropdownMenuItem>
            </>
          ) : !r.aprobada ? (
            <>
              <DropdownMenuItem onClick={onAprobar}>
                <Check className="size-4" /> Aprobar
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onEditar}>
                <Pencil className="size-4" /> Ajustar
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onBorrar}>
                <Trash2 className="size-4" /> Rechazar
              </DropdownMenuItem>
            </>
          ) : (
            <>
              <DropdownMenuItem onClick={onEditar}>
                <Pencil className="size-4" /> Editar ruta
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onDuplicar}>
                <Copy className="size-4" /> Duplicar
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onArchivar}>
                <Archive className="size-4" /> Archivar
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function Detalle({
  ruta,
  porId,
  repetidas,
  medida,
  tramos,
  hover,
  onHover,
  labores,
  ordenesPorSocio,
  conLabores,
  trabajando,
  enHoja,
  onCerrar,
  onMover,
  onUbicar,
  onAgregar,
  onEditar,
  onArchivar,
  onRestaurar,
  onDuplicar,
  onBorrar,
  onAprobar,
  onAsignar,
  onTomar,
  onQuitarLabor,
  onOrdenar,
}: {
  ruta: RutaVista;
  porId: Map<string, SocioRuta>;
  /** Arranques marcados casi en el mismo punto que el de otra persona, con el nombre de esa persona. */
  repetidas: Map<string, string>;
  medida: Medida;
  /** Metros por los caminos hasta cada socio desde el anterior. */
  tramos?: Record<string, number>;
  hover: string | null;
  onHover: (id: string | null) => void;
  labores: LaborEnRuta[];
  ordenesPorSocio: Record<string, OrdenEnParada[]>;
  conLabores: boolean;
  trabajando: boolean;
  enHoja: boolean;
  onCerrar: () => void;
  onMover: (ids: string[]) => void;
  onUbicar: (socioId: string) => void;
  onAgregar: () => void;
  onEditar: () => void;
  onArchivar: () => void;
  onRestaurar: () => void;
  onDuplicar: () => void;
  onBorrar: () => void;
  onAprobar: () => void;
  onAsignar: () => void;
  onTomar: () => void;
  onQuitarLabor: (laborId: string) => void;
  /** Crear una orden para el socio de esa parada. */
  onOrdenar: (socioId: string) => void;
}) {
  const [avance, setAvance] = useState(false);
  const movimiento = useRef(0);
  const color = colorRuta(ruta.id);
  const conLabor = conLabores && ruta.aprobada && !ruta.archivada;
  const act = conLabor ? laborActual(labores) : null;
  const editable = !ruta.archivada;
  const ids = ruta.socioIds;
  const dudosas = ids.filter((id) => ubicacionPorConfirmar(porId.get(id))).length;
  const primero = ids.find((id) => porId.get(id)?.lat != null);
  const accion = "grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted disabled:opacity-30";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-start gap-3 border-b p-4">
        <span aria-hidden className="grid size-11 flex-none place-items-center rounded-xl text-white shadow-sm" style={{ background: color }}>
          <Route className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] leading-snug font-bold">{ruta.nombre}</h2>
          <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            {ruta.operadorNombre && ruta.aprobada && !ruta.archivada ? <span className="grid size-[18px] flex-none place-items-center rounded-full bg-[#efeafe] text-[9.5px] font-bold text-primary">{iniciales(ruta.operadorNombre)}</span> : null}
            <span className="truncate">
              {ruta.archivada ? "Archivada" : !ruta.aprobada ? "Propuesta desde terreno" : (ruta.operadorNombre ?? "Sin operador")} · creada {fechaCorta(ruta.creada)}
            </span>
          </p>
        </div>
        {enHoja ? (
          <Button type="button" variant="ghost" size="icon" aria-label="Cerrar" onClick={onCerrar} className="size-9">
            <X className="size-[18px]" />
          </Button>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <dl className="grid grid-cols-3 overflow-hidden rounded-xl border">
          {(
            [
              [Users, "Socios", String(ids.length)],
              [Navigation, "Distancia", medida.km > 0 ? textoKm(medida.km) : "—"],
              [Clock, "Tiempo est.", textoMinutos(medida.minutos)],
            ] as const
          ).map(([Icono, l, v], k) => (
            <div key={l} className={cn("p-3", k > 0 && "border-l")}>
              <dt className="flex items-center gap-1 text-[11.5px] text-muted-foreground">
                <Icono className="size-3.5" aria-hidden />
                {l}
              </dt>
              <dd className="mt-1 text-[15px] font-bold">{v}</dd>
            </div>
          ))}
        </dl>

        {conLabor ? (
          <div className="mt-3 rounded-xl border p-3">
            <div className="flex items-center gap-3">
              <span aria-hidden className={cn("grid size-9 flex-none place-items-center rounded-lg", act ? "bg-[#e3f9ee] text-[#0b7a46]" : "bg-muted text-muted-foreground")}>
                <ClipboardList className="size-[18px]" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11.5px] text-muted-foreground">Labor actual</p>
                <p className="truncate text-[14px] font-semibold">{act ? act.l.titulo : "Sin labor asignada"}</p>
              </div>
              {labores.length > 0 ? (
                <Button type="button" variant="outline" size="sm" className="h-8 rounded-lg" aria-expanded={avance} onClick={() => setAvance((v) => !v)}>
                  Ver avance
                </Button>
              ) : (
                <Button type="button" size="sm" className="h-8 rounded-lg" disabled={trabajando} onClick={onAsignar}>
                  Asignar labor
                </Button>
              )}
            </div>
            {act && !act.programada ? (
              <div className="mt-3">
                <div className="flex justify-between text-[12px]">
                  <span className="text-muted-foreground">Avance</span>
                  <span className="font-semibold">
                    {act.l.hechas} de {act.l.paradas}
                  </span>
                </div>
                <div className="mt-1">
                  <Avance hechos={act.l.hechas} total={act.l.paradas} color="#1faa63" />
                </div>
              </div>
            ) : null}
            {avance && labores.length > 0 ? (
              <div className="mt-3 border-t pt-2">
                <ul>
                  {labores.map((l) => (
                    <li key={l.id} className="flex items-center gap-2 py-1">
                      <IconoLabor tipo={l.tipo} className="size-4 shrink-0 text-primary" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">
                          L-{l.numero} · {l.titulo}
                        </span>
                        <span className="block text-[11.5px] text-muted-foreground">
                          {TEXTO_ESTADO_LABOR[l.estado]} · {fechaCorta(l.fecha)} · {l.hechas}/{l.paradas}
                        </span>
                      </span>
                      <button type="button" aria-label={`Quitar ${l.titulo} de la ruta`} disabled={trabajando} onClick={() => onQuitarLabor(l.id)} className={accion}>
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="mt-2 flex gap-2">
                  <Button type="button" variant="outline" size="sm" className="h-8 flex-1 rounded-lg" disabled={trabajando} onClick={onAsignar}>
                    Asignar otra
                  </Button>
                  {act && !act.programada && act.l.tipo === "LECTURA" ? (
                    <Button type="button" size="sm" className="h-8 flex-1 rounded-lg" onClick={onTomar}>
                      Tomar lecturas
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {medida.sinUbicacion > 0 || dudosas > 0 ? (
          <div className="mt-3 flex gap-2.5 rounded-xl border border-[#f1dca8] bg-[#fffaf0] p-3 text-[12.5px] text-[#6b4a0d]">
            <MapPinOff className="mt-0.5 size-4 flex-none text-[#8a5a00]" />
            <div>
              {medida.sinUbicacion > 0 ? (
                <>
                  <p className="font-semibold text-[#5c3b00]">
                    {medida.sinUbicacion} {medida.sinUbicacion === 1 ? "socio aún sin ubicación" : "socios aún sin ubicación"}
                  </p>
                  <p className="mt-0.5">No salen en el mapa.</p>
                </>
              ) : null}
              {dudosas > 0 ? <p className="mt-0.5">{dudosas === 1 ? "1 ubicación quedó imprecisa" : `${dudosas} ubicaciones quedaron imprecisas`} y conviene marcarla de nuevo.</p> : null}
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex items-center justify-between">
          <h3 className="text-[13.5px] font-bold">
            Recorrido <span className="font-medium text-muted-foreground">· {ids.length} paradas</span>
          </h3>
          {editable ? (
            <Button type="button" variant="ghost" size="sm" className="h-8 rounded-lg px-2 text-primary hover:text-primary" disabled={trabajando} onClick={onAgregar}>
              <Plus className="size-4" />
              Agregar socio
            </Button>
          ) : null}
        </div>

        <ol className="mt-1">
          {ids.map((id, i) => {
            const s = porId.get(id);
            const ubicado = s?.lat != null;
            const metros = tramos?.[id];
            const mover = (d: number) => {
              const c = [...ids];
              [c[i], c[i + d]] = [c[i + d], c[i]];
              onMover(c);
              // Lo que sigue a la parada movida se reacomoda solo; si se mueve otra antes de terminar, este resultado se descarta.
              const mio = ++movimiento.current;
              void reordenarAlrededor(c, i + d, (x) => {
                const p = porId.get(x);
                return p?.lat != null && p.lng != null ? { lat: p.lat, lng: p.lng } : undefined;
              }).then((nuevo) => {
                if (mio !== movimiento.current || nuevo.join() === c.join()) return;
                onMover(nuevo);
                toast.message("Reordenamos el resto de la ruta alrededor de la parada que moviste.");
              });
            };
            return (
              <li key={id}>
                {metros !== undefined ? <p className="ml-[13px] border-l-2 border-dotted border-[#d5d0ea] py-0.5 pl-[22px] text-[11px] text-muted-foreground">{textoKm(metros / 1000)}</p> : null}
                <div onMouseEnter={() => ubicado && onHover(id)} onMouseLeave={() => onHover(null)} className={cn("group/p -mx-1.5 flex items-center gap-3 rounded-lg px-1.5 py-1.5", hover === id && "bg-[#f6f3ff]")}>
                  <span className={cn("grid size-7 flex-none place-items-center rounded-full text-[12px] font-bold", ubicado ? "text-white shadow-sm" : "border-2 border-dashed border-[#d9c28a] bg-white text-[#8a5a00]")} style={ubicado ? { background: color } : undefined}>
                    {id === primero && i === 0 ? <Flag className="size-3.5" /> : i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold">
                      {s?.nombre ?? "Socio"}
                      {s?.numeroCliente ? <span className="ml-1.5 text-[11.5px] font-normal text-muted-foreground">N.º {s.numeroCliente}</span> : null}
                    </p>
                    {(ordenesPorSocio[id] ?? []).map((o) => (
                      <p key={o.id} className={cn("truncate text-[12px] font-semibold", o.urgente ? "text-[#b3122e]" : "text-[#8a5a00]")}>
                        {o.texto}
                      </p>
                    ))}
                    {!ubicado ? (
                      <button type="button" onClick={() => onUbicar(id)} className="flex items-center gap-1 text-[11.5px] font-semibold text-primary hover:underline">
                        <MapPinOff className="size-3" />
                        Marcar ubicación
                      </button>
                    ) : repetidas.has(id) ? (
                      <button type="button" onClick={() => onUbicar(id)} className="flex max-w-full items-center gap-1 text-left text-[11.5px] font-semibold text-[#8a5a00] hover:underline">
                        <TriangleAlert className="size-3 shrink-0" />
                        <span className="truncate">Mismo punto que {repetidas.get(id)} · Corregir</span>
                      </button>
                    ) : ubicacionPorConfirmar(s) ? (
                      <button type="button" onClick={() => onUbicar(id)} className="flex items-center gap-1 text-[11.5px] font-semibold text-primary hover:underline">
                        <MapPin className="size-3" />
                        Corregir · ±{s?.precision} m
                      </button>
                    ) : (
                      <p className="flex items-center gap-1 text-[11.5px] text-muted-foreground">
                        <MapPin className="size-3" />
                        {i === 0 ? "Inicio del recorrido" : "Ubicación confirmada"}
                        <span aria-hidden>·</span>
                        <button type="button" onClick={() => onUbicar(id)} className="font-semibold text-primary hover:underline">
                          Corregir
                        </button>
                      </p>
                    )}
                  </div>
                  <button type="button" aria-label={`Ordenar un trabajo en ${s?.nombre ?? "socio"}`} title="Ordenar un trabajo aquí" onClick={() => onOrdenar(id)} className={accion}>
                    <ClipboardPlus className="size-3.5" />
                  </button>
                  {editable ? (
                    <span className="flex shrink-0 lg:hidden lg:group-focus-within/p:flex lg:group-hover/p:flex">
                      <button type="button" aria-label={`Subir a ${s?.nombre ?? "socio"}`} disabled={i === 0 || trabajando} onClick={() => mover(-1)} className={accion}>
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button type="button" aria-label={`Bajar a ${s?.nombre ?? "socio"}`} disabled={i === ids.length - 1 || trabajando} onClick={() => mover(1)} className={accion}>
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button type="button" aria-label={`Quitar a ${s?.nombre ?? "socio"}`} disabled={ids.length === 1 || trabajando} onClick={() => onMover(ids.filter((x) => x !== id))} className={accion}>
                        <X className="size-3.5" />
                      </button>
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flex items-center gap-1 border-t p-3">
        {ruta.archivada ? (
          <>
            <Button type="button" variant="outline" onClick={onBorrar} disabled={trabajando} className="h-9 rounded-lg text-[#A32020]">
              <Trash2 className="size-4" />
              Eliminar
            </Button>
            <Button type="button" onClick={onRestaurar} disabled={trabajando} className="ml-auto h-9 rounded-lg">
              <RotateCcw className="size-4" />
              Restaurar
            </Button>
          </>
        ) : ruta.aprobada ? (
          <>
            <Button type="button" variant="ghost" size="icon" aria-label="Duplicar ruta" title="Duplicar ruta" disabled={trabajando} onClick={onDuplicar} className="size-9 rounded-lg">
              <Copy className="size-4" />
            </Button>
            <Button type="button" variant="ghost" size="icon" aria-label="Archivar ruta" title="Archivar ruta" disabled={trabajando} onClick={onArchivar} className="size-9 rounded-lg">
              <Archive className="size-4" />
            </Button>
            <Button type="button" variant="outline" className="ml-auto h-9 rounded-lg" disabled={trabajando} onClick={onEditar}>
              <Pencil className="size-4" />
              Editar ruta
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" onClick={onEditar} disabled={trabajando} className="h-9 rounded-lg">
              <Pencil className="size-4" />
              Ajustar
            </Button>
            <Button type="button" variant="outline" onClick={onBorrar} disabled={trabajando} className="ml-auto h-9 rounded-lg text-[#A32020]">
              Rechazar
            </Button>
            <Button type="button" onClick={onAprobar} disabled={trabajando} className="h-9 rounded-lg">
              {trabajando ? <Loader2 className="animate-spin" /> : <Check className="size-4" />}
              Aprobar
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/** Suma un socio al recorrido de la ruta, en la posición que se elija. */
function AgregarSocios({
  ruta,
  socios,
  enOtra,
  onCerrar,
  onAgregar,
}: {
  ruta: RutaVista;
  socios: SocioRuta[];
  enOtra: (id: string) => string | null;
  onCerrar: () => void;
  onAgregar: (ids: string[], posicion: number) => void;
}) {
  const [q, setQ] = useState("");
  const [socioId, setSocioId] = useState<string | null>(null);
  const [pos, setPos] = useState("fin");
  const porId = useMemo(() => new Map(socios.map((s) => [s.id, s])), [socios]);
  const yaEsta = new Set(ruta.socioIds);

  const t = sinTildes(q.trim());
  const disponibles = socios.filter((s) => !yaEsta.has(s.id) && (!t || sinTildes(`${s.nombre} ${s.numeroCliente ?? ""}`).includes(t)));
  const listo = socioId !== null;
  const indice = pos === "fin" ? ruta.socioIds.length : pos === "inicio" ? 0 : Number(pos) + 1;

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent showCloseButton={false} className="top-auto bottom-0 left-0 flex h-[88dvh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none bg-white p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:h-[min(600px,90vh)] sm:w-[520px] sm:max-w-[520px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-0">
        <div className="flex items-start gap-3 border-b border-[#F0EEF6] px-6 pt-5 pb-4">
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg font-semibold">Agregar a la ruta</DialogTitle>
            <p className={`mt-0.5 text-[13px] ${GRIS}`}>
              {ruta.nombre} · hoy tiene {ruta.socioIds.length} {ruta.socioIds.length === 1 ? "socio" : "socios"}
            </p>
          </div>
          <DialogClose aria-label="Cerrar" className="flex size-9 items-center justify-center rounded-lg text-[#5B5970] hover:bg-[#F4F3F9]">
            <X className="size-[18px]" />
          </DialogClose>
        </div>

          <>
            <div className="px-6 py-3">
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8B89A0]" />
                <Input aria-label="Buscar socio" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o N° de cliente" className="h-10 rounded-lg border-[#E4E1F0] pl-9 shadow-none" />
              </div>
            </div>
            <ul role="radiogroup" aria-label="Socio" className="min-h-0 flex-1 overflow-y-auto px-4 pb-2">
              {disponibles.slice(0, 100).map((s) => {
                const on = socioId === s.id;
                const otra = enOtra(s.id);
                return (
                  <li key={s.id}>
                    <button type="button" role="radio" aria-checked={on} onClick={() => setSocioId(s.id)} className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${on ? "bg-[#F4F1FF] ring-1 ring-[#C9BCFB]" : "hover:bg-[#F8F7FC]"}`}>
                      <span aria-hidden className={`flex size-4 shrink-0 rounded-full border ${on ? "border-[5px] border-[#3A0CE3]" : "border-[#CFCBE0]"}`} />
                      <span className="min-w-0 flex-1 truncate text-[14px] font-medium">
                        {s.nombre}
                        {s.numeroCliente ? <span className={`ml-1.5 text-xs font-normal ${GRIS}`}>N° {s.numeroCliente}</span> : null}
                      </span>
                      {otra ? <span className="shrink-0 rounded-full bg-[#F4F3F9] px-2 py-0.5 text-[11px] font-medium text-[#46435C]">{otra}</span> : null}
                    </button>
                  </li>
                );
              })}
              {disponibles.length === 0 ? <li className={`px-4 py-8 text-center text-sm ${GRIS}`}>{q.trim() ? "Ningún socio coincide." : "Todos los socios ya están en la ruta."}</li> : null}
            </ul>
          </>

        <div className="flex flex-col gap-3 border-t border-[#F0EEF6] bg-[#FAFAFD] px-6 py-3.5 sm:flex-row sm:items-center">
          <label className="flex min-w-0 flex-1 items-center gap-2">
            <span className={`shrink-0 text-[13px] ${GRIS}`}>Ubicar</span>
            <select aria-label="Posición en el recorrido" value={pos} onChange={(e) => setPos(e.target.value)} className="h-10 min-w-0 flex-1 rounded-lg border border-[#E4E1F0] bg-white px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <option value="fin">Al final del recorrido</option>
              <option value="inicio">Al inicio</option>
              {ruta.socioIds.slice(0, -1).map((id, i) => (
                <option key={id} value={String(i)}>
                  Después de {i + 1}. {porId.get(id)?.nombre ?? "socio"}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button type="button" variant="outline" onClick={onCerrar} className="h-10 rounded-lg border-[#E4E1F0] bg-white font-semibold">
              Cancelar
            </Button>
            <Button type="button" disabled={!listo} onClick={() => socioId && onAgregar([socioId], indice)} className="h-10 rounded-lg px-4 font-semibold">
              Agregar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Elegir de qué socios de la ruta se saca una labor. */
function QuitarLabor({ labor, socios, onQuitar, onCerrar }: { labor: LaborEnRuta; socios: { id: string; nombre: string; numeroCliente: string | null }[]; onQuitar: (ids: string[]) => void; onCerrar: () => void }) {
  const [elegidos, setElegidos] = useState<string[]>(() => socios.map((s) => s.id));
  const todos = elegidos.length === socios.length;
  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent showCloseButton={false} className="top-auto bottom-0 left-0 flex max-h-[90dvh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none bg-white p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[480px] sm:max-w-[480px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-0">
        <div className="flex items-start gap-3 border-b border-[#F0EEF6] px-6 pt-5 pb-4">
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg leading-snug font-semibold">Quitar labor</DialogTitle>
            <p className={`mt-0.5 truncate text-[13px] ${GRIS}`}>
              L-{labor.numero} · {labor.titulo}
            </p>
          </div>
          <DialogClose aria-label="Cerrar" className="flex size-9 items-center justify-center rounded-lg text-[#5B5970] hover:bg-[#F4F3F9]">
            <X className="size-[18px]" />
          </DialogClose>
        </div>
        <div className="flex items-center justify-between gap-2 px-6 py-2 text-[13px]">
          <span className="font-semibold">Socios</span>
          <span className={`tabular-nums ${GRIS}`}>
            {elegidos.length} de {socios.length}
          </span>
          <button type="button" onClick={() => setElegidos(todos ? [] : socios.map((s) => s.id))} className="font-semibold text-[#2A07A8] hover:underline">
            {todos ? "Ninguno" : "Todos"}
          </button>
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-[#F3F1F8] overflow-y-auto border-t border-[#F3F1F8]">
          {socios.map((s) => (
            <li key={s.id}>
              <label className="flex min-h-10 cursor-pointer items-center gap-2.5 px-6 text-sm hover:bg-[#FAF8FF]">
                <input type="checkbox" checked={elegidos.includes(s.id)} onChange={(e) => setElegidos((l) => (e.target.checked ? [...l, s.id] : l.filter((x) => x !== s.id)))} className="size-4 accent-[#3A0CE3]" />
                <span className="min-w-0 flex-1 truncate">{s.nombre}</span>
                {s.numeroCliente ? <span className={`shrink-0 text-xs tabular-nums ${GRIS}`}>N° {s.numeroCliente}</span> : null}
              </label>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-end gap-3 border-t border-[#F0EEF6] bg-[#FAFAFD] px-6 py-3.5">
          <Button type="button" variant="outline" onClick={onCerrar} className="h-11 rounded-xl border-[#E4E1F0] bg-white font-semibold">
            Cancelar
          </Button>
          <Button type="button" onClick={() => onQuitar(elegidos)} disabled={elegidos.length === 0} className="h-11 rounded-xl px-5 font-semibold">
            Quitar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Elegir la labor que va a recorrer la ruta: una que ya existe o una nueva. */
function AsignarLabor({ ruta, socios, labores, onNueva, onCerrar }: { ruta: RutaVista; socios: { id: string; nombre: string; numeroCliente: string | null }[]; labores: LaborAsignable[]; onNueva: () => void; onCerrar: () => void }) {
  const [laborId, setLaborId] = useState<string | null>(null);
  // Los socios de la ruta donde se hará: todos al empezar.
  const [elegidos, setElegidos] = useState<string[]>(() => socios.map((s) => s.id));
  const [q, setQ] = useState("");
  const [trabajando, iniciar] = useTransition();
  const t = sinTildes(q.trim());
  const lista = labores.filter((l) => !t || sinTildes(`L-${l.numero} ${l.titulo} ${textoTipoLabor(l.tipo)}`).includes(t));

  function asignar() {
    if (!laborId) return;
    iniciar(async () => {
      const r = await asignarLaborARuta(laborId, ruta.id, elegidos);
      if (r.ok) {
        toast.success(elegidos.length === 1 ? "Labor asignada a 1 socio" : `Labor asignada a ${elegidos.length} socios`);
        onCerrar();
      } else toast.error(r.error);
    });
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onCerrar()}>
      <DialogContent showCloseButton={false} className="top-auto bottom-0 left-0 flex h-[90dvh] max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none bg-white p-0 sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:h-[min(620px,90vh)] sm:w-[560px] sm:max-w-[560px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:p-0">
        <div className="flex items-start gap-3 border-b border-[#F0EEF6] px-6 pt-5 pb-4">
          <span aria-hidden className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: colorRuta(ruta.id) }}>
            <Route className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg leading-snug font-semibold">Asignar labor</DialogTitle>
            <p className={`mt-0.5 text-[13px] ${GRIS}`}>{ruta.nombre}</p>
          </div>
          <DialogClose aria-label="Cerrar" className="flex size-9 items-center justify-center rounded-lg text-[#5B5970] hover:bg-[#F4F3F9]">
            <X className="size-[18px]" />
          </DialogClose>
        </div>

        <div className="px-6 py-3">
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8B89A0]" />
            <Input aria-label="Buscar labor" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar labor" className="h-10 rounded-lg border-[#E4E1F0] pl-9 shadow-none" />
          </div>
        </div>

        <ul role="radiogroup" aria-label="Labor" className="min-h-0 flex-1 space-y-2 overflow-y-auto px-6 pb-4">
          <li>
            <button type="button" onClick={onNueva} className="flex w-full items-center gap-3 rounded-xl border border-dashed border-[#C9BCFB] p-3 text-left hover:bg-[#FBFAFF]">
              <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#ECE8FD] text-[#3A0CE3]">
                <Plus className="size-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-[#2A07A8]">Nueva labor con esta ruta</span>
                <span className={`block text-xs ${GRIS}`}>Se crea aquí y aparece también en Labores</span>
              </span>
            </button>
          </li>
          <li className="px-1 pt-2 text-xs font-semibold tracking-wide text-[#8F8CA3] uppercase">O una labor que ya existe</li>
          {lista.map((l) => {
            const on = laborId === l.id;
            return (
              <li key={l.id}>
                <button type="button" role="radio" aria-checked={on} onClick={() => setLaborId(l.id)} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left ${on ? "border-[#3A0CE3] bg-[#F7F5FF] ring-1 ring-[#3A0CE3]" : "border-[#ECEAF4] hover:bg-[#FBFAFE]"}`}>
                  <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#ECE8FD] text-[#3A0CE3]">
                    <IconoLabor tipo={l.tipo} className="size-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[14px] font-semibold ${on ? "text-[#2A07A8]" : ""}`}>{l.titulo}</span>
                    <span className={`block truncate text-xs ${GRIS}`}>
                      L-{l.numero} · {textoTipoLabor(l.tipo)} · {fechaCorta(l.fecha)}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${l.estado === "EN_CURSO" ? "bg-[#FFF3E5] text-[#8F4400]" : "bg-[#E2F2FC] text-[#0A5F91]"}`}>{TEXTO_ESTADO_LABOR[l.estado]}</span>
                </button>
              </li>
            );
          })}
          {lista.length === 0 ? <li className={`py-8 text-center text-sm ${GRIS}`}>{q.trim() ? "Ninguna labor coincide." : "No hay otras labores por asignar."}</li> : null}
        </ul>

        {socios.length > 0 ? (
          <div className="border-t border-[#F0EEF6]">
            <div className="flex items-center justify-between gap-2 px-6 py-2 text-[13px]">
              <span className="font-semibold">Socios</span>
              <span className={`tabular-nums ${GRIS}`}>
                {elegidos.length} de {socios.length}
              </span>
              <button type="button" onClick={() => setElegidos(elegidos.length === socios.length ? [] : socios.map((s) => s.id))} className="font-semibold text-[#2A07A8] hover:underline">
                {elegidos.length === socios.length ? "Ninguno" : "Todos"}
              </button>
            </div>
            <ul className="max-h-40 divide-y divide-[#F3F1F8] overflow-y-auto border-t border-[#F3F1F8]">
              {socios.map((s) => (
                <li key={s.id}>
                  <label className="flex min-h-10 cursor-pointer items-center gap-2.5 px-6 text-sm hover:bg-[#FAF8FF]">
                    <input type="checkbox" checked={elegidos.includes(s.id)} onChange={(e) => setElegidos((l) => (e.target.checked ? [...l, s.id] : l.filter((x) => x !== s.id)))} className="size-4 accent-[#3A0CE3]" />
                    <span className="min-w-0 flex-1 truncate">{s.nombre}</span>
                    {s.numeroCliente ? <span className={`shrink-0 text-xs tabular-nums ${GRIS}`}>N° {s.numeroCliente}</span> : null}
                  </label>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-3 border-t border-[#F0EEF6] bg-[#FAFAFD] px-6 py-3.5">
          <Button type="button" variant="outline" onClick={onCerrar} disabled={trabajando} className="h-11 rounded-xl border-[#E4E1F0] bg-white font-semibold">
            Cancelar
          </Button>
          <Button type="button" onClick={asignar} disabled={trabajando || !laborId || elegidos.length === 0} className="h-11 rounded-xl px-5 font-semibold">
            {trabajando ? <Loader2 className="animate-spin" /> : <Check className="size-4" />}
            Asignar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
