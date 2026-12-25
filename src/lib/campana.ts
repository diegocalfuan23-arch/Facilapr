import { and, count, eq, inArray, max } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisosTransferencia, lecturas, mensajesSocio, ordenes, rutas, socios } from "@/lib/db/schema";
import type { Pendiente } from "@/components/panel/notificaciones";
import { ultimasNotificaciones, type NotificacionFila } from "@/lib/notificaciones";
import { formatearRut } from "@/lib/formato";
import { listarSolicitudes } from "@/lib/solicitudes-socios";
import type { AccesoFila } from "@/lib/solicitudes-comun";
import { ordenesDelComite } from "@/lib/ordenes-datos";
import { puede, type Plan } from "@/lib/planes";

export type Rol = "ADMIN" | "OPERADOR" | "TESORERO" | "REVISOR" | "SECRETARIO";
export type DatosCampana = { insignias: Record<string, number>; pendientes: Pendiente[]; eventos: NotificacionFila[] };

/**
 * Lo que mira la campana del encabezado y los números del menú lateral: lo que espera una acción de quien mira y lo que
 * ya pasó (un pago en línea, una recarga…). El panel lo calcula al cargar y la campana lo vuelve a pedir sola.
 */
export async function datosCampana({ apr, rol, userId }: { apr: { id: string; plan: string }; rol: Rol; userId: string }): Promise<DatosCampana> {
  const revisor = rol === "REVISOR";
  const esOperador = rol === "OPERADOR";
  const user = { id: userId };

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
  const alAcceso = { tipo: "solicitudes" as const, href: "/panel/socios/solicitudes" };
  for (const s of accesos.slice(0, 3)) {
    const quien = s.socio?.nombre ?? `RUT ${formatearRut(s.rut)}`;
    pendientes.push({
      ...alAcceso,
      id: `acceso-${s.id}`,
      titulo: s.tipo === "acceso" ? `${quien} pide acceso` : `${quien} no puede entrar`,
      detalle: s.socio ? (s.tipo === "acceso" ? "Portal de socios" : (s.motivo ?? "Pide una clave nueva")) : "No está en el padrón",
      cuando: s.updatedAt.getTime(),
    });
  }
  if (accesos.length > 3) pendientes.push({ ...alAcceso, id: "accesos", titulo: plural(accesos.length - 3, "acceso más por resolver", "accesos más por resolver"), detalle: "Pedidos de acceso y de clave", cuando: accesos[3].updatedAt.getTime() });
  if ((insignias["/panel/cortes"] ?? 0) > 0) {
    const n = insignias["/panel/cortes"];
    pendientes.push({ id: "cortes", tipo: "cortes", titulo: plural(n, "orden por resolver", "órdenes por resolver"), detalle: "Cortes y reposiciones", href: "/panel/cortes", cuando: ultima.ordenes });
  }
  if ((insignias["/panel/ordenes"] ?? 0) > 0) {
    const n = insignias["/panel/ordenes"];
    pendientes.push({ id: "ordenes", tipo: "ordenes", titulo: plural(n, "orden por hacer", "órdenes por hacer"), detalle: "Trabajos de terreno", href: "/panel/ordenes", cuando: ultima.ordenes });
  }
  if ((insignias["/panel/rutas"] ?? 0) > 0) {
    const n = insignias["/panel/rutas"];
    pendientes.push({ id: "rutas", tipo: "rutas", titulo: plural(n, "ruta por autorizar", "rutas por autorizar"), detalle: "Propuestas de un operador", href: "/panel/rutas", cuando: ultima.rutas });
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
  if (rol === "ADMIN" || rol === "SECRETARIO") {
    const { n: nLecturas, cuando } = await cuenta(
      db.select({ n: count(), ultima: max(lecturas.createdAt) }).from(lecturas).innerJoin(socios, eq(lecturas.socioId, socios.id)).where(and(eq(socios.aprId, apr.id), eq(lecturas.estado, "PENDIENTE")))
    );
    if (nLecturas > 0) extras.push({ id: "lecturas", tipo: "lecturas", titulo: `${nLecturas} ${nLecturas === 1 ? "lectura por aprobar" : "lecturas por aprobar"}`, detalle: "Cargadas desde terreno", href: "/panel/lecturas", cuando });
    if (puede(apr.plan as Plan, "chat")) {
      const { n: nMensajes, cuando } = await cuenta(
        db.select({ n: count(), ultima: max(mensajesSocio.createdAt) }).from(mensajesSocio).innerJoin(socios, eq(mensajesSocio.socioId, socios.id)).where(and(eq(socios.aprId, apr.id), eq(mensajesSocio.remitente, "SOCIO"), eq(mensajesSocio.leidoPorDirectiva, false)))
      );
      if (nMensajes > 0) extras.push({ id: "mensajes", tipo: "mensajes", titulo: `${nMensajes} ${nMensajes === 1 ? "mensaje nuevo" : "mensajes nuevos"}`, detalle: "De socios, sin leer", href: "/panel/conversaciones", cuando });
    }
  }
  if (rol === "ADMIN" || rol === "SECRETARIO" || rol === "TESORERO") {
    const { n: nTransf, cuando } = await cuenta(db.select({ n: count(), ultima: max(avisosTransferencia.createdAt) }).from(avisosTransferencia).where(and(eq(avisosTransferencia.aprId, apr.id), eq(avisosTransferencia.estado, "PENDIENTE"))));
    if (nTransf > 0) extras.push({ id: "transferencias", tipo: "transferencias", titulo: `${nTransf} ${nTransf === 1 ? "transferencia por revisar" : "transferencias por revisar"}`, detalle: "Comprobantes que enviaron los socios", href: "/panel/pagos", cuando });
  }
  pendientes.push(...extras);

  // Lo que ya pasó (un pago en línea…), con si esta persona ya lo vio. Lo ven quienes trabajan con los pagos.
  const verEventos = rol === "ADMIN" || rol === "TESORERO" || rol === "SECRETARIO";
  const eventos = verEventos ? await ultimasNotificaciones(apr.id, user.id) : [];

  return { insignias, pendientes, eventos };
}
