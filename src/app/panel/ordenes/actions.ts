"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { avisarAhora } from "@/lib/avisar-ahora";
import { avisosCorte, boletas, evidenciasOrden, ordenes, pagos, socios } from "@/lib/db/schema";
import { requireAdmin, requireApr } from "@/lib/apr-session";
import { MAX_FOTO_BASE64, type TipoCampo } from "@/lib/ordenes";
import { ordenesDelComite, type OrdenFila } from "@/lib/ordenes-datos";
import { anteriorDelSocio } from "@/lib/lectura-anterior";
import { crearLaborDeReparacion, limpiarDatosLabor } from "@/lib/labor-orden";
import { asignarSegunResponsable, guardarAsignacion, responsableDeLaLabor } from "@/lib/asignacion-ordenes";
import { puede, type Plan } from "@/lib/planes";
import { enviarPlantilla, envioAutomaticoActivo } from "@/lib/whatsapp-api";
import { parametrosAvisoCorteApi } from "@/lib/whatsapp";
import { plantillaAvisoCorteActiva } from "@/lib/whatsapp-plantillas-activas";
import { registrarMensaje } from "@/lib/whatsapp-mensajes";
import { cupoWhatsapp, MENSAJE_SIN_CUPO } from "@/lib/whatsapp-cupo";

export type ResultadoOrden = { ok: true } | { ok: false; error: string };

/** `yo`: quien mira, para separar sus órdenes de las de otro operador. */
export type DatosOrdenes = { pendientes: OrdenFila[]; esperandoAlta: number; yo: string };

/** Lo que muestra la pantalla Órdenes; se vuelve a pedir después de cada cambio, sin recargar la página. */
export async function consultarOrdenes(): Promise<DatosOrdenes> {
  const { user, apr } = await requireApr();
  const abiertas = await ordenesDelComite(apr.id, ["EN_TRAMITE", "POR_CONFIRMAR"]);
  // Primero las suyas, después las de cualquiera y al final las que le tocan a otro.
  const turno = (o: OrdenFila) => (o.operadorId === user.id ? 0 : o.operadorId ? 2 : 1);
  return { yo: user.id, pendientes: abiertas.filter((o) => o.estado === "EN_TRAMITE").sort((a, b) => turno(a) - turno(b)), esperandoAlta: abiertas.filter((o) => o.estado === "POR_CONFIRMAR").length };
}

const ABIERTAS = ["SOLICITADA", "EN_TRAMITE", "POR_CONFIRMAR"];
/** Lo que se puede pedir además de un corte; la directiva lo aprueba y va a terreno. */
const PEDIBLES: Exclude<TipoCampo, "CORTE">[] = ["REPOSICION", "REPARACION", "REVISION", "CAMBIO_MEDIDOR"];

function refrescar() {
  revalidatePath("/panel/cortes");
  revalidatePath("/panel/ordenes");
}

/** A quién le toca una orden que pasa a terreno: el responsable de su labor si la lleva, o el operador elegido. */
async function asignarNueva(apr: { id: string; plan: string }, ordenId: string, tipo: string, operadorId: string | null, laborDatos: unknown) {
  if (tipo === "REPARACION" && puede(apr.plan as Plan, "inventario")) return asignarSegunResponsable(apr.id, ordenId, limpiarDatosLabor(laborDatos)?.responsable ?? null);
  if (operadorId) await guardarAsignacion(apr.id, ordenId, operadorId);
}

/** El arranque, si es del comité del usuario. */
async function socioDelComite(aprId: string, socioId: string) {
  const socio = await db.query.socios.findFirst({
    where: and(eq(socios.id, socioId), eq(socios.aprId, aprId)),
    columns: { id: true },
  });
  return socio ?? null;
}

/** Lo que debe ese arranque: sus boletas con saldo, sin las anuladas. */
async function deudaDe(socioId: string) {
  const [f] = await db
    .select({
      deuda: sql<number>`coalesce(sum(${boletas.montoTotal} - ${boletas.montoPagado}), 0)::int`,
    })
    .from(boletas)
    .where(
      and(
        eq(boletas.socioId, socioId),
        ne(boletas.estado, "ANULADA"),
        sql`${boletas.montoPagado} < ${boletas.montoTotal}`
      )
    );
  return f?.deuda ?? 0;
}

/** Anota que la directiva avisó a un socio moroso que se le va a cortar el servicio. */
export async function registrarAvisoCorte(socioId: string): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();
  if (user.rol !== "ADMIN") return { ok: false, error: "Solo la directiva puede avisar." };
  if (!(await socioDelComite(apr.id, socioId))) {
    return { ok: false, error: "Ese socio no pertenece a tu comité." };
  }

  await db.insert(avisosCorte).values({
    aprId: apr.id,
    socioId,
    enviadoPorId: user.id,
    deudaAlAvisar: await deudaDe(socioId),
  });
  refrescar();
  return { ok: true };
}

/**
 * Manda el aviso de corte por la API de WhatsApp (plantilla `aviso_corte_v2`): lo que debe, hace cuántos días, el plazo y
 * cómo pagar. Todo sale de la base, nunca del cliente: solo se recibe el id del socio. `manual: true` avisa que no se pudo
 * enviar solo (sin cupo o sin consentimiento) y que la pantalla debe abrir WhatsApp.
 */
export async function enviarAvisoCorteWhatsApp(socioId: string): Promise<ResultadoOrden | { ok: false; error: string; manual: true }> {
  const { user, apr } = await requireApr();
  if (user.rol !== "ADMIN") return { ok: false, error: "Solo la directiva puede avisar." };
  if (!envioAutomaticoActivo()) return { ok: false, error: "El envío automático no está activado.", manual: true };

  const socio = await db.query.socios.findFirst({
    where: and(eq(socios.id, socioId), eq(socios.aprId, apr.id)),
    columns: { id: true, nombre: true, telefono: true, whatsappConsentimiento: true },
  });
  if (!socio) return { ok: false, error: "Ese socio no pertenece a tu comité." };
  if (!socio.telefono) return { ok: false, error: "El socio no tiene teléfono." };
  if (!socio.whatsappConsentimiento) {
    return { ok: false, error: "Este socio no aceptó recibir WhatsApp automáticos. Se abre WhatsApp para enviarlo a mano.", manual: true };
  }

  const [f] = await db
    .select({
      deuda: sql<number>`coalesce(sum(${boletas.montoTotal} - ${boletas.montoPagado}), 0)::int`,
      masAntigua: sql<Date | null>`min(${boletas.fechaVencimiento}) filter (where ${boletas.fechaVencimiento} < now())`,
    })
    .from(boletas)
    .where(and(eq(boletas.socioId, socioId), ne(boletas.estado, "ANULADA"), sql`${boletas.montoPagado} < ${boletas.montoTotal}`));
  if (!f || f.deuda <= 0) return { ok: false, error: "Este socio no tiene deuda." };
  const diasVencida = f.masAntigua ? Math.max(0, Math.floor((Date.now() - new Date(f.masAntigua).getTime()) / 86_400_000)) : 0;

  const cupo = await cupoWhatsapp(apr.id, apr.plan as Plan);
  if (!cupo.disponible) return { ok: false, error: MENSAJE_SIN_CUPO, manual: true };

  const plantilla = await plantillaAvisoCorteActiva();
  const r = await enviarPlantilla(socio.telefono, plantilla, {
    parametros: parametrosAvisoCorteApi(
      { nombre: apr.nombre, slug: apr.slug, infoPago: apr.infoPago },
      { socioNombre: socio.nombre, deuda: f.deuda, diasVencida, diasAviso: apr.diasAvisoCorte }
    ),
  });
  if (!r.ok) {
    console.error("WhatsApp aviso de corte:", r.error);
    return { ok: false, error: "WhatsApp no pudo enviar el mensaje. Se abre WhatsApp para enviarlo a mano.", manual: true };
  }
  await registrarMensaje({ aprId: apr.id, socioId, tipo: "AVISO_CORTE", plantilla, metaId: r.id });
  await db.insert(avisosCorte).values({ aprId: apr.id, socioId, enviadoPorId: user.id, deudaAlAvisar: f.deuda });
  refrescar();
  return { ok: true };
}

/** Solo la directiva decide a quién se le corta el servicio. */
export async function ordenarCorte(socioId: string, detalle?: string, urgente = false, operadorId: string | null = null): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();
  if (user.rol !== "ADMIN") return { ok: false, error: "Solo la directiva puede ordenar un corte." };
  if (!(await socioDelComite(apr.id, socioId))) {
    return { ok: false, error: "Ese socio no pertenece a tu comité." };
  }

  const abierta = await db.query.ordenes.findFirst({
    where: and(
      eq(ordenes.socioId, socioId),
      eq(ordenes.tipo, "CORTE"),
      inArray(ordenes.estado, ABIERTAS)
    ),
    columns: { id: true },
  });
  if (abierta) return { ok: false, error: "Ese socio ya tiene un corte en trámite." };

  const [creada] = await db.insert(ordenes).values({
    aprId: apr.id,
    socioId,
    tipo: "CORTE",
    estado: "EN_TRAMITE",
    origen: "COMITE",
    detalle: detalle?.trim().slice(0, 300) || "Morosidad",
    urgente: urgente === true,
    deudaAlOrdenar: await deudaDe(socioId),
    solicitadaPorId: user.id,
  }).returning({ id: ordenes.id });
  if (operadorId) await guardarAsignacion(apr.id, creada.id, operadorId);
  avisarAhora({ aprId: apr.id });
  refrescar();
  return { ok: true };
}

/**
 * Pedir una reposición, una reparación, una revisión o un cambio de medidor. Si la pide la directiva queda de una
 * vez en trámite; si la pide un operador, espera que la directiva la apruebe.
 */
export async function solicitarOrden(
  socioId: string,
  tipo: Exclude<TipoCampo, "CORTE">,
  detalle?: string,
  /** Solo en una reparación que pide la directiva: responsable, fecha y materiales de su labor. */
  laborDatos?: unknown,
  urgente = false,
  /** Solo si la pide la directiva. En una reparación con labor manda el responsable de la labor. */
  operadorId: string | null = null
): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();
  if (!PEDIBLES.includes(tipo)) {
    return { ok: false, error: "Tipo de orden no válido." };
  }
  if (!(await socioDelComite(apr.id, socioId))) {
    return { ok: false, error: "Ese socio no pertenece a tu comité." };
  }

  const abierta = await db.query.ordenes.findFirst({
    where: and(eq(ordenes.socioId, socioId), eq(ordenes.tipo, tipo), inArray(ordenes.estado, ABIERTAS)),
    columns: { id: true },
  });
  if (abierta) return { ok: false, error: "Ya hay una solicitud igual en curso para ese socio." };

  const esDirectiva = user.rol === "ADMIN";
  const [creada] = await db.insert(ordenes).values({
    aprId: apr.id,
    socioId,
    tipo,
    estado: esDirectiva ? "EN_TRAMITE" : "SOLICITADA",
    origen: esDirectiva ? "COMITE" : "TECNICO",
    detalle: detalle?.trim().slice(0, 300) || null,
    urgente: urgente === true,
    solicitadaPorId: user.id,
  }).returning({ id: ordenes.id });
  // Una reparación que la directiva pide va directo a terreno: se crea su labor.
  if (esDirectiva && tipo === "REPARACION") await crearLaborDeReparacion(apr.id, apr.plan as Plan, creada.id, limpiarDatosLabor(laborDatos));
  if (esDirectiva) await asignarNueva(apr, creada.id, tipo, operadorId, laborDatos);
  avisarAhora({ aprId: apr.id });
  refrescar();
  return { ok: true };
}

/**
 * La directiva resuelve una solicitud. Según el tipo:
 * - Reposición o reparación: aprobar la pasa a terreno (en trámite).
 * - Reclamo: aprobar es responderlo; la respuesta es obligatoria y la ve el socio.
 * - Baja: aprobar da de baja el arranque (queda inactivo).
 * - Reanudación: aprobar vuelve a activar un arranque dado de baja.
 * Rechazar cierra la solicitud; el motivo, si se escribe, también lo ve el socio.
 */
/** Lo que debe un arranque del comité: para avisar antes de darlo de baja. */
export async function deudaDeArranque(socioId: string): Promise<number> {
  const { apr } = await requireApr();
  if (!(await socioDelComite(apr.id, socioId))) return 0;
  return deudaDe(socioId);
}

export async function resolverSolicitud(
  ordenId: string,
  aprobar: boolean,
  respuesta?: string,
  /** La directiva sabe que el arranque tiene deuda y igual lo da de baja. */
  confirmaDeuda = false,
  /** Solo al aprobar una reparación: responsable, fecha y materiales de su labor. */
  laborDatos?: unknown,
  operadorId: string | null = null
): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();
  if (user.rol !== "ADMIN") return { ok: false, error: "Solo la directiva puede resolver solicitudes." };

  const orden = await db.query.ordenes.findFirst({
    where: and(eq(ordenes.id, ordenId), eq(ordenes.aprId, apr.id), eq(ordenes.estado, "SOLICITADA")),
    columns: { id: true, tipo: true, socioId: true },
  });
  if (!orden) return { ok: false, error: "Esa solicitud ya no está pendiente." };

  const texto = respuesta?.trim().slice(0, 500) || null;
  if (aprobar && orden.tipo === "RECLAMO" && !texto) {
    return { ok: false, error: "Escribe la respuesta al reclamo." };
  }

  // Dar de baja no borra la deuda: si la hay, la directiva tiene que haberlo visto y confirmado.
  if (aprobar && orden.tipo === "BAJA" && !confirmaDeuda && (await deudaDe(orden.socioId)) > 0) {
    return { ok: false, error: "Este arranque tiene deuda. Confirma que quieres darlo de baja igual." };
  }

  const aTerreno = aprobar && (PEDIBLES as string[]).includes(orden.tipo);
  const estado = !aprobar ? "RECHAZADA" : aTerreno ? "EN_TRAMITE" : "COMPLETADA";

  await db
    .update(ordenes)
    .set({
      estado,
      notaEjecucion: texto,
      confirmadaPorId: estado === "EN_TRAMITE" ? null : user.id,
      confirmadaAt: estado === "EN_TRAMITE" ? null : new Date(),
      updatedAt: new Date(),
    })
    .where(eq(ordenes.id, ordenId));

  // Una reparación aprobada pasa a terreno: se crea su labor.
  if (aTerreno && orden.tipo === "REPARACION") await crearLaborDeReparacion(apr.id, apr.plan as Plan, ordenId, limpiarDatosLabor(laborDatos));
  if (aTerreno) await asignarNueva(apr, ordenId, orden.tipo, operadorId, laborDatos);

  // La baja aprobada deja el arranque inactivo; la reanudación aprobada lo vuelve a activar.
  if (aprobar && (orden.tipo === "BAJA" || orden.tipo === "REANUDACION")) {
    await db
      .update(socios)
      .set({ activo: orden.tipo === "REANUDACION", updatedAt: new Date() })
      .where(and(eq(socios.id, orden.socioId), eq(socios.aprId, apr.id)));
    revalidatePath("/panel/socios");
  }

  refrescar();
  return { ok: true };
}

function errorDeFoto(foto: { mime: string; base64: string }) {
  if (!/^image\/(jpeg|png|webp)$/.test(foto.mime)) return "La evidencia debe ser una foto (JPG, PNG o WebP).";
  if (!foto.base64 || foto.base64.length > MAX_FOTO_BASE64) return "La foto es muy pesada. Saca otra o acércate un poco menos.";
  if (!/^[A-Za-z0-9+/=]+$/.test(foto.base64)) return "La foto no es válida.";
  return null;
}

/**
 * Quien fue a terreno (el operador, o el presidente si lo hace él) sube la foto
 * como evidencia. La orden queda por dar de alta.
 */
export async function registrarEjecucion(
  ordenId: string,
  foto: { mime: string; base64: string },
  nota?: string,
  extra?: {
    /** La foto de antes (el medidor antes de cortar, o el que se retiró). */
    fotoPrevia?: { mime: string; base64: string };
    /** Cambio de medidor: lo que marcaba el retirado y el número del nuevo. */
    lecturaFinal?: number;
    medidorNuevo?: string;
  }
): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();

  const malaFoto = errorDeFoto(foto) ?? (extra?.fotoPrevia ? errorDeFoto(extra.fotoPrevia) : null);
  if (malaFoto) return { ok: false, error: malaFoto };

  const orden = await db.query.ordenes.findFirst({
    where: and(eq(ordenes.id, ordenId), eq(ordenes.aprId, apr.id)),
    columns: { id: true, estado: true, tipo: true, socioId: true },
  });
  if (!orden) return { ok: false, error: "No encontramos esa orden." };
  if (orden.estado !== "EN_TRAMITE") return { ok: false, error: "Esa orden no está en trámite." };

  const cambio = orden.tipo === "CAMBIO_MEDIDOR";
  const lecturaFinal = cambio ? extra?.lecturaFinal : undefined;
  const medidorNuevo = cambio ? extra?.medidorNuevo?.trim().slice(0, 20) : undefined;
  if (cambio) {
    if (lecturaFinal === undefined || !Number.isInteger(lecturaFinal) || lecturaFinal < 0) return { ok: false, error: "Anota lo que marcaba el medidor retirado." };
    if (!medidorNuevo) return { ok: false, error: "Anota el número del medidor nuevo." };
    const anterior = await anteriorDelSocio(orden.socioId);
    if (anterior && lecturaFinal < anterior.valor) return { ok: false, error: `El medidor retirado no puede marcar menos que la lectura anterior (${anterior.valor}).` };
  }

  // Las fotos de una misma entrega comparten la hora: así se distinguen de las de un intento anterior.
  const ahora = new Date();
  if (extra?.fotoPrevia) await db.insert(evidenciasOrden).values({ ordenId, mime: extra.fotoPrevia.mime, datos: extra.fotoPrevia.base64, createdAt: new Date(ahora.getTime() - 1000) });
  await db.insert(evidenciasOrden).values({ ordenId, mime: foto.mime, datos: foto.base64, createdAt: ahora });
  await db
    .update(ordenes)
    .set({
      estado: "POR_CONFIRMAR",
      ejecutadaPorId: user.id,
      ejecutadaAt: ahora,
      notaEjecucion: nota?.trim().slice(0, 300) || null,
      lecturaFinal: lecturaFinal ?? null,
      medidorNuevo: medidorNuevo ?? null,
      updatedAt: ahora,
    })
    .where(eq(ordenes.id, ordenId));
  refrescar();
  return { ok: true };
}

/** El operador no pudo hacer la orden: el motivo queda en la orden (que sigue en trámite) para que la directiva lo vea. */
export async function registrarNoSePudoOrden(ordenId: string, motivo: string): Promise<ResultadoOrden> {
  const { apr } = await requireApr();
  const texto = motivo.trim().slice(0, 280);
  if (!texto) return { ok: false, error: "Cuenta por qué no se pudo." };
  const [fila] = await db
    .update(ordenes)
    .set({ notaEjecucion: `No se pudo: ${texto}`, updatedAt: new Date() })
    .where(and(eq(ordenes.id, ordenId), eq(ordenes.aprId, apr.id), eq(ordenes.estado, "EN_TRAMITE")))
    .returning({ id: ordenes.id });
  if (!fila) return { ok: false, error: "Esa orden ya no está en trámite." };
  refrescar();
  return { ok: true };
}

/** La directiva revisa la evidencia y da de alta la orden: el corte (o la reposición) queda vigente. */
export async function darDeAlta(ordenId: string): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();
  if (user.rol !== "ADMIN") return { ok: false, error: "Solo la directiva da de alta una orden." };

  const r = await db
    .update(ordenes)
    .set({ estado: "COMPLETADA", confirmadaPorId: user.id, confirmadaAt: new Date(), updatedAt: new Date() })
    .where(and(eq(ordenes.id, ordenId), eq(ordenes.aprId, apr.id), eq(ordenes.estado, "POR_CONFIRMAR")))
    .returning({ id: ordenes.id, socioId: ordenes.socioId, medidorNuevo: ordenes.medidorNuevo });
  if (r.length === 0) return { ok: false, error: "Esa orden no está esperando el alta." };
  // Un cambio de medidor dado de alta deja el número nuevo en la ficha del arranque.
  if (r[0].medidorNuevo) {
    await db.update(socios).set({ medidor: r[0].medidorNuevo, updatedAt: new Date() }).where(and(eq(socios.id, r[0].socioId), eq(socios.aprId, apr.id)));
    revalidatePath("/panel/socios");
  }
  refrescar();
  return { ok: true };
}

/** La evidencia no sirve (foto borrosa, medidor equivocado): la orden vuelve a trámite para repetirla. */
export async function pedirOtraEvidencia(ordenId: string): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();
  if (user.rol !== "ADMIN") return { ok: false, error: "Solo la directiva puede pedir otra evidencia." };

  const r = await db
    .update(ordenes)
    .set({ estado: "EN_TRAMITE", updatedAt: new Date() })
    .where(and(eq(ordenes.id, ordenId), eq(ordenes.aprId, apr.id), eq(ordenes.estado, "POR_CONFIRMAR")))
    .returning({ id: ordenes.id });
  if (r.length === 0) return { ok: false, error: "Esa orden no está esperando el alta." };
  refrescar();
  return { ok: true };
}

/** Deja una orden en terreno a cargo de un operador, o de cualquiera. Su labor, si tiene, queda con el mismo responsable. */
export async function asignarOperador(ordenId: string, operadorId: string | null): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();
  if (user.rol !== "ADMIN") return { ok: false, error: "Solo la directiva puede asignar una orden." };

  const orden = await db.query.ordenes.findFirst({
    where: and(eq(ordenes.id, ordenId), eq(ordenes.aprId, apr.id), eq(ordenes.estado, "EN_TRAMITE")),
    columns: { id: true },
  });
  if (!orden) return { ok: false, error: "Esa orden ya no está en trámite." };
  if (!(await guardarAsignacion(apr.id, ordenId, operadorId))) return { ok: false, error: "No pudimos asignar la orden." };
  await responsableDeLaLabor(apr.id, ordenId, operadorId);
  refrescar();
  revalidatePath("/panel/labores");
  return { ok: true };
}

/** Cambia la nota para el operador de una orden abierta. El socio y el tipo no se cambian: para eso se cancela y se crea otra. */
export async function editarNotaOrden(ordenId: string, detalle: string): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();
  if (user.rol !== "ADMIN") return { ok: false, error: "Solo la directiva puede editar una orden." };

  const r = await db
    .update(ordenes)
    .set({ detalle: detalle.trim().slice(0, 300) || null, updatedAt: new Date() })
    .where(and(eq(ordenes.id, ordenId), eq(ordenes.aprId, apr.id), inArray(ordenes.estado, ABIERTAS)))
    .returning({ id: ordenes.id });
  if (r.length === 0) return { ok: false, error: "Esa orden ya está cerrada." };
  refrescar();
  return { ok: true };
}

export async function cancelarOrden(ordenId: string): Promise<ResultadoOrden> {
  const { user, apr } = await requireApr();
  if (user.rol !== "ADMIN") return { ok: false, error: "Solo la directiva puede cancelar una orden." };

  const r = await db
    .update(ordenes)
    .set({ estado: "CANCELADA", updatedAt: new Date() })
    .where(and(eq(ordenes.id, ordenId), eq(ordenes.aprId, apr.id), inArray(ordenes.estado, ABIERTAS)))
    .returning({ id: ordenes.id });
  if (r.length === 0) return { ok: false, error: "Esa orden ya está cerrada." };
  refrescar();
  return { ok: true };
}

export type SituacionSocio = {
  socio: {
    nombre: string;
    rut: string | null;
    tipo: string;
    uso: string;
    numeroCliente: string | null;
    direccion: string | null;
    telefono: string | null;
    activo: boolean;
    conCuenta: boolean;
  };
  /** Estado del servicio: ACTIVO, CORTADO o BAJA. */
  servicio: "ACTIVO" | "CORTADO" | "BAJA";
  deuda: number;
  /** Lo que deben los otros arranques de la misma persona (mismo RUT). */
  deudaOtrosArranques: number;
  boletas: {
    periodo: string;
    montoTotal: number;
    montoPagado: number;
    estado: string;
    fechaVencimiento: string;
    diasVencida: number;
  }[];
  pagos: { monto: number; fecha: string; medio: string; periodo: string }[];
  solicitudes: { tipo: string; estado: string; creada: string }[];
  /** ¿Cumple lo que pide? CUMPLE, NO_CUMPLE o REVISAR, con los motivos. */
  veredicto: { resultado: "CUMPLE" | "NO_CUMPLE" | "REVISAR"; motivos: string[]; tipo: string };
};

/**
 * La ficha de un socio para decidir una solicitud: sus datos, su deuda, sus
 * pagos y su servicio, más una lectura de si lo que pide procede. El veredicto
 * es una ayuda: la decisión sigue siendo de la directiva.
 */
export async function situacionSocio(ordenId: string): Promise<SituacionSocio | null> {
  const { apr } = await requireAdmin();

  const orden = await db.query.ordenes.findFirst({
    where: and(eq(ordenes.id, ordenId), eq(ordenes.aprId, apr.id)),
    columns: { socioId: true, tipo: true },
  });
  if (!orden) return null;

  const socio = await db.query.socios.findFirst({
    where: eq(socios.id, orden.socioId),
    columns: {
      nombre: true, rut: true, tipo: true, uso: true, numeroCliente: true,
      direccion: true, telefono: true, activo: true, userId: true,
    },
  });
  if (!socio) return null;

  const lista = await db.query.boletas.findMany({
    where: eq(boletas.socioId, orden.socioId),
    orderBy: [desc(boletas.fechaEmision)],
    limit: 6,
    columns: { id: true, periodo: true, montoTotal: true, montoPagado: true, estado: true, fechaVencimiento: true },
  });
  const ahora = Date.now();
  const conSaldo = (b: { estado: string; montoTotal: number; montoPagado: number }) =>
    b.estado !== "ANULADA" && b.montoPagado < b.montoTotal;
  const deuda = await deudaDe(orden.socioId);

  // Lo que deben otros arranques de la misma persona.
  let deudaOtros = 0;
  if (socio.rut) {
    const otros = await db.query.socios.findMany({
      where: and(eq(socios.aprId, apr.id), eq(socios.rut, socio.rut)),
      columns: { id: true },
    });
    for (const o of otros) if (o.id !== orden.socioId) deudaOtros += await deudaDe(o.id);
  }

  const pagosRecientes = lista.length
    ? await db
        .select({ monto: pagos.monto, fecha: pagos.fecha, medio: pagos.medio, boletaId: pagos.boletaId })
        .from(pagos)
        .where(inArray(pagos.boletaId, lista.map((b) => b.id)))
        .orderBy(desc(pagos.fecha))
        .limit(4)
    : [];
  const periodoDe = new Map(lista.map((b) => [b.id, b.periodo]));

  const previas = await db.query.ordenes.findMany({
    where: eq(ordenes.socioId, orden.socioId),
    orderBy: [desc(ordenes.createdAt)],
    limit: 6,
    columns: { id: true, tipo: true, estado: true, createdAt: true },
  });

  // Servicio: lo último que se completó entre corte y reposición, y si el arranque está dado de baja.
  const ultimoCorte = await db.query.ordenes.findFirst({
    where: and(
      eq(ordenes.socioId, orden.socioId),
      eq(ordenes.estado, "COMPLETADA"),
      inArray(ordenes.tipo, ["CORTE", "REPOSICION"])
    ),
    orderBy: [desc(ordenes.createdAt)],
    columns: { tipo: true },
  });
  const servicio: SituacionSocio["servicio"] = !socio.activo
    ? "BAJA"
    : ultimoCorte?.tipo === "CORTE"
      ? "CORTADO"
      : "ACTIVO";

  const vencidas = lista.filter((b) => conSaldo(b) && b.fechaVencimiento.getTime() < ahora);
  const motivos: string[] = [];
  let resultado: SituacionSocio["veredicto"]["resultado"] = "CUMPLE";
  const noCumple = (m: string) => {
    resultado = "NO_CUMPLE";
    motivos.push(m);
  };
  const aviso = (m: string) => {
    if (resultado === "CUMPLE") resultado = "REVISAR";
    motivos.push(m);
  };
  const ok = (m: string) => motivos.push(m);
  const clp = (n: number) => `$${n.toLocaleString("es-CL")}`;

  switch (orden.tipo) {
    case "REPOSICION":
      if (servicio !== "CORTADO") {
        aviso("Su servicio no figura cortado en Facilapr: puede haberse cortado antes de usar el sistema. Verifícalo antes de reponer.");
      } else ok("Su servicio figura cortado.");
      if (deuda > 0) noCumple(`Aún debe ${clp(deuda)}: tiene que regularizar antes de reponer.`);
      else ok("No tiene deuda en este arranque.");
      if (deudaOtros > 0) aviso(`Otro arranque suyo debe ${clp(deudaOtros)}.`);
      break;
    case "BAJA":
      if (servicio === "BAJA") noCumple("Este arranque ya está dado de baja.");
      if (deuda > 0) aviso(`Tiene deuda de ${clp(deuda)}: la baja no la borra.`);
      else ok("No tiene deuda en este arranque.");
      if (deudaOtros > 0) aviso(`Otro arranque suyo debe ${clp(deudaOtros)}.`);
      break;
    case "REANUDACION":
      if (servicio !== "BAJA") noCumple("Este arranque no está dado de baja.");
      else ok("Este arranque está dado de baja.");
      if (deuda > 0) aviso(`Quedó debiendo ${clp(deuda)} de antes de la baja.`);
      break;
    case "REPARACION":
    case "REVISION":
    case "CAMBIO_MEDIDOR":
      if (servicio === "BAJA") aviso("Este arranque está dado de baja.");
      else ok("El arranque está activo: corresponde revisarlo en terreno.");
      break;
    default:
      if (vencidas.length > 0) aviso(`Tiene ${vencidas.length} boleta(s) vencida(s) por ${clp(deuda)}.`);
      else ok(deuda > 0 ? `Debe ${clp(deuda)}, sin boletas vencidas.` : "Está al día.");
      ok("Revisa el detalle de su reclamo contra sus boletas y pagos.");
  }

  return {
    socio: {
      nombre: socio.nombre, rut: socio.rut, tipo: socio.tipo, uso: socio.uso,
      numeroCliente: socio.numeroCliente, direccion: socio.direccion, telefono: socio.telefono,
      activo: socio.activo, conCuenta: Boolean(socio.userId),
    },
    servicio,
    deuda,
    deudaOtrosArranques: deudaOtros,
    boletas: lista.map((b) => ({
      periodo: b.periodo, montoTotal: b.montoTotal, montoPagado: b.montoPagado, estado: b.estado,
      fechaVencimiento: b.fechaVencimiento.toISOString(),
      diasVencida: conSaldo(b) ? Math.max(0, Math.floor((ahora - b.fechaVencimiento.getTime()) / 86_400_000)) : 0,
    })),
    pagos: pagosRecientes.map((p) => ({
      monto: p.monto, fecha: p.fecha.toISOString(), medio: p.medio, periodo: (p.boletaId && periodoDe.get(p.boletaId)) || "",
    })),
    solicitudes: previas.map((o) => ({ tipo: o.tipo, estado: o.estado, creada: o.createdAt.toISOString() })),
    veredicto: { resultado, motivos, tipo: orden.tipo },
  };
}
