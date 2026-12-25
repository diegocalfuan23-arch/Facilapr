import { and, asc, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { lecturas, lecturasOmitidas, ordenes, socios } from "@/lib/db/schema";
import { ordenesDelComite } from "@/lib/ordenes-datos";
import { listarLabores } from "@/lib/labores";
import { puede, type Plan } from "@/lib/planes";
import { rutasDelComite } from "@/lib/rutas";
import { anterioresDelComite } from "@/lib/lectura-anterior";
import { aprobadasPorSocio, promedioDe, type LecturaCalculo } from "@/lib/lecturas-calculos";

/**
 * Lo que necesita la vista de terreno (cargar lecturas en el celular) y la tabla
 * de la directiva: los arranques del comité y la última lectura aprobada de cada
 * uno, que es la base del consumo y la misma que usa el servidor al aprobar.
 */
export async function sociosConAnterior(aprId: string) {
  const listaSocios = await db.query.socios.findMany({
    where: eq(socios.aprId, aprId),
    orderBy: [asc(socios.nombre)],
    columns: { id: true, nombre: true, rut: true, numeroCliente: true, tipo: true, medidor: true, direccion: true, lat: true, lng: true, ubicacionPrecision: true },
  });

  // La misma base que usa el servidor al aprobar: la última lectura aprobada o, si
  // el arranque no tiene ninguna, la lectura actual de su última boleta.
  return {
    listaSocios,
    anteriorPorSocio: await anterioresDelComite(aprId),
  };
}

/**
 * Los datos de la pantalla "Cargar lectura": cualquier usuario del comité (el
 * operador, o la directiva en modo terreno) ve a todos los arranques y sus
 * propias últimas lecturas.
 */
export async function datosTerreno(userId: string, aprId: string, rol: string = "OPERADOR") {
  const { listaSocios, anteriorPorSocio } = await sociosConAnterior(aprId);

  const propias = await db.query.lecturas.findMany({
    where: eq(lecturas.registradaPorId, userId),
    orderBy: [desc(lecturas.createdAt)],
    limit: 200,
    with: { socio: { columns: { nombre: true } } },
  });

  // Quién ya tiene lectura en los últimos meses (la registre quien la registre): arma la «ruta» del mes.
  const hoy = new Date();
  const desde = new Date(hoy.getFullYear(), hoy.getMonth() - 5, 1);
  const desdePeriodo = `${desde.getFullYear()}-${String(desde.getMonth() + 1).padStart(2, "0")}`;
  const delComite = await db
    .select({ socioId: lecturas.socioId, periodo: lecturas.periodo, estado: lecturas.estado })
    .from(lecturas)
    .innerJoin(socios, eq(socios.id, lecturas.socioId))
    .where(and(eq(socios.aprId, aprId), gte(lecturas.periodo, desdePeriodo), inArray(lecturas.estado, ["PENDIENTE", "APROBADA"])));

  // Las lecturas aprobadas de los últimos meses: de ahí salen el promedio de consumo de cada socio (para avisar de
  // un consumo muy alto) y lo que consumió cada lectura que cargó el operador.
  const desdePromedio = new Date(hoy.getFullYear(), hoy.getMonth() - 8, 1);
  const desdePromedioPeriodo = `${desdePromedio.getFullYear()}-${String(desdePromedio.getMonth() + 1).padStart(2, "0")}`;
  const aprobadas = await db
    .select({ id: lecturas.id, socioId: lecturas.socioId, periodo: lecturas.periodo, valor: lecturas.valor })
    .from(lecturas)
    .innerJoin(socios, eq(socios.id, lecturas.socioId))
    .where(and(eq(socios.aprId, aprId), eq(lecturas.estado, "APROBADA"), gte(lecturas.periodo, desdePromedioPeriodo)))
    .catch(() => []);
  const aprobadasMap = aprobadasPorSocio<LecturaCalculo>(
    aprobadas.map((l) => ({ ...l, estado: "APROBADA" as const, inicial: false, anterior: null }))
  );
  /** Lo que consumió una lectura: contra la última aprobada de un período anterior. */
  const consumoDe = (socioId: string, periodo: string, valor: number) => {
    const previas = (aprobadasMap.get(socioId) ?? []).filter((x) => x.periodo < periodo);
    return previas.length ? valor - previas[previas.length - 1].valor : null;
  };

  const rutas = await rutasDelComite(aprId, userId, rol);

  // Un cambio de medidor hecho en terreno que la siguiente lectura todavía no recogió: llega ya anotado.
  const cambios = await db
    .select({ socioId: ordenes.socioId, lecturaFinal: ordenes.lecturaFinal, medidorNuevo: ordenes.medidorNuevo, ejecutada: ordenes.ejecutadaAt })
    .from(ordenes)
    .where(and(eq(ordenes.aprId, aprId), eq(ordenes.tipo, "CAMBIO_MEDIDOR"), inArray(ordenes.estado, ["POR_CONFIRMAR", "COMPLETADA"])))
    .orderBy(desc(ordenes.ejecutadaAt));
  const cambioPendiente = new Map<string, { lecturaFinal: number; medidorNuevo: string }>();
  for (const c of cambios) {
    if (cambioPendiente.has(c.socioId) || c.lecturaFinal === null || !c.medidorNuevo || !c.ejecutada) continue;
    const despues = await db.query.lecturas.findFirst({
      where: and(eq(lecturas.socioId, c.socioId), ne(lecturas.estado, "RECHAZADA"), gte(lecturas.createdAt, c.ejecutada)),
      columns: { id: true },
    });
    if (!despues) cambioPendiente.set(c.socioId, { lecturaFinal: c.lecturaFinal, medidorNuevo: c.medidorNuevo });
  }

  // Los arranques que el operador no pudo leer en estos meses, con el motivo (la tabla puede faltar si aún no se creó).
  const omitidas = await db
    .select({ socioId: lecturasOmitidas.socioId, periodo: lecturasOmitidas.periodo, motivo: lecturasOmitidas.motivo, registradaPorId: lecturasOmitidas.registradaPorId, creada: lecturasOmitidas.createdAt })
    .from(lecturasOmitidas)
    .where(and(eq(lecturasOmitidas.aprId, aprId), gte(lecturasOmitidas.periodo, desdePeriodo)))
    .catch(() => []);

  return {
    rutas,
    omitidas: omitidas.map((o) => ({ socioId: o.socioId, periodo: o.periodo, motivo: o.motivo, propia: o.registradaPorId === userId, creada: o.creada.getTime() })),
    esAdmin: rol === "ADMIN",
    leidas: delComite.map((l) => ({ socioId: l.socioId, periodo: l.periodo, estado: l.estado as "PENDIENTE" | "APROBADA" })),
    socios: listaSocios.map((s) => {
      const a = anteriorPorSocio.get(s.id);
      return {
        id: s.id,
        nombre: s.nombre,
        rut: s.rut,
        numeroCliente: s.numeroCliente,
        tipo: s.tipo,
        medidor: s.medidor,
        direccion: s.direccion,
        cambioPendiente: cambioPendiente.get(s.id) ?? null,
        ubicacion: s.lat !== null && s.lng !== null ? { lat: s.lat, lng: s.lng, precision: s.ubicacionPrecision } : null,
        anterior: a ? { valor: a.valor, periodo: a.periodo, origen: a.origen } : null,
        promedio: promedioDe(s.id, aprobadasMap),
      };
    }),
    recientes: propias.map((l) => ({
      id: l.id,
      socioId: l.socioId,
      socio: l.socio.nombre,
      consumo: consumoDe(l.socioId, l.periodo, l.valor),
      periodo: l.periodo,
      valor: l.valor,
      estado: l.estado,
      motivoRechazo: l.motivoRechazo,
      creada: l.createdAt.getTime(),
    })),
  };
}

/**
 * Todo lo que muestra el modo terreno: las lecturas, las órdenes y labores que esperan en la ruta y lo que ya
 * ejecutó quien mira (para su historial).
 */
export async function datosModoTerreno(usuario: { id: string; name: string; rol?: string | null }, apr: { id: string; nombre: string; plan: string }) {
  const rol = usuario.rol ?? "OPERADOR";
  const hoy = new Date();
  const desde = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 14);

  const [datos, enTramite, labores, ejecutadas] = await Promise.all([
    datosTerreno(usuario.id, apr.id, rol),
    ordenesDelComite(apr.id, ["EN_TRAMITE"]),
    // Las labores del comité en rutas van con el mismo plan que el inventario.
    puede(apr.plan as Plan, "inventario") ? listarLabores(apr.id) : [],
    db
      .select({ id: ordenes.id, tipo: ordenes.tipo, nota: ordenes.notaEjecucion, ejecutada: ordenes.ejecutadaAt, nombre: socios.nombre })
      .from(ordenes)
      .innerJoin(socios, eq(socios.id, ordenes.socioId))
      .where(and(eq(ordenes.aprId, apr.id), eq(ordenes.ejecutadaPorId, usuario.id), gte(ordenes.ejecutadaAt, desde)))
      .orderBy(desc(ordenes.ejecutadaAt)),
  ]);

  return {
    ...datos,
    // Al operador no se le mezclan en su recorrido las que le tocan a otro.
    ordenes: enTramite.filter((o) => ["CORTE", "REPOSICION", "REPARACION", "REVISION", "CAMBIO_MEDIDOR"].includes(o.tipo) && (rol !== "OPERADOR" || !o.operadorId || o.operadorId === usuario.id)),
    labores: labores.filter((l) => l.estado !== "HECHA" && l.rutas.length > 0).sort((a, b) => a.fecha.localeCompare(b.fecha)),
    ejecutadas: ejecutadas.map((o) => ({ id: o.id, tipo: o.tipo, nota: o.nota, nombre: o.nombre, cuando: o.ejecutada!.getTime() })),
    usuario: { nombre: usuario.name, rol, comite: apr.nombre },
    puedeCargarSocios: rol === "ADMIN",
  };
}
