import type { Metadata } from "next";
import { inArray } from "drizzle-orm";
import { diaMes, horaDe } from "@/components/socio/piezas";
import { SolicitudesSocio, type EstadoSocio, type OrdenSocio } from "@/components/socio/solicitudes-socio";
import { db } from "@/lib/db";
import { socios } from "@/lib/db/schema";
import type { EstadoOrden } from "@/lib/ordenes";
import { ordenesDeSocios } from "@/lib/ordenes-datos";
import { puede, type Plan } from "@/lib/planes";
import { cuentasDelSocio, requireSocio } from "@/lib/socio-session";

type Props = { params: Promise<{ slug: string }> };

export const metadata: Metadata = { title: "Mis órdenes" };

/** Lo que el socio lee de cada estado: que falte el alta de la directiva es cosa del comité. */
const ESTADO: Record<EstadoOrden, EstadoSocio> = {
  SOLICITADA: "Recibida",
  EN_TRAMITE: "En terreno",
  POR_CONFIRMAR: "En terreno",
  COMPLETADA: "Resuelta",
  RECHAZADA: "Rechazada",
  CANCELADA: "Cancelada",
};

const momento = (iso: string | null) => (iso ? `${diaMes(new Date(iso))} · ${horaDe(new Date(iso))}` : null);

type Orden = Awaited<ReturnType<typeof ordenesDeSocios>>[number];

/** El seguimiento, armado con lo que se sabe de la orden. */
function eventosDe(o: Orden): OrdenSocio["eventos"] {
  const deOficina = o.tipo === "RECLAMO" || o.tipo === "BAJA" || o.tipo === "REANUDACION";
  // En un trabajo de terreno la nota es del operador para el comité: solo se muestra si es el motivo de un rechazo.
  const respuesta = deOficina || o.estado === "RECHAZADA" ? o.respuesta : null;
  const eventos: OrdenSocio["eventos"] = [
    o.origen === "SOCIO"
      ? { quien: "Tú", texto: "Enviaste la orden.", fecha: momento(o.creada) }
      : { quien: o.origen === "TECNICO" ? "Operador" : "Comité", texto: "Creó la orden.", fecha: momento(o.creada) },
  ];
  if (!deOficina && (o.estado === "EN_TRAMITE" || o.estado === "POR_CONFIRMAR" || o.estado === "COMPLETADA")) {
    if (o.origen !== "COMITE") eventos.push({ quien: "Comité", texto: "La pasó a terreno.", fecha: null });
    if (o.ejecutada && o.estado !== "EN_TRAMITE") eventos.push({ quien: "Operador", texto: "Trabajo hecho.", fecha: momento(o.ejecutada) });
  }
  if (o.estado === "COMPLETADA") eventos.push({ quien: "Comité", texto: respuesta ?? "Orden resuelta.", fecha: momento(o.cerrada) });
  if (o.estado === "RECHAZADA") eventos.push({ quien: "Comité", texto: respuesta ?? "Rechazó la orden.", fecha: momento(o.cerrada) });
  if (o.estado === "CANCELADA") eventos.push({ quien: "Comité", texto: "Canceló la orden.", fecha: momento(o.cerrada) });
  return eventos;
}

export default async function SolicitudesSocioPage({ params }: Props) {
  const { slug } = await params;
  const { socio } = await requireSocio(slug);
  const ids = (await cuentasDelSocio(socio)).map((c) => c.id);
  const [lista, arranques] = await Promise.all([
    ordenesDeSocios(ids),
    db.query.socios.findMany({ where: inArray(socios.id, ids), columns: { id: true, nombre: true, direccion: true, activo: true } }),
  ]);

  return (
    <SolicitudesSocio
      slug={slug}
      arranques={arranques}
      conChat={puede(socio.apr.plan as Plan, "chat")}
      ordenes={lista.map((o) => ({
        id: o.id,
        tipo: o.tipo,
        detalle: o.detalle,
        estado: ESTADO[o.estado],
        fecha: diaMes(new Date(o.creada)),
        arranque: ids.length > 1 ? o.socioNombre : null,
        eventos: eventosDe(o),
      }))}
    />
  );
}
