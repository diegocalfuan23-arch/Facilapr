import { and, count, desc, eq, gte, inArray, max } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisosTransferencia, incidentes, lecturas, mensajesSocio, ordenes, rutas, socios } from "@/lib/db/schema";
import { PREFERENCIAS_INICIALES, type Aviso, type Categoria, type PreferenciasAvisos } from "@/lib/avisos-comun";
import { estadosDe, preferenciasDe } from "@/lib/estado-avisos";
import { aprobadasPorSocio, consumoContra, promedioDe, type LecturaCalculo } from "@/lib/lecturas-calculos";
import { ultimasNotificaciones } from "@/lib/notificaciones";
import { formatearRut } from "@/lib/formato";
import { listarSolicitudes } from "@/lib/solicitudes-socios";
import type { AccesoFila } from "@/lib/solicitudes-comun";
import { ordenesDelComite } from "@/lib/ordenes-datos";
import { puede, type Plan } from "@/lib/planes";

export type Rol = "ADMIN" | "OPERADOR" | "TESORERO" | "REVISOR" | "SECRETARIO";
export type DatosCampana = {
  insignias: Record<string, number>;
  /** Del más nuevo al más antiguo, sin los archivados. */
  avisos: Aviso[];
  preferencias: PreferenciasAvisos;
  /** Los tipos de aviso que le pueden llegar a quien mira. */
  categorias: Categoria[];
  /** Falta crear la tabla de lo leído y archivado: mientras tanto, lo leído queda en el navegador. */
  sinTabla: boolean;
};

type Pendiente = Omit<Aviso, "cuando" | "leida"> & { cuando?: number };

function categoriasDe(rol: Rol, plan: Plan): Categoria[] {
  if (rol === "ADMIN") return [...(puede(plan, "incidentes") ? (["incidentes"] as const) : []), "accesos", "ordenes", "lecturas", "mensajes", "pagos", "boletas"];
  if (rol === "SECRETARIO") return ["lecturas", "mensajes", "pagos", "boletas"];
  if (rol === "TESORERO") return ["pagos"];
  return rol === "OPERADOR" ? ["ordenes"] : [];
}

/** Los avisos de lo que ya pasó, según su tipo. */
const EVENTOS: Record<string, { cat: Categoria; accion: string }> = {
  PAGO_ONLINE: { cat: "pagos", accion: "Ver pago" },
  RECARGA: { cat: "mensajes", accion: "Ver saldo" },
  BOLETAS: { cat: "boletas", accion: "Ver boletas" },
};

/** Lecturas por aprobar con más del doble del consumo habitual del socio (la misma regla que avisa en terreno), de mayor a menor. */
async function consumosAltos(aprId: string) {
  const pendientes = await db
    .select({ id: lecturas.id, socioId: lecturas.socioId, nombre: socios.nombre, valor: lecturas.valor, medidorCambiado: lecturas.medidorCambiado, finalAnterior: lecturas.lecturaFinalAnterior, creada: lecturas.createdAt })
    .from(lecturas)
    .innerJoin(socios, eq(lecturas.socioId, socios.id))
    .where(and(eq(socios.aprId, aprId), eq(lecturas.estado, "PENDIENTE")))
    .orderBy(desc(lecturas.createdAt))
    .limit(500);
  if (pendientes.length === 0) return [];
  const hoy = new Date();
  const desde = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - 8, 1)).toISOString().slice(0, 7);
  const previas = await db
    .select({ id: lecturas.id, socioId: lecturas.socioId, periodo: lecturas.periodo, valor: lecturas.valor, medidorCambiado: lecturas.medidorCambiado, finalAnterior: lecturas.lecturaFinalAnterior })
    .from(lecturas)
    .where(and(inArray(lecturas.socioId, [...new Set(pendientes.map((p) => p.socioId))]), eq(lecturas.estado, "APROBADA"), gte(lecturas.periodo, desde)));
  const aprobadas = aprobadasPorSocio<LecturaCalculo>(previas.map((l) => ({ ...l, estado: "APROBADA" as const, inicial: false, anterior: null })));
  return pendientes
    .flatMap((p) => {
      const base = aprobadas.get(p.socioId)?.at(-1)?.valor;
      const promedio = promedioDe(p.socioId, aprobadas);
      if (base === undefined || !promedio) return [];
      const veces = consumoContra(p, base) / promedio;
      return veces > 2 ? [{ id: p.id, nombre: p.nombre, veces, cuando: p.creada.getTime() }] : [];
    })
    .sort((a, b) => b.veces - a.veces);
}

/**
 * Lo que mira la campana del encabezado y los números del menú lateral: lo que espera una acción de quien mira y lo que
 * ya pasó (un pago en línea, una recarga…). El panel lo calcula al cargar y la campana lo vuelve a pedir sola.
 */
export async function datosCampana({ apr, rol, userId, todos = false }: { apr: { id: string; plan: string }; rol: Rol; userId: string; /** También los tipos que apagó en el panel (para los correos). */ todos?: boolean }): Promise<DatosCampana> {
  const revisor = rol === "REVISOR";
  const esOperador = rol === "OPERADOR";

  // El tesorero no tiene cortes ni solicitudes: sin números en su menú.
  // Lo que espera acción: el operador, órdenes por hacer; la directiva, solicitudes por
  // resolver y evidencias por dar de alta. Si la consulta falla, simplemente no hay número.
  const insignias: Record<string, number> = {};
  // Cuándo llegó lo último de cada cosa: así la campana sabe si hay algo nuevo aunque la cantidad sea la misma.
  const ultima: Record<string, number | undefined> = {};
  if (rol !== "TESORERO" && !revisor) try {
    const [f] = await db
      .select({ n: count(), ultima: max(ordenes.createdAt) })
      .from(ordenes)
      .where(
        and(
          eq(ordenes.aprId, apr.id),
          inArray(ordenes.estado, esOperador ? ["EN_TRAMITE"] : ["SOLICITADA", "POR_CONFIRMAR"])
        )
      );
    // Al operador no se le cuentan las que le tocan a otro.
    const ajenas = esOperador && f?.n ? (await ordenesDelComite(apr.id, ["EN_TRAMITE"])).filter((o) => o.operadorId && o.operadorId !== userId).length : 0;
    ultima.ordenes = f?.ultima?.getTime();
    insignias[esOperador ? "/panel/ordenes" : "/panel/cortes"] = Math.max(0, (f?.n ?? 0) - ajenas);
  } catch {
    // Sin número en el menú.
  }

  // Rutas que propuso un operador y esperan la autorización del administrador.
  if (rol === "ADMIN") {
    try {
      const [r] = await db
        .select({ n: count(), ultima: max(rutas.createdAt) })
        .from(rutas)
        .where(and(eq(rutas.aprId, apr.id), eq(rutas.aprobada, false)));
      ultima.rutas = r?.ultima?.getTime();
      insignias["/panel/rutas"] = r?.n ?? 0;
    } catch {
      // Sin número en el menú.
    }
  }

  // Solicitudes que esperan a la directiva: pedidos de acceso y de clave nueva.
  let accesos: AccesoFila[] = [];
  if (rol === "ADMIN") {
    try {
      accesos = await listarSolicitudes(apr.id, true);
      insignias["/panel/socios/solicitudes"] = accesos.length;
    } catch {
      // Sin número en el menú.
    }
  }

  // La campana junta lo que espera una acción, con los mismos números del menú lateral.
  const pendientes: Pendiente[] = [];
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  // Cada socio que pide entrar va por su nombre; si son muchos, los tres últimos y el resto junto.
  const alAcceso = { cat: "accesos" as const, accion: "Revisar", href: "/panel/socios/solicitudes" };
  for (const s of accesos.slice(0, 3)) {
    const quien = s.socio?.nombre ?? `RUT ${formatearRut(s.rut)}`;
    pendientes.push({
      ...alAcceso,
      id: `acceso-${s.id}`,
      titulo: s.tipo === "acceso" ? `${quien} pide acceso` : `${quien} no puede entrar`,
      sub: s.socio ? (s.tipo === "acceso" ? "Portal de socios" : (s.motivo ?? "Pide una clave nueva")) : "No está en el padrón",
      accion: s.socio && s.tipo === "clave" ? "Enviar enlace" : "Revisar",
      cuando: s.updatedAt.getTime(),
    });
  }
  if (accesos.length > 3) pendientes.push({ ...alAcceso, id: "accesos", titulo: plural(accesos.length - 3, "acceso más por resolver", "accesos más por resolver"), sub: "Pedidos de acceso y de clave", cuando: accesos[3].updatedAt.getTime() });
  if ((insignias["/panel/cortes"] ?? 0) > 0) {
    const n = insignias["/panel/cortes"];
    pendientes.push({ id: "cortes", cat: "ordenes", accion: "Revisar", titulo: plural(n, "orden por resolver", "órdenes por resolver"), sub: "Cortes y reposiciones", href: "/panel/cortes", cuando: ultima.ordenes });
  }
  if ((insignias["/panel/ordenes"] ?? 0) > 0) {
    const n = insignias["/panel/ordenes"];
    pendientes.push({ id: "ordenes", cat: "ordenes", accion: "Ir a órdenes", titulo: plural(n, "orden por hacer", "órdenes por hacer"), sub: "Trabajos de terreno", href: "/panel/ordenes", cuando: ultima.ordenes });
  }
  if ((insignias["/panel/rutas"] ?? 0) > 0) {
    const n = insignias["/panel/rutas"];
    pendientes.push({ id: "rutas", cat: "ordenes", accion: "Revisar", titulo: plural(n, "ruta por autorizar", "rutas por autorizar"), sub: "Propuestas de un operador", href: "/panel/rutas", cuando: ultima.rutas });
  }

  // Más cosas que esperan a la directiva, para la campana (no se muestran en el menú): lecturas por aprobar, mensajes
  // sin leer y transferencias por revisar. Si una consulta falla, simplemente no aparece.
  const extras: Pendiente[] = [];
  const cuenta = async (q: Promise<{ n: number; ultima: Date | null }[]>) => {
    try {
      const [f] = await q;
      return { n: f?.n ?? 0, cuando: f?.ultima?.getTime() };
    } catch {
      return { n: 0, cuando: undefined };
    }
  };
  if (rol === "ADMIN" && puede(apr.plan as Plan, "incidentes")) {
    try {
      const abiertos = await db
        .select({ id: incidentes.id, titulo: incidentes.titulo, lugar: incidentes.lugar, numero: incidentes.numero, prioridad: incidentes.prioridad, creado: incidentes.createdAt })
        .from(incidentes)
        .where(and(eq(incidentes.aprId, apr.id), eq(incidentes.estado, "ABIERTO")))
        .orderBy(desc(incidentes.createdAt))
        .limit(20);
      for (const i of abiertos)
        extras.push({ id: `incidente-${i.id}`, cat: "incidentes", titulo: i.titulo, sub: [`Incidente I-${i.numero}`, i.lugar].filter(Boolean).join(" · "), accion: "Ver incidente", href: "/panel/incidentes", cuando: i.creado.getTime(), urgente: i.prioridad === "ALTA" });
    } catch {
      // Sin incidentes en la campana.
    }
  }
  if (rol === "ADMIN" || rol === "SECRETARIO") {
    const { n: nLecturas, cuando } = await cuenta(
      db.select({ n: count(), ultima: max(lecturas.createdAt) }).from(lecturas).innerJoin(socios, eq(lecturas.socioId, socios.id)).where(and(eq(socios.aprId, apr.id), eq(lecturas.estado, "PENDIENTE")))
    );
    if (nLecturas > 0) extras.push({ id: "lecturas", cat: "lecturas", accion: "Revisar", titulo: `${nLecturas} ${nLecturas === 1 ? "lectura por aprobar" : "lecturas por aprobar"}`, sub: "Cargadas desde terreno", href: "/panel/lecturas", cuando });
    if (nLecturas > 0)
      try {
        for (const c of (await consumosAltos(apr.id)).slice(0, 3))
          extras.push({ id: `consumo-${c.id}`, cat: "lecturas", titulo: `Consumo ${c.veces.toLocaleString("es-CL", { maximumFractionDigits: c.veces < 10 ? 1 : 0 })} veces lo normal`, sub: `${c.nombre} · posible fuga interna`, accion: "Revisar", href: "/panel/lecturas", cuando: c.cuando, urgente: true });
      } catch {
        // Sin el aviso de consumo alto; la lectura igual aparece por aprobar.
      }
    if (puede(apr.plan as Plan, "chat")) {
      const { n: nMensajes, cuando } = await cuenta(
        db.select({ n: count(), ultima: max(mensajesSocio.createdAt) }).from(mensajesSocio).innerJoin(socios, eq(mensajesSocio.socioId, socios.id)).where(and(eq(socios.aprId, apr.id), eq(mensajesSocio.remitente, "SOCIO"), eq(mensajesSocio.leidoPorDirectiva, false)))
      );
      if (nMensajes > 0) extras.push({ id: "mensajes", cat: "mensajes", accion: "Abrir chat", titulo: `${nMensajes} ${nMensajes === 1 ? "mensaje nuevo" : "mensajes nuevos"}`, sub: "De socios, sin leer", href: "/panel/conversaciones", cuando });
    }
  }
  if (rol === "ADMIN" || rol === "SECRETARIO" || rol === "TESORERO") {
    const { n: nTransf, cuando } = await cuenta(db.select({ n: count(), ultima: max(avisosTransferencia.createdAt) }).from(avisosTransferencia).where(and(eq(avisosTransferencia.aprId, apr.id), eq(avisosTransferencia.estado, "PENDIENTE"))));
    if (nTransf > 0) extras.push({ id: "transferencias", cat: "pagos", accion: "Revisar", titulo: `${nTransf} ${nTransf === 1 ? "transferencia por revisar" : "transferencias por revisar"}`, sub: "Comprobantes que enviaron los socios", href: "/panel/pagos", cuando });
  }
  pendientes.push(...extras);

  const categorias = categoriasDe(rol, apr.plan as Plan);
  if (categorias.length === 0) return { insignias, avisos: [], preferencias: PREFERENCIAS_INICIALES, categorias, sinTabla: false };

  // Lo que ya pasó (un pago en línea…), con si esta persona ya lo vio. Lo ven quienes trabajan con los pagos.
  const verEventos = rol === "ADMIN" || rol === "TESORERO" || rol === "SECRETARIO";
  const [eventos, estados, preferencias] = await Promise.all([
    verEventos ? ultimasNotificaciones(apr.id, userId, 50) : [],
    estadosDe(userId),
    preferenciasDe(userId),
  ]);

  const avisos: Aviso[] = [
    ...pendientes.map((p) => {
      const cuando = p.cuando ?? 0;
      return { ...p, cuando, leida: (estados?.get(p.id)?.leido ?? -1) >= cuando };
    }),
    ...eventos.flatMap((e) => {
      const tipo = EVENTOS[e.tipo];
      // La recarga lleva a Configuración, que solo abre el administrador.
      const href = e.tipo === "RECARGA" && rol !== "ADMIN" ? null : e.href;
      return tipo ? [{ id: e.id, ...tipo, titulo: e.titulo, sub: e.detalle ?? "", cuando: e.cuando, leida: e.leida, href, evento: true }] : [];
    }),
  ]
    .filter((a) => categorias.includes(a.cat) && (todos || preferencias.tipos[a.cat].panel) && (estados?.get(a.id)?.archivado ?? -1) < a.cuando)
    .sort((a, b) => b.cuando - a.cuando);

  return { insignias, avisos, preferencias, categorias, sinTabla: estados === null };
}
