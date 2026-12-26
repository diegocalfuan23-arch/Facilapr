"use server";

import { ESTADOS_MEDIDOR, MAX_FOTO_BASE64 } from "@/lib/ordenes";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { and, count, desc, eq, gt, isNull, lt, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { avisarAhora } from "@/lib/avisar-ahora";
import { anteriorDelSocio } from "@/lib/lectura-anterior";
import { lecturas, evidenciasLectura, lecturasOmitidas, socios, boletas, invitaciones } from "@/lib/db/schema";
import { user as userTable } from "@/lib/db/auth-schema";
import { LIMITE_TECNICOS, NOMBRE_PLAN, puede, type Plan } from "@/lib/planes";
import { requireApr, requireAdmin, esDirectiva } from "@/lib/apr-session";
import { crearInvitacion } from "@/lib/invitaciones";
import {
  calcularDesdeLecturas,
  estadoQueCorresponde,
  montoDeSubsidio,
  normalizarPeriodo,
  OBSERVACION_CORTADO,
  tarifasPara,
  type EstadoBoleta,
} from "@/lib/boletas";
import { usoDeSocio } from "@/lib/tarifas";
import { subsidioDe } from "@/lib/subsidios";
import { notificar } from "@/lib/notificaciones";
import { bloqueoSii } from "@/lib/sii/bloqueo";
import { emitirAlAprobarLecturas } from "@/lib/sii/automatico";
import { cortadosActuales, ordenesDelComite } from "@/lib/ordenes-datos";

export type ResultadoAccion = { ok: true } | { ok: false; error: string };

/**
 * `codigo` le dice a la pantalla POR QUÉ no se pudo aprobar, para ofrecer la
 * salida correcta (usarla como lectura inicial) en vez de solo un error.
 */
export type ResultadoAprobacion =
  | { ok: true; boletaId?: string }
  | { ok: false; error: string; codigo?: "PRIMERA_LECTURA" | "LECTURA_MENOR" };

const lecturaSchema = z.object({
  socioId: z.string().trim().min(1, "Elige un socio."),
  periodo: z.string().trim().min(1, "El período es obligatorio."),
  valor: z.number().int().min(0, "La lectura no puede ser negativa."),
  observacion: z.string().trim().max(300).optional(),
});

function aEntero(valor: FormDataEntryValue | null): number | null {
  const texto = String(valor ?? "").replace(/[^\d]/g, "");
  return texto === "" ? null : Number(texto);
}

/**
 * Cualquiera de los dos roles puede registrar una lectura: el operador la
 * toma en terreno, pero nada impide que el propio administrador la cargue
 * si él mismo hizo la ronda. Las dos vías quedan igual en PENDIENTE.
 */
/** El operador no pudo leer este medidor: el motivo queda anotado (uno por arranque y mes) para que la directiva lo vea. */
export async function omitirLectura(socioId: string, periodo: string, motivo: string): Promise<ResultadoAccion> {
  const { user, apr } = await requireApr({ secretario: true });
  const texto = motivo.trim().slice(0, 300);
  if (!texto) return { ok: false, error: "Cuenta por qué no se pudo." };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodo)) return { ok: false, error: "El mes no es válido." };
  const socio = await db.query.socios.findFirst({ where: and(eq(socios.id, socioId), eq(socios.aprId, apr.id)), columns: { id: true } });
  if (!socio) return { ok: false, error: "No encontramos ese arranque." };
  await db
    .insert(lecturasOmitidas)
    .values({ aprId: apr.id, socioId, periodo, motivo: texto, registradaPorId: user.id })
    .onConflictDoUpdate({ target: [lecturasOmitidas.socioId, lecturasOmitidas.periodo], set: { motivo: texto, registradaPorId: user.id, createdAt: new Date() } });
  revalidatePath("/panel/lecturas");
  return { ok: true };
}

export async function registrarLectura(
  _prev: ResultadoAccion | null,
  formData: FormData
): Promise<ResultadoAccion> {
  const { user, apr } = await requireApr({ secretario: true });

  const parsed = lecturaSchema.safeParse({
    socioId: formData.get("socioId"),
    periodo: formData.get("periodo"),
    valor: aEntero(formData.get("valor")),
    observacion: formData.get("observacion") || undefined,
  });
  const medidorCambiado = formData.get("medidorCambiado") === "1";
  // «Cuenta como lectura inicial»: la primera lectura de un arranque, como punto de partida (queda aprobada y no cobra nada).
  const comoInicial = formData.get("comoInicial") === "on";
  const finalAnterior = medidorCambiado ? aEntero(formData.get("lecturaFinalAnterior")) : null;

  const marcado = String(formData.get("estadoMedidor") ?? "");
  const estadoMedidor = marcado !== "Normal" && ESTADOS_MEDIDOR.includes(marcado) ? marcado : null;
  const mime = String(formData.get("fotoMime") ?? "");
  const base64 = String(formData.get("fotoBase64") ?? "");
  if (base64 && (!/^image\/(jpeg|png|webp)$/.test(mime) || base64.length > MAX_FOTO_BASE64 || !/^[A-Za-z0-9+/=]+$/.test(base64))) {
    return { ok: false, error: "La foto no es válida o es muy pesada. Saca otra." };
  }

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  const datos = parsed.data;

  const periodo = normalizarPeriodo(datos.periodo);
  if (!periodo) {
    return {
      ok: false,
      error: "El período debe ser un mes válido, por ejemplo 2026-07.",
    };
  }

  const socio = await db.query.socios.findFirst({
    where: and(eq(socios.id, datos.socioId), eq(socios.aprId, apr.id)),
    columns: { id: true },
  });
  if (!socio) {
    return { ok: false, error: "Ese socio no pertenece a tu comité." };
  }

  const pendienteExistente = await db.query.lecturas.findFirst({
    where: and(
      eq(lecturas.socioId, datos.socioId),
      eq(lecturas.periodo, periodo),
      eq(lecturas.estado, "PENDIENTE")
    ),
    columns: { id: true },
  });
  if (pendienteExistente) {
    return {
      ok: false,
      error:
        "Ya hay una lectura pendiente de este socio para ese período. Espera a que se revise antes de cargar otra.",
    };
  }

  /** La lectura y, si la trae, su foto. */
  async function insertar(valores: typeof lecturas.$inferInsert) {
    const [creada] = await db.insert(lecturas).values({ ...valores, estadoMedidor }).returning({ id: lecturas.id });
    if (base64) await db.insert(evidenciasLectura).values({ lecturaId: creada.id, mime, datos: base64 });
    avisarAhora({ aprId: apr.id });
  }

  if (comoInicial) {
    if (medidorCambiado) return { ok: false, error: "Un cambio de medidor no es una lectura inicial: quita una de las dos marcas." };
    // Solo vale si el arranque de verdad no tiene una lectura anterior con la que comparar.
    const hayAnterior = Boolean(await anteriorDelSocio(datos.socioId));

    if (esDirectiva(user.rol)) {
      // La directiva la deja aprobada de inmediato, como punto de partida: no genera boleta.
      if (hayAnterior) return { ok: false, error: "Este arranque ya tiene una lectura anterior: no puede ser la inicial." };
      await insertar({
        socioId: datos.socioId,
        periodo,
        valor: datos.valor,
        observacion: datos.observacion ?? "Lectura inicial",
        estado: "APROBADA",
        registradaPorId: user.id,
        revisadaPorId: user.id,
      });
      return { ok: true };
    }

    // El operador no aprueba: la deja por revisar con la marca «Lectura inicial», y la directiva la aprueba con un clic
    // sin que le pregunte nada. Si entre tanto el arranque ya tiene una anterior (una lectura enviada sin señal), se registra normal.
    if (!hayAnterior) {
      await insertar({
        socioId: datos.socioId,
        periodo,
        valor: datos.valor,
        observacion: datos.observacion ? `Lectura inicial · ${datos.observacion}` : "Lectura inicial",
        registradaPorId: user.id,
      });
      return { ok: true };
    }
  }

  await insertar({
    socioId: datos.socioId,
    periodo,
    valor: datos.valor,
    observacion: datos.observacion ?? null,
    registradaPorId: user.id,
    medidorCambiado,
    lecturaFinalAnterior: finalAnterior,
  });

  return { ok: true };
}

/**
 * Aprobar vuelca la lectura a la Boleta del período: si no existe, la crea;
 * si existe, la recalcula con la lectura actual como nueva lectura actual y
 * la anterior aprobada de este socio.
 *
 * Si el arranque NO tiene lectura anterior, el consumo saldría como el medidor
 * completo (un medidor en 1.250 cobraría 1.250 m³). Por eso se niega, salvo que
 * se pida expresamente `cobrarDesdeCero` (un medidor realmente nuevo, en 0).
 * Lo normal para la primera lectura es `aprobarComoLecturaInicial`.
 */
type Sesion = Awaited<ReturnType<typeof requireAdmin>>;

async function aprobarNucleo(
  { user, apr }: Sesion,
  lecturaId: string,
  opciones: { cobrarDesdeCero?: boolean }
): Promise<ResultadoAprobacion> {

  const lectura = await db
    .select({
      id: lecturas.id,
      socioId: lecturas.socioId,
      periodo: lecturas.periodo,
      valor: lecturas.valor,
      estado: lecturas.estado,
      observacion: lecturas.observacion,
      medidorCambiado: lecturas.medidorCambiado,
      lecturaFinalAnterior: lecturas.lecturaFinalAnterior,
    })
    .from(lecturas)
    .innerJoin(socios, eq(lecturas.socioId, socios.id))
    .where(and(eq(lecturas.id, lecturaId), eq(socios.aprId, apr.id)))
    .limit(1);

  if (lectura.length === 0) {
    return { ok: false, error: "No encontramos esa lectura." };
  }
  if (lectura[0].estado !== "PENDIENTE") {
    return { ok: false, error: "Esa lectura ya fue revisada." };
  }

  const actual = lectura[0];

  // La lectura anterior de este socio, para calcular el consumo: la última aprobada
  // o, si no tiene ninguna, la de su última boleta. Si no hay ni una ni otra, es la primera.
  const anterior = await anteriorDelSocio(actual.socioId);

  // El operador la marcó como lectura inicial y el arranque sigue sin anterior: se aprueba como punto de partida, sin boleta.
  if (!anterior && !opciones.cobrarDesdeCero && actual.observacion?.startsWith("Lectura inicial")) {
    await db.update(lecturas).set({ estado: "APROBADA", revisadaPorId: user.id, updatedAt: new Date() }).where(eq(lecturas.id, lecturaId));
    return { ok: true };
  }

  if (!anterior && !opciones.cobrarDesdeCero) {
    return {
      ok: false,
      codigo: "PRIMERA_LECTURA",
      error:
        "Es la primera lectura de este arranque: no hay una anterior para calcular el consumo. Úsala como lectura inicial, o confirma que quieres cobrar desde 0.",
    };
  }

  const lecturaAnterior = anterior?.valor ?? 0;

  const calculo = calcularDesdeLecturas(
    lecturaAnterior,
    actual.valor,
    tarifasPara(apr, await usoDeSocio(actual.socioId)),
    actual.medidorCambiado ? { lecturaFinalAnterior: actual.lecturaFinalAnterior } : null,
    await subsidioDe(actual.socioId, actual.periodo)
  );

  if (calculo && "error" in calculo) {
    return {
      ok: false,
      error: calculo.error,
      codigo: !actual.medidorCambiado && actual.valor < lecturaAnterior ? "LECTURA_MENOR" : undefined,
    };
  }
  if (!calculo) {
    return {
      ok: false,
      error: "No se pudo calcular el consumo con esa lectura.",
    };
  }

  const fechaEmision = new Date();
  const fechaVencimiento = new Date(
    fechaEmision.getTime() + apr.diasVencimiento * 86_400_000
  );

  const boletaExistente = await db.query.boletas.findFirst({
    where: and(eq(boletas.socioId, actual.socioId), eq(boletas.periodo, actual.periodo)),
    columns: { id: true, montoPagado: true, montoCargos: true, estado: true },
  });

  if (boletaExistente) {
    const bloqueada = await bloqueoSii(boletaExistente.id);
    if (bloqueada) return { ok: false, error: bloqueada };
  }

  let boletaId = boletaExistente?.id;
  if (boletaExistente) {
    await db
      .update(boletas)
      .set({
        lecturaAnterior,
        lecturaActual: actual.valor,
        consumoM3: calculo.consumoM3,
        cargoFijo: calculo.cargoFijo,
        valorM3: calculo.valorM3,
        montoSubsidio: calculo.montoSubsidio,
        // Con los cargos y descuentos que el comité ya había agregado a esa boleta.
        montoTotal: calculo.montoTotal + boletaExistente.montoCargos,
        estado: estadoQueCorresponde(
          calculo.montoTotal + boletaExistente.montoCargos,
          boletaExistente.montoPagado,
          fechaVencimiento,
          boletaExistente.estado as EstadoBoleta
        ),
        updatedAt: new Date(),
      })
      .where(eq(boletas.id, boletaExistente.id));
  } else {
    const [nueva] = await db.insert(boletas).values({
      socioId: actual.socioId,
      periodo: actual.periodo,
      montoTotal: calculo.montoTotal,
      montoPagado: 0,
      estado: estadoQueCorresponde(calculo.montoTotal, 0, fechaVencimiento, "PENDIENTE"),
      fechaEmision,
      fechaVencimiento,
      lecturaAnterior,
      lecturaActual: actual.valor,
      consumoM3: calculo.consumoM3,
      cargoFijo: calculo.cargoFijo,
      valorM3: calculo.valorM3,
      montoSubsidio: calculo.montoSubsidio,
    }).returning({ id: boletas.id });
    boletaId = nueva.id;
  }

  await db
    .update(lecturas)
    .set({ estado: "APROBADA", revisadaPorId: user.id, updatedAt: new Date() })
    .where(eq(lecturas.id, lecturaId));

  return { ok: true, boletaId };
}

function refrescarPantallas() {
  revalidatePath("/panel/boletas");
  revalidatePath("/panel");
}

export async function aprobarLectura(
  lecturaId: string,
  opciones: { cobrarDesdeCero?: boolean } = {}
): Promise<ResultadoAprobacion> {
  const sesion = await requireAdmin({ secretario: true });
  const r = await aprobarNucleo(sesion, lecturaId, opciones);
  if (r.ok) {
    refrescarPantallas();
    const { boletaId } = r;
    if (boletaId) after(() => emitirAlAprobarLecturas(sesion.apr, [boletaId]));
  }
  return r;
}

export type ResultadoAprobacionMasiva =
  | { ok: true; aprobadas: number; fallidas: { id: string; error: string }[] }
  | { ok: false; error: string };

/**
 * Aprueba varias lecturas de una vez y genera sus boletas. Cada una pasa por las
 * mismas reglas que al aprobar de a una: una primera lectura (sin anterior) o una
 * menor que la anterior NO se aprueba aquí, queda como fallida con su motivo.
 */
export async function aprobarLecturasListas(
  ids: string[]
): Promise<ResultadoAprobacionMasiva> {
  const sesion = await requireAdmin({ secretario: true });

  if (!Array.isArray(ids) || ids.length === 0) {
    return { ok: false, error: "No hay lecturas para aprobar." };
  }
  if (ids.length > 2000) {
    return { ok: false, error: "Máximo 2.000 lecturas por vez." };
  }

  let aprobadas = 0;
  const fallidas: { id: string; error: string }[] = [];
  const generadas: string[] = [];
  for (const id of ids) {
    const r = await aprobarNucleo(sesion, String(id), {});
    if (r.ok) {
      aprobadas++;
      if (r.boletaId) generadas.push(r.boletaId);
    } else fallidas.push({ id: String(id), error: r.error });
  }

  if (generadas.length > 0) {
    const n = generadas.length;
    await notificar(sesion.apr.id, { tipo: "BOLETAS", titulo: n === 1 ? "1 boleta emitida" : `${n.toLocaleString("es-CL")} boletas emitidas`, detalle: "De las lecturas aprobadas", href: "/panel/boletas" });
  }
  refrescarPantallas();
  after(() => emitirAlAprobarLecturas(sesion.apr, generadas));
  return { ok: true, aprobadas, fallidas };
}

/**
 * Aprueba una lectura como PUNTO DE PARTIDA: queda registrada y será la
 * "anterior" de la próxima, pero no genera boleta ni cobra consumo. Sirve para
 * la primera lectura de un arranque y para un medidor que se cambió por otro.
 */
export async function aprobarComoLecturaInicial(
  lecturaId: string
): Promise<ResultadoAccion> {
  const { user, apr } = await requireAdmin({ secretario: true });

  const lectura = await db
    .select({ id: lecturas.id, estado: lecturas.estado })
    .from(lecturas)
    .innerJoin(socios, eq(lecturas.socioId, socios.id))
    .where(and(eq(lecturas.id, lecturaId), eq(socios.aprId, apr.id)))
    .limit(1);

  if (lectura.length === 0) {
    return { ok: false, error: "No encontramos esa lectura." };
  }
  if (lectura[0].estado !== "PENDIENTE") {
    return { ok: false, error: "Esa lectura ya fue revisada." };
  }

  await db
    .update(lecturas)
    .set({ estado: "APROBADA", revisadaPorId: user.id, updatedAt: new Date() })
    .where(eq(lecturas.id, lecturaId));

  return { ok: true };
}

/** La lectura con el id dado, solo si es de un arranque del comité. */
async function lecturaDelComite(lecturaId: string, aprId: string) {
  const r = await db
    .select({
      id: lecturas.id,
      socioId: lecturas.socioId,
      periodo: lecturas.periodo,
      valor: lecturas.valor,
      estado: lecturas.estado,
      createdAt: lecturas.createdAt,
      medidorCambiado: lecturas.medidorCambiado,
      lecturaFinalAnterior: lecturas.lecturaFinalAnterior,
    })
    .from(lecturas)
    .innerJoin(socios, eq(lecturas.socioId, socios.id))
    .where(and(eq(lecturas.id, lecturaId), eq(socios.aprId, aprId)))
    .limit(1);
  return r[0] ?? null;
}

type LecturaCargada = NonNullable<Awaited<ReturnType<typeof lecturaDelComite>>>;

/**
 * Una lectura aprobada es la base del consumo de la siguiente. Por eso solo se
 * puede tocar la ULTIMA aprobada de un arranque: si hay una posterior, ya se
 * calculó contra esta y cambiarla dejaría sus números incoherentes.
 */
async function esUltimaAprobada(l: LecturaCargada) {
  const posterior = await db.query.lecturas.findFirst({
    where: and(
      eq(lecturas.socioId, l.socioId),
      eq(lecturas.estado, "APROBADA"),
      gt(lecturas.createdAt, l.createdAt),
      ne(lecturas.id, l.id)
    ),
    columns: { id: true },
  });
  return !posterior;
}

const MENSAJE_HAY_POSTERIORES =
  "Este arranque ya tiene lecturas más nuevas que parten de esta. Modifica primero la más reciente.";

/** La boleta del período, si salió de ESTA lectura (sus números coinciden); una boleta hecha a mano no. */
async function boletaDeLectura(l: LecturaCargada) {
  const boleta = await db.query.boletas.findFirst({
    where: and(eq(boletas.socioId, l.socioId), eq(boletas.periodo, l.periodo)),
  });
  return boleta && boleta.lecturaActual === l.valor ? boleta : null;
}

export type ResultadoEdicion =
  | { ok: true; boletaActualizada: boolean }
  | { ok: false; error: string };

/**
 * Corrige el valor (o la observación) de una lectura. Pendiente: se cambia y
 * listo. Aprobada: solo la última del arranque, y se recalcula la boleta que
 * generó, conservando lo ya pagado.
 */
export async function editarLectura(
  lecturaId: string,
  valorCrudo: number,
  observacion: string
): Promise<ResultadoEdicion> {
  const { apr } = await requireAdmin({ secretario: true });

  const valor = Number(valorCrudo);
  if (!Number.isInteger(valor) || valor < 0) {
    return { ok: false, error: "La lectura debe ser un número entero, 0 o más." };
  }
  const nota = String(observacion ?? "").trim().slice(0, 300) || null;

  const l = await lecturaDelComite(lecturaId, apr.id);
  if (!l) return { ok: false, error: "No encontramos esa lectura." };

  if (l.estado === "RECHAZADA") {
    return {
      ok: false,
      error: "Una lectura rechazada no se edita: elimínala y carga la correcta.",
    };
  }

  if (l.estado === "PENDIENTE") {
    await db
      .update(lecturas)
      .set({ valor, observacion: nota, updatedAt: new Date() })
      .where(eq(lecturas.id, l.id));
    refrescarPantallas();
    return { ok: true, boletaActualizada: false };
  }

  if (!(await esUltimaAprobada(l))) {
    return { ok: false, error: MENSAJE_HAY_POSTERIORES };
  }

  // La anterior de esta: la aprobada inmediatamente antes.
  const previa = await db
    .select({ valor: lecturas.valor })
    .from(lecturas)
    .where(
      and(
        eq(lecturas.socioId, l.socioId),
        eq(lecturas.estado, "APROBADA"),
        ne(lecturas.id, l.id),
        lt(lecturas.createdAt, l.createdAt)
      )
    )
    .orderBy(desc(lecturas.createdAt))
    .limit(1);
  const boleta = await boletaDeLectura(l);
  const bloqueada = boleta ? await bloqueoSii(boleta.id) : null;
  if (bloqueada) return { ok: false, error: bloqueada };
  // Sin una lectura aprobada antes, la base es la que tenía su boleta (la que venía de antes).
  const anterior = previa[0]?.valor ?? boleta?.lecturaAnterior ?? null;

  if (!l.medidorCambiado && anterior !== null && valor < anterior) {
    return {
      ok: false,
      error: `La lectura no puede ser menor que la anterior (${anterior}).`,
    };
  }

  let calculo: ReturnType<typeof calcularDesdeLecturas> = null;
  if (boleta) {
    calculo = calcularDesdeLecturas(
      anterior ?? 0,
      valor,
      tarifasPara(apr, await usoDeSocio(l.socioId)),
      l.medidorCambiado ? { lecturaFinalAnterior: l.lecturaFinalAnterior } : null,
      await subsidioDe(l.socioId, l.periodo)
    );
    if (calculo && "error" in calculo) return { ok: false, error: calculo.error };
    if (!calculo) {
      return { ok: false, error: "No se pudo recalcular la boleta con esa lectura." };
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .update(lecturas)
      .set({ valor, observacion: nota, updatedAt: new Date() })
      .where(eq(lecturas.id, l.id));

    if (boleta && calculo && !("error" in calculo)) {
      await tx
        .update(boletas)
        .set({
          lecturaAnterior: anterior ?? 0,
          lecturaActual: valor,
          consumoM3: calculo.consumoM3,
          cargoFijo: calculo.cargoFijo,
          valorM3: calculo.valorM3,
          montoSubsidio: calculo.montoSubsidio,
          // El agua recalculada, más los cargos y descuentos que el comité agregó a la boleta.
          montoTotal: calculo.montoTotal + boleta.montoCargos,
          estado: estadoQueCorresponde(
            calculo.montoTotal + boleta.montoCargos,
            boleta.montoPagado,
            boleta.fechaVencimiento,
            boleta.estado as EstadoBoleta
          ),
          updatedAt: new Date(),
        })
        .where(eq(boletas.id, boleta.id));
    }
  });

  refrescarPantallas();
  return { ok: true, boletaActualizada: Boolean(boleta) };
}

export type ResultadoEliminacion =
  | { ok: true }
  | { ok: false; error: string; codigo?: "TIENE_BOLETA" };

/**
 * Elimina una lectura. Pendiente o rechazada: se borra. Aprobada: solo la última
 * del arranque; si generó una boleta, hay que confirmar que se elimina también,
 * y no se permite si ya tiene pagos registrados.
 */
export async function eliminarLectura(
  lecturaId: string,
  opciones: { tambienBoleta?: boolean } = {}
): Promise<ResultadoEliminacion> {
  const { apr } = await requireAdmin({ secretario: true });

  const l = await lecturaDelComite(lecturaId, apr.id);
  if (!l) return { ok: false, error: "No encontramos esa lectura." };

  if (l.estado !== "APROBADA") {
    await db.delete(lecturas).where(eq(lecturas.id, l.id));
    refrescarPantallas();
    return { ok: true };
  }

  if (!(await esUltimaAprobada(l))) {
    return { ok: false, error: MENSAJE_HAY_POSTERIORES };
  }

  const boleta = await boletaDeLectura(l);

  if (boleta) {
    const bloqueada = await bloqueoSii(boleta.id);
    if (bloqueada) return { ok: false, error: bloqueada };
    if (!opciones.tambienBoleta) {
      return {
        ok: false,
        codigo: "TIENE_BOLETA",
        error: `Esta lectura generó la boleta de ${l.periodo}. Para eliminarla hay que eliminar también esa boleta.`,
      };
    }
    if (boleta.montoPagado > 0) {
      return {
        ok: false,
        error:
          "La boleta ya tiene pagos registrados. Anúlala o elimínala primero desde Boletas.",
      };
    }
    await db.transaction(async (tx) => {
      await tx.delete(boletas).where(eq(boletas.id, boleta.id));
      await tx.delete(lecturas).where(eq(lecturas.id, l.id));
    });
  } else {
    await db.delete(lecturas).where(eq(lecturas.id, l.id));
  }

  refrescarPantallas();
  return { ok: true };
}

export async function rechazarLectura(
  lecturaId: string,
  motivo: string
): Promise<ResultadoAccion> {
  const { user, apr } = await requireAdmin({ secretario: true });

  const motivoLimpio = motivo.trim();
  if (!motivoLimpio) {
    return { ok: false, error: "Indica por qué se rechaza, para que el operador sepa qué corregir." };
  }

  const lectura = await db
    .select({ id: lecturas.id, estado: lecturas.estado })
    .from(lecturas)
    .innerJoin(socios, eq(lecturas.socioId, socios.id))
    .where(and(eq(lecturas.id, lecturaId), eq(socios.aprId, apr.id)))
    .limit(1);

  if (lectura.length === 0) {
    return { ok: false, error: "No encontramos esa lectura." };
  }
  if (lectura[0].estado !== "PENDIENTE") {
    return { ok: false, error: "Esa lectura ya fue revisada." };
  }

  await db
    .update(lecturas)
    .set({
      estado: "RECHAZADA",
      revisadaPorId: user.id,
      motivoRechazo: motivoLimpio,
      updatedAt: new Date(),
    })
    .where(eq(lecturas.id, lecturaId));

  return { ok: true };
}

export type ResultadoInvitacion =
  | { ok: true; url: string; comite: string }
  | { ok: false; error: string };

export async function generarInvitacionOperador(rol: "OPERADOR" | "TESORERO" | "REVISOR" | "SECRETARIO" = "OPERADOR"): Promise<ResultadoInvitacion> {
  // Invitar al equipo es solo del administrador.
  const { apr } = await requireAdmin();

  // El tesorero y el revisor de cuentas trabajan con las finanzas: solo tienen sentido en los planes que las incluyen.
  if ((rol === "TESORERO" || rol === "REVISOR") && !puede(apr.plan as Plan, "finanzas")) {
    return { ok: false, error: "Las finanzas están disponibles desde el plan Estándar." };
  }

  // Operadores con acceso + invitaciones sin usar: el tope del plan los cuenta a todos.
  const limite = LIMITE_TECNICOS[apr.plan as Plan];
  if (rol === "OPERADOR" && Number.isFinite(limite)) {
    const [{ n: tecnicos }] = await db
      .select({ n: count() })
      .from(userTable)
      .where(and(eq(userTable.aprId, apr.id), eq(userTable.rol, "OPERADOR")));
    const [{ n: pendientes }] = await db
      .select({ n: count() })
      .from(invitaciones)
      .where(
        and(
          eq(invitaciones.aprId, apr.id),
          eq(invitaciones.rol, "OPERADOR"),
          isNull(invitaciones.usadaPor),
          gt(invitaciones.expiraEn, new Date())
        )
      );
    if (tecnicos + pendientes >= limite) {
      return {
        ok: false,
        error: `Tu plan ${NOMBRE_PLAN[apr.plan as Plan]} permite ${limite} ${limite === 1 ? "operador" : "operadores"}. Pasa a un plan mayor para invitar a más.`,
      };
    }
  }

  const invitacion = await crearInvitacion(apr.id, rol);

  const dominio = process.env.NEXT_PUBLIC_DOMINIO_RAIZ ?? "facilapr.cl";
  return { ok: true, url: `https://${dominio}/invitacion/${invitacion.codigo}`, comite: apr.nombre };
}

export type ResultadoCargoFijo = { ok: true; creadas: number; yaTenian: number } | { ok: false; error: string };

/**
 * Crea la boleta del mes, solo con el cargo fijo, a cada socio con el servicio cortado (corte completado y sin reposición).
 * Sin consumo ni lecturas; el subsidio, si lo tiene, se aplica igual. Quien ya tiene boleta ese mes no se toca, así que
 * repetirlo no duplica nada. No se emite al SII: queda como deuda.
 */
export async function generarCargoFijoCortados(periodoCrudo: string): Promise<ResultadoCargoFijo> {
  const { apr } = await requireAdmin({ secretario: true });
  const periodo = normalizarPeriodo(String(periodoCrudo ?? ""));
  if (!periodo) return { ok: false, error: "El mes no es válido." };

  const cortados = cortadosActuales(await ordenesDelComite(apr.id));
  if (cortados.length === 0) return { ok: true, creadas: 0, yaTenian: 0 };

  const fechaEmision = new Date();
  const fechaVencimiento = new Date(fechaEmision.getTime() + apr.diasVencimiento * 86_400_000);
  let creadas = 0;
  let yaTenian = 0;

  for (const corte of cortados) {
    const tarifas = tarifasPara(apr, await usoDeSocio(corte.socioId));
    if (tarifas.cargoFijo === null || tarifas.valorM3 === null) {
      return { ok: false, error: "Define el cargo fijo y el valor del m³ en Configuración → Facturación." };
    }
    const existente = await db.query.boletas.findFirst({
      where: and(eq(boletas.socioId, corte.socioId), eq(boletas.periodo, periodo)),
      columns: { id: true },
    });
    if (existente) {
      yaTenian++;
      continue;
    }
    const montoSubsidio = montoDeSubsidio(tarifas.cargoFijo, tarifas.valorM3, 0, await subsidioDe(corte.socioId, periodo));
    const montoTotal = tarifas.cargoFijo - montoSubsidio;
    await db.insert(boletas).values({
      socioId: corte.socioId,
      periodo,
      montoTotal,
      montoPagado: 0,
      estado: estadoQueCorresponde(montoTotal, 0, fechaVencimiento, "PENDIENTE"),
      fechaEmision,
      fechaVencimiento,
      consumoM3: 0,
      cargoFijo: tarifas.cargoFijo,
      valorM3: tarifas.valorM3,
      montoSubsidio,
      observacion: OBSERVACION_CORTADO,
    });
    creadas++;
  }
  refrescarPantallas();
  revalidatePath("/panel/lecturas");
  return { ok: true, creadas, yaTenian };
}
