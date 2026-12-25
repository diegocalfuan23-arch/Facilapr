import { and, count, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisosTransferencia, lecturas, mensajesSocio, ordenes, rutas, socios, solicitudesAcceso, solicitudesClave } from "@/lib/db/schema";
import type { Pendiente } from "@/components/panel/notificaciones";
import { ultimasNotificaciones, type NotificacionFila } from "@/lib/notificaciones";
import { contarPedidosPendientes } from "@/lib/pedidos-acceso";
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
  if (rol !== "TESORERO" && !revisor) try {
    const [f] = await db
      .select({ n: count() })
      .from(ordenes)
      .where(
        and(
          eq(ordenes.aprId, apr.id),
          inArray(ordenes.estado, esOperador ? ["EN_TRAMITE"] : ["SOLICITADA", "POR_CONFIRMAR"])
        )
      );
    // Al operador no se le cuentan las que le tocan a otro.
    const ajenas = esOperador && f?.n ? (await ordenesDelComite(apr.id, ["EN_TRAMITE"])).filter((o) => o.operadorId && o.operadorId !== userId).length : 0;
    insignias[esOperador ? "/panel/ordenes" : "/panel/cortes"] = Math.max(0, (f?.n ?? 0) - ajenas);
  } catch {
    // Sin número en el menú.
  }

  // Rutas que propuso un operador y esperan la autorización del administrador.
  if (rol === "ADMIN") {
    try {
      const [r] = await db
        .select({ n: count() })
        .from(rutas)
        .where(and(eq(rutas.aprId, apr.id), eq(rutas.aprobada, false)));
      insignias["/panel/rutas"] = r?.n ?? 0;
    } catch {
      // Sin número en el menú.
    }
  }

  // Solicitudes que esperan a la directiva: pedidos de acceso y de clave nueva.
  if (rol === "ADMIN") {
    try {
      const [acceso] = await db
        .select({ n: count() })
        .from(solicitudesAcceso)
        .innerJoin(socios, eq(solicitudesAcceso.socioId, socios.id))
        .where(and(eq(socios.aprId, apr.id), eq(solicitudesAcceso.estado, "PENDIENTE")));
      const [clave] = await db
        .select({ n: count() })
        .from(solicitudesClave)
        .where(and(eq(solicitudesClave.aprId, apr.id), eq(solicitudesClave.estado, "PENDIENTE")));
      insignias["/panel/socios/solicitudes"] = (acceso?.n ?? 0) + (clave?.n ?? 0) + (await contarPedidosPendientes(apr.id));
    } catch {
      // Sin número en el menú.
    }
  }

  // La campana junta lo que espera una acción, con los mismos números del menú lateral.
  const pendientes: Pendiente[] = [];
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  if ((insignias["/panel/socios/solicitudes"] ?? 0) > 0) {
    const n = insignias["/panel/socios/solicitudes"];
    pendientes.push({ id: "solicitudes", tipo: "solicitudes", titulo: plural(n, "acceso por resolver", "accesos por resolver"), detalle: "Pedidos de acceso y de clave de los socios", href: "/panel/socios/solicitudes" });
  }
  if ((insignias["/panel/cortes"] ?? 0) > 0) {
    const n = insignias["/panel/cortes"];
    pendientes.push({ id: "cortes", tipo: "cortes", titulo: plural(n, "orden por resolver", "órdenes por resolver"), detalle: "Cortes y reposiciones", href: "/panel/cortes" });
  }
  if ((insignias["/panel/ordenes"] ?? 0) > 0) {
    const n = insignias["/panel/ordenes"];
    pendientes.push({ id: "ordenes", tipo: "ordenes", titulo: plural(n, "orden por hacer", "órdenes por hacer"), detalle: "Trabajos de terreno", href: "/panel/ordenes" });
  }
  if ((insignias["/panel/rutas"] ?? 0) > 0) {
    const n = insignias["/panel/rutas"];
    pendientes.push({ id: "rutas", tipo: "rutas", titulo: plural(n, "ruta por autorizar", "rutas por autorizar"), detalle: "Propuestas de un operador", href: "/panel/rutas" });
  }

  // Más cosas que esperan a la directiva, para la campana (no se muestran en el menú): lecturas por aprobar, mensajes
  // sin leer y transferencias por revisar. Si una consulta falla, simplemente no aparece.
  const extras: Pendiente[] = [];
  const cuenta = async (q: Promise<{ n: number }[]>) => {
    try {
      return (await q)[0]?.n ?? 0;
    } catch {
      return 0;
    }
  };
  if (rol === "ADMIN" || rol === "SECRETARIO") {
    const nLecturas = await cuenta(
      db.select({ n: count() }).from(lecturas).innerJoin(socios, eq(lecturas.socioId, socios.id)).where(and(eq(socios.aprId, apr.id), eq(lecturas.estado, "PENDIENTE")))
    );
    if (nLecturas > 0) extras.push({ id: "lecturas", tipo: "lecturas", titulo: `${nLecturas} ${nLecturas === 1 ? "lectura por aprobar" : "lecturas por aprobar"}`, detalle: "Cargadas desde terreno", href: "/panel/lecturas" });
    if (puede(apr.plan as Plan, "chat")) {
      const nMensajes = await cuenta(
        db.select({ n: count() }).from(mensajesSocio).innerJoin(socios, eq(mensajesSocio.socioId, socios.id)).where(and(eq(socios.aprId, apr.id), eq(mensajesSocio.remitente, "SOCIO"), eq(mensajesSocio.leidoPorDirectiva, false)))
      );
      if (nMensajes > 0) extras.push({ id: "mensajes", tipo: "mensajes", titulo: `${nMensajes} ${nMensajes === 1 ? "mensaje nuevo" : "mensajes nuevos"}`, detalle: "De socios, sin leer", href: "/panel/conversaciones" });
    }
  }
  if (rol === "ADMIN" || rol === "SECRETARIO" || rol === "TESORERO") {
    const nTransf = await cuenta(db.select({ n: count() }).from(avisosTransferencia).where(and(eq(avisosTransferencia.aprId, apr.id), eq(avisosTransferencia.estado, "PENDIENTE"))));
    if (nTransf > 0) extras.push({ id: "transferencias", tipo: "transferencias", titulo: `${nTransf} ${nTransf === 1 ? "transferencia por revisar" : "transferencias por revisar"}`, detalle: "Comprobantes que enviaron los socios", href: "/panel/pagos" });
  }
  pendientes.push(...extras);

  // Lo que ya pasó (un pago en línea…), con si esta persona ya lo vio. Lo ven quienes trabajan con los pagos.
  const verEventos = rol === "ADMIN" || rol === "TESORERO" || rol === "SECRETARIO";
  const eventos = verEventos ? await ultimasNotificaciones(apr.id, user.id) : [];

  return { insignias, pendientes, eventos };
}
