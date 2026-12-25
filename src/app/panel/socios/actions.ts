"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { boletas, lecturas, socioFacturas, socios } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { cuentaDeSocio } from "@/lib/socios-acceso";
import { borrarArchivos, clavesDeSocios } from "@/lib/adjuntos";
import { huellaDeClave, urlInvitacionSocio, urlRestablecerClave } from "@/lib/invitacion-socio";
import { normalizarRut, normalizarTelefono } from "@/lib/formato";
import { codigoPg, mensajeError, restriccionPg, textoErrorPg } from "@/lib/db-errores";

const socioSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre es obligatorio."),
  // Opcional: un usuario (no socio) puede no tener RUT. Una persona con varios
  // arranques repite el suyo en cada uno.
  rut: z.string().trim().optional(),
  tipo: z.enum(["SOCIO", "USUARIO"]).default("SOCIO"),
  uso: z.enum(["RESIDENCIAL", "COMERCIAL"]).default("RESIDENCIAL"),
  // Opcional: hay comités donde parte de los socios no ha entregado su número.
  // Sin teléfono el socio igual tiene boletas y panel; solo no recibe WhatsApp.
  telefono: z.string().trim().optional(),
  direccion: z.string().trim().optional(),
  numeroCliente: z.string().trim().optional(),
});

/** Al fallar devuelve también lo que se escribió: React vacía el formulario después de cada envío y, sin esto, quien se equivoca en un dato tendría que volver a escribirlo todo. */
export type ResultadoAccion = { ok: true; aviso?: string } | { ok: false; error: string; valores?: Record<string, string>; intento?: number };

/** Lo que había en el formulario, para devolverlo si el envío falla. */
function conValores(formData: FormData) {
  const campos = ["nombre", "rut", "telefono", "tipo", "uso", "numeroCliente", "direccion"];
  const valores: Record<string, string> = Object.fromEntries(campos.map((c) => [c, String(formData.get(c) ?? "")]));
  valores.whatsappConsentimiento = formData.get("whatsappConsentimiento") === "on" ? "on" : "";
  valores.pideFactura = formData.get("pideFactura") === "on" ? "on" : "";
  return { valores, intento: Date.now() };
}

/** La casilla marcada llega como "on"; sin marcar, no llega. */
const aceptaWhatsapp = (formData: FormData) => formData.get("whatsappConsentimiento") === "on";

const pideFactura = (formData: FormData) => ({ pideFactura: formData.get("pideFactura") === "on" });

/** Guarda los datos de factura si vienen. Devuelve un aviso si no se pudo: el socio ya quedó guardado. */
async function guardarFactura(socioId: string, formData: FormData): Promise<string | undefined> {
  if (formData.get("pideFactura") !== "on") return;
  const texto = (campo: string) => String(formData.get(campo) ?? "").trim().slice(0, 120);
  const datos = { razonSocial: texto("facturaRazon"), rut: texto("facturaRut"), giro: texto("facturaGiro") || null, correo: texto("facturaCorreo") };
  if (!datos.razonSocial || !datos.rut || !datos.correo) return;
  const fila = { ...datos, rut: normalizarRut(datos.rut), updatedAt: new Date() };
  try {
    await db.insert(socioFacturas).values({ socioId, ...fila }).onConflictDoUpdate({ target: socioFacturas.socioId, set: fila });
  } catch (error) {
    console.error("Socios: no se guardaron los datos de factura:", error);
    return "El socio quedó guardado, pero sus datos de factura no.";
  }
}

/** Vacío = sin teléfono (null); lo demás se normaliza a E.164. */
function telefonoOpcional(valor: string | undefined) {
  return valor ? normalizarTelefono(valor) : null;
}

export async function crearSocio(
  _prev: ResultadoAccion | null,
  formData: FormData
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  const parsed = socioSchema.safeParse({
    nombre: formData.get("nombre"),
    rut: formData.get("rut") || undefined,
    tipo: formData.get("tipo") || undefined,
    uso: formData.get("uso") || undefined,
    telefono: formData.get("telefono") || undefined,
    direccion: formData.get("direccion") || undefined,
    numeroCliente: formData.get("numeroCliente") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message, ...conValores(formData) };
  }

  const datos = parsed.data;

  let nuevoId: string;
  try {
    const [creado] = await db.insert(socios).values({
      aprId: apr.id,
      nombre: datos.nombre,
      rut: datos.rut ? normalizarRut(datos.rut) : null,
      tipo: datos.tipo,
      uso: datos.uso,
      telefono: telefonoOpcional(datos.telefono),
      direccion: datos.direccion,
      numeroCliente: datos.numeroCliente,
      whatsappConsentimiento: aceptaWhatsapp(formData),
      whatsappConsentimientoAt: aceptaWhatsapp(formData) ? new Date() : null,
      ...pideFactura(formData),
    }).returning({ id: socios.id });
    nuevoId = creado.id;
  } catch (error) {
    const mensaje = textoErrorPg(error);

    if (mensaje.includes("Socio_apr_tipo_numero_key")) {
      return { ok: false, error: `Ya hay un arranque con el N.º ${datos.numeroCliente ?? ""} (de tipo ${datos.tipo === "USUARIO" ? "usuario" : "socio"}). Usa otro número o déjalo vacío.`, ...conValores(formData) };
    }

    // Se deja el error completo en el registro del servidor y, en pantalla, el código de Postgres: sin eso un fallo de la base
    // de datos se ve igual que cualquier otro y no hay cómo saber qué pasó.
    console.error("Socios: no se pudo crear:", error);
    const codigo = codigoPg(error);
    const restriccion = restriccionPg(error);
    return { ok: false, error: `${mensajeError(error, "No pudimos guardar el socio. Inténtalo otra vez.")}${codigo ? ` (código ${codigo}${restriccion ? `, ${restriccion}` : ""})` : ""}`, ...conValores(formData) };
  }

  const aviso = await guardarFactura(nuevoId, formData);
  revalidatePath("/panel/socios");
  return { ok: true, aviso };
}

export async function editarSocio(
  _prev: ResultadoAccion | null,
  formData: FormData
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  const socioId = String(formData.get("socioId") ?? "");
  if (!socioId) {
    return { ok: false, error: "No pudimos identificar al socio." };
  }

  const parsed = socioSchema.safeParse({
    nombre: formData.get("nombre"),
    rut: formData.get("rut") || undefined,
    tipo: formData.get("tipo") || undefined,
    uso: formData.get("uso") || undefined,
    telefono: formData.get("telefono") || undefined,
    direccion: formData.get("direccion") || undefined,
    numeroCliente: formData.get("numeroCliente") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message, ...conValores(formData) };
  }

  const datos = parsed.data;

  const rutNuevo = datos.rut ? normalizarRut(datos.rut) : null;

  let editado: boolean;
  try {
    const [previo] = await db
      .select({ rut: socios.rut })
      .from(socios)
      .where(and(eq(socios.id, socioId), eq(socios.aprId, apr.id)));

    const filas = await db
      .update(socios)
      .set({
        nombre: datos.nombre,
        rut: rutNuevo,
        tipo: datos.tipo,
        uso: datos.uso,
        telefono: telefonoOpcional(datos.telefono),
        direccion: datos.direccion ?? null,
        numeroCliente: datos.numeroCliente ?? null,
        whatsappConsentimiento: aceptaWhatsapp(formData),
        // Si ya había aceptado, se conserva desde cuándo.
        whatsappConsentimientoAt: aceptaWhatsapp(formData)
          ? sql`coalesce(${socios.whatsappConsentimientoAt}, now())`
          : null,
        ...pideFactura(formData),
        updatedAt: new Date(),
      })
      // El filtro por aprId impide editar un socio de otro comité.
      .where(and(eq(socios.id, socioId), eq(socios.aprId, apr.id)))
      .returning({ id: socios.id });
    editado = filas.length > 0;

    // Cada boleta guarda el RUT del día en que se emitió. Si se corrige el RUT del socio, las que aún se cobran lo
    // siguen: sin esto la misma persona queda con boletas a nombre de RUT distintos. Las pagadas y las que ya tienen
    // boleta electrónica del SII se dejan como salieron.
    if (editado && previo?.rut && previo.rut !== rutNuevo) {
      await db
        .update(boletas)
        .set({ titularRut: rutNuevo })
        .where(
          and(
            eq(boletas.socioId, socioId),
            eq(boletas.titularRut, previo.rut),
            inArray(boletas.estado, ["PENDIENTE", "VENCIDA"]),
            sql`not exists (select 1 from "SiiDocumento" d where d."boletaId" = ${boletas.id} and d."estado" <> 'ANULADA')`
          )
        );
    }
  } catch (error) {
    const mensaje = textoErrorPg(error);

    if (mensaje.includes("Socio_apr_tipo_numero_key")) {
      return { ok: false, error: `Ya hay otro arranque con el N.º ${datos.numeroCliente ?? ""} (de tipo ${datos.tipo === "USUARIO" ? "usuario" : "socio"}). Usa otro número o déjalo vacío.`, ...conValores(formData) };
    }

    return {
      ok: false,
      error: "No pudimos guardar los cambios. Inténtalo otra vez.",
      ...conValores(formData),
    };
  }

  // Solo si el socio es de este comité.
  const aviso = editado ? await guardarFactura(socioId, formData) : undefined;
  revalidatePath("/panel/socios");
  return { ok: true, aviso };
}

export async function alternarActivo(
  socioId: string,
  activo: boolean
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  await db
    .update(socios)
    .set({ activo, updatedAt: new Date() })
    .where(and(eq(socios.id, socioId), eq(socios.aprId, apr.id)));

  revalidatePath("/panel/socios");
  return { ok: true };
}

export async function eliminarSocio(socioId: string): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  const archivos = await clavesDeSocios([socioId]);
  // El filtro por aprId impide borrar un socio de otro comité.
  const borrado = await db
    .delete(socios)
    .where(and(eq(socios.id, socioId), eq(socios.aprId, apr.id)))
    .returning({ id: socios.id });
  if (borrado.length > 0) await borrarArchivos(archivos);

  revalidatePath("/panel/socios");
  return { ok: true };
}

export type ResultadoMasivoSocios =
  | { ok: true; hechos: number; omitidos: number }
  | { ok: false; error: string };

const MAX_MASIVO = 2000;

function idsValidos(ids: unknown): string[] | null {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_MASIVO) return null;
  return [...new Set(ids.map((i) => String(i)))];
}

/** Desactiva varios arranques de una vez. No borra nada: conservan su historial. */
export async function desactivarSocios(ids: string[]): Promise<ResultadoMasivoSocios> {
  return cambiarActivoSocios(ids, false);
}

/** Vuelve a activar varios arranques de una vez. */
export async function activarSocios(ids: string[]): Promise<ResultadoMasivoSocios> {
  return cambiarActivoSocios(ids, true);
}

async function cambiarActivoSocios(
  ids: string[],
  activo: boolean
): Promise<ResultadoMasivoSocios> {
  const { apr } = await requireAdmin();
  const lista = idsValidos(ids);
  if (!lista) return { ok: false, error: "Elige entre 1 y 2.000 socios." };

  const hechos = await db
    .update(socios)
    .set({ activo, updatedAt: new Date() })
    .where(and(eq(socios.aprId, apr.id), inArray(socios.id, lista)))
    .returning({ id: socios.id });

  revalidatePath("/panel/socios");
  revalidatePath("/panel");
  return { ok: true, hechos: hechos.length, omitidos: lista.length - hechos.length };
}

/**
 * Elimina varios arranques, pero SOLO los que no tienen lecturas ni boletas ni
 * una cuenta de portal: los demás se saltan (para esos, usa Desactivar). Así una
 * limpieza masiva nunca se lleva el historial de cobros.
 */
export async function eliminarSociosSinMovimientos(
  ids: string[]
): Promise<ResultadoMasivoSocios> {
  const { apr } = await requireAdmin();
  const lista = idsValidos(ids);
  if (!lista) return { ok: false, error: "Elige entre 1 y 2.000 socios." };

  const propios = await db.query.socios.findMany({
    where: and(eq(socios.aprId, apr.id), inArray(socios.id, lista)),
    columns: { id: true, userId: true },
  });
  const idsPropios = propios.map((s) => s.id);
  if (idsPropios.length === 0) return { ok: true, hechos: 0, omitidos: lista.length };

  const conBoletas = await db
    .selectDistinct({ id: boletas.socioId })
    .from(boletas)
    .where(inArray(boletas.socioId, idsPropios));
  const conLecturas = await db
    .selectDistinct({ id: lecturas.socioId })
    .from(lecturas)
    .where(inArray(lecturas.socioId, idsPropios));
  const conMovimientos = new Set([
    ...conBoletas.map((b) => b.id),
    ...conLecturas.map((l) => l.id),
  ]);

  const borrables = propios
    .filter((s) => !s.userId && !conMovimientos.has(s.id))
    .map((s) => s.id);

  if (borrables.length > 0) {
    const archivos = await clavesDeSocios(borrables);
    await db
      .delete(socios)
      .where(and(eq(socios.aprId, apr.id), inArray(socios.id, borrables)));
    await borrarArchivos(archivos);
  }

  revalidatePath("/panel/socios");
  revalidatePath("/panel");
  return {
    ok: true,
    hechos: borrables.length,
    omitidos: lista.length - borrables.length,
  };
}

/**
 * Genera el enlace con el que un socio elige su clave nueva. La directiva NUNCA
 * elige ni ve la clave: solo recibe este enlace para hacérselo llegar al socio
 * (por WhatsApp, en general). El enlace es personal, vence en 48 horas y sirve
 * una sola vez: apenas el socio cambia su clave, deja de funcionar.
 *
 * Una persona con varios arranques comparte una sola cuenta (se busca por RUT),
 * y solo se toca a alguien de este comité.
 */
export async function generarEnlaceRestablecerClave(
  socioId: string
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const { apr } = await requireAdmin();

  if (!apr.slug) {
    return {
      ok: false,
      error: "Primero define el enlace de tu comité en Configuración: va dentro del mensaje.",
    };
  }

  const cuenta = await cuentaDeSocio(socioId, apr.id);
  if (!cuenta) {
    return { ok: false, error: "Este socio todavía no tiene cuenta en el portal." };
  }

  return {
    ok: true,
    url: urlRestablecerClave(apr.slug, cuenta.socio.id, huellaDeClave(cuenta.claveHash)),
  };
}

/** El enlace para que un socio que todavía no tiene cuenta elija su clave (el mismo de «Invitar al portal»). */
export async function generarEnlaceInvitacion(socioId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const { apr } = await requireAdmin();
  if (!apr.slug) return { ok: false, error: "Primero define el enlace de tu comité en Configuración: va dentro del mensaje." };
  const socio = await db.query.socios.findFirst({ where: and(eq(socios.id, socioId), eq(socios.aprId, apr.id)), columns: { id: true, rut: true } });
  if (!socio) return { ok: false, error: "Socio no encontrado." };
  if (!socio.rut) return { ok: false, error: "Este socio no tiene RUT en el padrón." };
  return { ok: true, url: urlInvitacionSocio(apr.slug, socio.id) };
}

/**
 * La directiva deja constancia de si estos socios aceptaron recibir WhatsApp
 * automáticos de su comité (Meta lo exige). Es el comité quien tiene ese acuerdo
 * con sus socios; Facilapr solo guarda la marca y desde cuándo.
 */
export async function marcarConsentimientoWhatsapp(
  ids: string[],
  acepta: boolean
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();
  if (!Array.isArray(ids) || ids.length === 0) return { ok: false, error: "No hay socios seleccionados." };

  await db
    .update(socios)
    .set({
      whatsappConsentimiento: acepta,
      whatsappConsentimientoAt: acepta ? new Date() : null,
      updatedAt: new Date(),
    })
    // El filtro por aprId impide tocar socios de otro comité.
    .where(and(eq(socios.aprId, apr.id), inArray(socios.id, ids.slice(0, 2000))));

  revalidatePath("/panel/socios");
  return { ok: true };
}

/** Marcar varios arranques como residenciales o comerciales de una vez. */
export async function cambiarUsoSocios(
  ids: string[],
  uso: "RESIDENCIAL" | "COMERCIAL"
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();
  if (uso !== "RESIDENCIAL" && uso !== "COMERCIAL") return { ok: false, error: "Uso no válido." };
  if (!Array.isArray(ids) || ids.length === 0) return { ok: false, error: "No hay socios seleccionados." };

  await db
    .update(socios)
    .set({ uso, updatedAt: new Date() })
    // El filtro por aprId impide tocar socios de otro comité.
    .where(and(eq(socios.aprId, apr.id), inArray(socios.id, ids.slice(0, 1000))));

  revalidatePath("/panel/socios");
  revalidatePath("/panel");
  return { ok: true };
}
