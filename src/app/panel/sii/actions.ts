"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiConfigs, siiDocumentos, siiFolios } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { normalizarRut, rutValido } from "@/lib/formato";
import { cifradoListo, cifrarSii, descifrarSii, revisarCertificado, siiHabilitado } from "@/lib/sii/seguridad";
import { leerCaf, nombreTipoBoleta, TIPOS_BOLETA, TIPOS_DTE } from "@/lib/sii/folios";
import { MAXIMO_POR_PEDIDO, pedirFoliosSii } from "@/lib/sii/pedido-folios";
import { emitir, reemitir, type ResultadoEmision } from "@/lib/sii/emision";
import { emitirSet } from "@/lib/sii/certificacion";
import { abrirCertificado } from "@/lib/sii/dte/certificado";
import { ambienteDe, pedirToken, type Ambiente } from "@/lib/sii/conexion";
import { consultarEnvios, enviarPendientes, type ResultadoConsulta, type ResultadoEnvio } from "@/lib/sii/envio";
import { emitirFacturas, emitirNotaCredito, type ResultadoFacturas, type ResultadoNota } from "@/lib/sii/factura-emision";
import { emitirSetFactura } from "@/lib/sii/certificacion-factura";
import { consultarFacturas, enviarFacturasPendientes, type ResultadoConsultaDte, type ResultadoEnvioDte } from "@/lib/sii/envio-dte";

export type ResultadoSii = { ok: true } | { ok: false; error: string };

const MAXIMO_ARCHIVO = 100_000;

/** Solo la directiva de un comité con el módulo activado, y con el cifrado configurado. */
async function comite() {
  const sesion = await requireAdmin();
  if (!siiHabilitado(sesion.apr.slug, sesion.apr.plan)) return { ok: false as const, error: "Las boletas al SII no están activadas para tu comité." };
  if (!cifradoListo()) return { ok: false as const, error: "Falta configurar el cifrado en el servidor." };
  return { ok: true as const, ...sesion };
}

const texto = (formData: FormData, campo: string, maximo: number) => String(formData.get(campo) ?? "").trim().slice(0, maximo);

async function guardarConfig(aprId: string, valores: Partial<typeof siiConfigs.$inferInsert>) {
  const datos = { ...valores, updatedAt: new Date() };
  await db
    .insert(siiConfigs)
    .values({ aprId, ...datos })
    .onConflictDoUpdate({ target: siiConfigs.aprId, set: datos });
  revalidatePath("/panel/sii");
}

/** Los datos del comité como emisor, tal como figuran en el SII. */
export async function guardarEmisor(_prev: ResultadoSii | null, formData: FormData): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;

  const rut = normalizarRut(texto(formData, "rutEmisor", 20));
  if (!rutValido(rut)) return { ok: false, error: "El RUT del comité no es válido." };
  const razonSocial = texto(formData, "razonSocial", 100);
  const giro = texto(formData, "giro", 80);
  const direccion = texto(formData, "direccion", 70);
  const comuna = texto(formData, "comuna", 20);
  if (!razonSocial || !giro || !direccion || !comuna) return { ok: false, error: "Completa razón social, giro, dirección y comuna." };
  const tipoBoleta = Number(formData.get("tipoBoleta"));
  if (!TIPOS_BOLETA.some((t) => t.tipo === tipoBoleta)) return { ok: false, error: "Elige el tipo de boleta." };
  const acteco = texto(formData, "acteco", 7);
  if (acteco && !/^\d{5,7}$/.test(acteco)) return { ok: false, error: "El código de actividad lleva entre 5 y 7 cifras." };
  const numero = texto(formData, "resolucionNumero", 10);
  if (numero && !/^\d+$/.test(numero)) return { ok: false, error: "El número de resolución lleva solo cifras." };
  const fecha = texto(formData, "resolucionFecha", 10);
  if (fecha && !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, error: "La fecha de resolución no es válida." };

  await guardarConfig(c.apr.id, {
    rutEmisor: rut,
    razonSocial,
    giro,
    direccion,
    comuna,
    tipoBoleta,
    acteco: acteco ? Number(acteco) : null,
    resolucionNumero: numero ? Number(numero) : null,
    resolucionFecha: fecha || null,
  });
  return { ok: true };
}

/** Guarda cifrado el certificado digital del representante, con su autorización. */
export async function guardarCertificado(_prev: ResultadoSii | null, formData: FormData): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;

  const rut = normalizarRut(texto(formData, "representanteRut", 20));
  const nombre = texto(formData, "representanteNombre", 100);
  if (!nombre || !rutValido(rut)) return { ok: false, error: "Escribe el nombre y el RUT del dueño del certificado." };
  if (formData.get("autorizo") !== "on") return { ok: false, error: "Falta la autorización." };

  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: "Elige el archivo del certificado." };
  if (archivo.size > MAXIMO_ARCHIVO) return { ok: false, error: "Ese archivo es demasiado grande para ser un certificado." };
  const claveCertificado = String(formData.get("clave") ?? "");
  if (!claveCertificado) return { ok: false, error: "Escribe la clave del certificado." };

  const bytes = Buffer.from(await archivo.arrayBuffer());
  const revision = revisarCertificado(bytes, claveCertificado);
  if (!revision.ok) return revision;

  await guardarConfig(c.apr.id, {
    certificado: cifrarSii(bytes.toString("base64")),
    certificadoClave: cifrarSii(claveCertificado),
    certificadoNombre: archivo.name.slice(-120),
    representanteNombre: nombre,
    representanteRut: rut,
    autorizadoAt: new Date(),
    autorizadoPorId: c.user.id,
  });
  return { ok: true };
}

export async function quitarCertificado(): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;
  await guardarConfig(c.apr.id, {
    certificado: null,
    certificadoClave: null,
    certificadoNombre: null,
    representanteNombre: null,
    representanteRut: null,
    autorizadoAt: null,
    autorizadoPorId: null,
  });
  return { ok: true };
}

/** Pide un token al SII, en el ambiente del comité, con su certificado. No envía documentos ni guarda el token. */
export async function probarConexionSii(): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;
  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, c.apr.id), columns: { certificado: true, certificadoClave: true, ambiente: true } });
  if (!config?.certificado || !config.certificadoClave) return { ok: false, error: "Falta el certificado digital." };
  const abierto = abrirCertificado(Buffer.from(descifrarSii(config.certificado), "base64"), descifrarSii(config.certificadoClave));
  if (!abierto.ok) return abierto;
  if (!abierto.vigente) return { ok: false, error: "El certificado digital no está vigente." };
  const respuesta = await pedirToken(ambienteDe(config.ambiente), abierto.firmante);
  return respuesta.ok ? { ok: true } : respuesta;
}

/** Numera, firma y guarda las boletas de un mes que aún no tienen documento. No las envía. */
export async function emitirBoletas(periodo: string): Promise<ResultadoEmision> {
  const c = await comite();
  if (!c.ok) return c;
  if (!/^\d{4}-\d{2}$/.test(periodo)) return { ok: false, error: "El mes no es válido." };
  const resultado = await emitir(c.apr.id, periodo);
  revalidatePath("/panel/sii");
  return resultado;
}

/** Numera, firma y guarda las facturas de los socios que piden factura, de un mes. No las envía. */
export async function emitirFacturasSii(periodo: string): Promise<ResultadoFacturas> {
  const c = await comite();
  if (!c.ok) return c;
  if (!/^\d{4}-\d{2}$/.test(periodo)) return { ok: false, error: "El mes no es válido." };
  const resultado = await emitirFacturas(c.apr.id, periodo);
  revalidatePath("/panel/sii");
  return resultado;
}

/** Manda al SII las facturas y notas sin enviar. */
export async function enviarFacturasSii(): Promise<ResultadoEnvioDte> {
  const c = await comite();
  if (!c.ok) return c;
  const resultado = await enviarFacturasPendientes(c.apr.id);
  revalidatePath("/panel/sii");
  return resultado;
}

/** Pregunta al SII qué pasó con las facturas y notas enviadas. */
export async function consultarFacturasSii(): Promise<ResultadoConsultaDte> {
  const c = await comite();
  if (!c.ok) return c;
  const resultado = await consultarFacturas(c.apr.id);
  revalidatePath("/panel/sii");
  return resultado;
}

/** Emite los casos del set de pruebas de factura y los manda juntos, en un solo envío, al SII de pruebas. */
export async function enviarSetFacturaSii(set: string): Promise<{ ok: true; documentos: number } | { ok: false; error: string }> {
  const c = await comite();
  if (!c.ok) return c;
  // Antes de gastar folios: sin la fecha de resolución no se podría enviar.
  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, c.apr.id), columns: { resolucionFecha: true } });
  if (!config?.resolucionFecha) return { ok: false, error: "Falta la fecha de resolución (en Datos del emisor)." };
  const emitido = await emitirSetFactura(c.apr.id, String(set).slice(0, 30_000));
  if (!emitido.ok) return emitido;
  const enviado = await enviarFacturasPendientes(c.apr.id, { solo: emitido.ids, juntas: true });
  revalidatePath("/panel/sii");
  return enviado.ok
    ? { ok: true, documentos: enviado.enviadas }
    : { ok: false, error: `Se emitieron ${emitido.casos}, pero no salieron: ${enviado.error} Usa «Enviar» en Facturas.` };
}

/** Emite la nota de crédito que anula una factura o boleta aceptada. Queda lista para enviar. */
export async function emitirNotaCreditoSii(documentoId: string): Promise<ResultadoNota> {
  const c = await comite();
  if (!c.ok) return c;
  const resultado = await emitirNotaCredito(c.apr.id, String(documentoId));
  revalidatePath("/panel/sii");
  return resultado;
}

/** Manda al SII hasta una tanda de las boletas sin enviar. */
export async function enviarBoletasSii(): Promise<ResultadoEnvio> {
  const c = await comite();
  if (!c.ok) return c;
  const resultado = await enviarPendientes(c.apr.id);
  revalidatePath("/panel/sii");
  return resultado;
}

/** Emite las boletas del set de pruebas del SII y las manda juntas, en un envío aparte. */
export async function enviarSetSii(set: string): Promise<{ ok: true; boletas: number } | { ok: false; error: string }> {
  const c = await comite();
  if (!c.ok) return c;
  // Antes de gastar folios: sin la fecha de resolución no se podría enviar.
  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, c.apr.id), columns: { resolucionFecha: true } });
  if (!config?.resolucionFecha) return { ok: false, error: "Falta la fecha de resolución (en Datos del emisor)." };
  const emitido = await emitirSet(c.apr.id, String(set).slice(0, 20_000));
  if (!emitido.ok) return emitido;
  const enviado = await enviarPendientes(c.apr.id, { solo: emitido.ids });
  revalidatePath("/panel/sii");
  return enviado.ok
    ? { ok: true, boletas: enviado.enviadas }
    : { ok: false, error: `Se emitieron ${emitido.ids.length}, pero no salieron: ${enviado.error} Usa «Enviar» más arriba.` };
}

/** Pregunta al SII qué pasó con lo enviado y actualiza cada boleta. */
export async function consultarSii(): Promise<ResultadoConsulta> {
  const c = await comite();
  if (!c.ok) return c;
  const resultado = await consultarEnvios(c.apr.id);
  revalidatePath("/panel/sii");
  return resultado;
}

/**
 * Deja un documento fuera de uso para poder corregir la boleta y emitirla de nuevo. Uno aceptado se anula antes en
 * sii.cl con una nota de crédito, y aquí se anota su número. Uno sin enviar o rechazado solo se descarta.
 */
export async function anularDocumentoSii(id: string, notaCredito: number | null): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;
  const suyo = and(eq(siiDocumentos.id, id), eq(siiDocumentos.aprId, c.apr.id));
  const documento = await db.query.siiDocumentos.findFirst({ where: suyo, columns: { estado: true, ambiente: true } });
  if (!documento || documento.estado === "ANULADA") return { ok: false, error: "No encontramos esa boleta." };
  if (documento.estado === "ENVIADA" || documento.estado === "ENVIANDO") return { ok: false, error: "Primero consulta la respuesta del SII." };
  // En pruebas no hay nada que anular en sii.cl: solo se descarta.
  const aceptada = documento.estado === "ACEPTADA" && documento.ambiente === "produccion";
  if (aceptada && !(Number.isInteger(notaCredito) && notaCredito! > 0 && notaCredito! < 2_000_000_000))
    return { ok: false, error: "Escribe el número de la nota de crédito que hiciste en sii.cl." };

  const cambiadas = await db
    .update(siiDocumentos)
    .set({ estado: "ANULADA", notaCredito: aceptada ? notaCredito : null, updatedAt: new Date() })
    // Si entre medio cambió de estado, no se toca.
    .where(and(suyo, eq(siiDocumentos.estado, documento.estado)))
    .returning({ id: siiDocumentos.id });
  revalidatePath("/panel/sii");
  return cambiadas.length ? { ok: true } : { ok: false, error: "Esa boleta cambió mientras tanto. Revísala." };
}

/**
 * Descarta de una vez las boletas que nunca se mandaron al SII, para corregirlas y emitirlas de nuevo sin nota de
 * crédito. Las que ya se intentó enviar no entran: podrían haber llegado y se revisan una por una.
 *
 * Los folios vuelven a quedar libres cuando son los últimos entregados de su tramo (el caso de una tanda emitida por
 * error). Los que quedan en medio no se pueden devolver y esas boletas pasan a «Anulada».
 */
export async function descartarSinEnviarSii(): Promise<{ ok: true; descartadas: number } | { ok: false; error: string }> {
  const c = await comite();
  if (!c.ok) return c;
  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, c.apr.id), columns: { ambiente: true } });
  const ambiente = ambienteDe(config?.ambiente);
  const descartadas = await db.transaction(async (tx) => {
    // Los tramos se bloquean primero, igual que al emitir: nadie toma un folio mientras se devuelven.
    const tramos = await tx
      .select({ id: siiFolios.id, tipo: siiFolios.tipo, desde: siiFolios.desde, siguiente: siiFolios.siguiente })
      .from(siiFolios)
      .where(and(eq(siiFolios.aprId, c.apr.id), eq(siiFolios.ambiente, ambiente)))
      .for("update");
    const docs = await tx
      .select({ id: siiDocumentos.id, tipo: siiDocumentos.tipo, folio: siiDocumentos.folio })
      .from(siiDocumentos)
      .where(and(eq(siiDocumentos.aprId, c.apr.id), eq(siiDocumentos.ambiente, ambiente), eq(siiDocumentos.estado, "FIRMADA"), eq(siiDocumentos.intentos, 0)))
      .for("update");
    if (docs.length === 0) return 0;

    const porFolio = new Map(docs.map((d) => [`${d.tipo}-${d.folio}`, d.id]));
    const liberadas: string[] = [];
    for (const t of tramos) {
      let siguiente = t.siguiente;
      while (siguiente > t.desde && porFolio.has(`${t.tipo}-${siguiente - 1}`)) {
        siguiente--;
        liberadas.push(porFolio.get(`${t.tipo}-${siguiente}`)!);
      }
      if (siguiente !== t.siguiente) await tx.update(siiFolios).set({ siguiente }).where(eq(siiFolios.id, t.id));
    }
    if (liberadas.length) await tx.delete(siiDocumentos).where(inArray(siiDocumentos.id, liberadas));
    const resto = docs.filter((d) => !liberadas.includes(d.id)).map((d) => d.id);
    if (resto.length) await tx.update(siiDocumentos).set({ estado: "ANULADA", updatedAt: new Date() }).where(inArray(siiDocumentos.id, resto));
    return docs.length;
  });
  revalidatePath("/panel/sii");
  return descartadas ? { ok: true, descartadas } : { ok: false, error: "No hay boletas sin enviar que descartar." };
}

/** Borra todas las boletas del ambiente de pruebas. Lo emitido de verdad no se toca y los folios usados no vuelven. */
export async function borrarPruebasSii(): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;
  await db.delete(siiDocumentos).where(and(eq(siiDocumentos.aprId, c.apr.id), eq(siiDocumentos.ambiente, "certificacion")));
  revalidatePath("/panel/sii");
  return { ok: true };
}

/** Vuelve a emitir una rechazada con el mismo folio. No la envía. */
export async function reemitirDocumentoSii(id: string): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;
  const resultado = await reemitir(c.apr.id, id);
  revalidatePath("/panel/sii");
  return resultado;
}

/** Si las boletas electrónicas salen solas al aprobar las lecturas. */
export async function guardarEmitirAlAprobar(activo: boolean): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;
  await guardarConfig(c.apr.id, { emitirAlAprobar: activo === true });
  return { ok: true };
}

/**
 * Pasa el comité de pruebas a producción, con la resolución que el SII le dio para emitir de verdad, o lo devuelve a
 * pruebas mientras no haya emitido nada real. Lo de un ambiente no se mezcla con lo del otro.
 */
export async function cambiarAmbienteSii(destino: Ambiente, resolucion?: { numero: string; fecha: string }): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;
  const config = await db.query.siiConfigs.findFirst({
    where: eq(siiConfigs.aprId, c.apr.id),
    columns: { ambiente: true, rutEmisor: true, certificadoNombre: true },
  });
  if (!config?.rutEmisor || !config.certificadoNombre) return { ok: false, error: "Completa antes los datos del emisor y el certificado." };
  if (destino === ambienteDe(config.ambiente)) return { ok: true };

  if (destino === "produccion") {
    const numero = String(resolucion?.numero ?? "").trim();
    const fecha = String(resolucion?.fecha ?? "");
    if (!/^\d{1,9}$/.test(numero) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { ok: false, error: "Escribe el número y la fecha de la resolución." };
    // «Emitir al aprobar» se apaga: las primeras boletas reales las decide el comité.
    await guardarConfig(c.apr.id, { ambiente: "produccion", resolucionNumero: Number(numero), resolucionFecha: fecha, emitirAlAprobar: false });
    return { ok: true };
  }
  if (destino !== "certificacion") return { ok: false, error: "Ese ambiente no existe." };
  const real = await db.query.siiDocumentos.findFirst({
    where: and(eq(siiDocumentos.aprId, c.apr.id), eq(siiDocumentos.ambiente, "produccion")),
    columns: { id: true },
  });
  if (real) return { ok: false, error: "Ya hay boletas reales: no se puede volver a pruebas." };
  await guardarConfig(c.apr.id, { ambiente: "certificacion", resolucionNumero: null, resolucionFecha: null, emitirAlAprobar: false });
  return { ok: true };
}

/** Valida un archivo de folios y lo guarda cifrado como un tramo nuevo del comité. */
async function guardarCaf(aprId: string, rutEmisor: string, ambiente: Ambiente, bytes: Buffer, nombre: string): Promise<ResultadoSii> {
  const caf = leerCaf(bytes.toString("latin1"));
  if (!caf) return { ok: false, error: "Ese archivo no es un archivo de folios (CAF) del SII." };
  if (!TIPOS_DTE.some((t) => t.tipo === caf.tipo)) return { ok: false, error: "Esos folios no son de un documento que Facilapr emita (39, 41, 33, 34, 56 o 61)." };
  if (normalizarRut(caf.rut) !== rutEmisor) return { ok: false, error: `Esos folios son de otro RUT (${caf.rut}).` };
  if (caf.ambiente && caf.ambiente !== ambiente)
    return { ok: false, error: caf.ambiente === "produccion" ? "Esos folios son reales y el comité está en pruebas." : "Esos folios son de pruebas y el comité está en producción." };

  // Un folio no puede estar en dos tramos: se emitiría dos veces.
  const cruzado = await db.query.siiFolios.findFirst({
    where: and(
      eq(siiFolios.aprId, aprId),
      eq(siiFolios.ambiente, ambiente),
      eq(siiFolios.tipo, caf.tipo),
      lte(siiFolios.desde, caf.hasta),
      gte(siiFolios.hasta, caf.desde)
    ),
    columns: { desde: true, hasta: true },
  });
  if (cruzado) return { ok: false, error: `Ya cargaste folios que se cruzan con esos (${nombreTipoBoleta(caf.tipo)} ${cruzado.desde} a ${cruzado.hasta}).` };

  await db.insert(siiFolios).values({
    aprId,
    ambiente,
    tipo: caf.tipo,
    desde: caf.desde,
    hasta: caf.hasta,
    siguiente: caf.desde,
    fechaAutorizacion: caf.fecha,
    caf: cifrarSii(bytes.toString("base64")),
    archivoNombre: nombre.slice(-120),
  });
  revalidatePath("/panel/sii");
  return { ok: true };
}

/** Carga un tramo de folios (CAF) del comité. */
export async function subirFolios(_prev: ResultadoSii | null, formData: FormData): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;

  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, c.apr.id), columns: { rutEmisor: true, ambiente: true } });
  if (!config?.rutEmisor) return { ok: false, error: "Guarda primero los datos del emisor." };

  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: "Elige el archivo de folios." };
  if (archivo.size > MAXIMO_ARCHIVO) return { ok: false, error: "Ese archivo es demasiado grande para ser de folios." };
  // El SII entrega estos archivos en ISO-8859-1: se guardan sus bytes tal cual.
  return guardarCaf(c.apr.id, config.rutEmisor, ambienteDe(config.ambiente), Buffer.from(await archivo.arrayBuffer()), archivo.name);
}

/**
 * Pide folios al SII con el certificado del comité y los carga. Un solo intento por pedido: si algo falla después de que
 * el SII los otorgó, se avisa para bajarlos a mano y no se vuelve a pedir.
 */
export async function pedirFoliosAutomatico(tipo: number, cantidad: number, autorizo: boolean): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;
  if (autorizo !== true) return { ok: false, error: "Falta la autorización." };
  if (!TIPOS_DTE.some((t) => t.tipo === tipo)) return { ok: false, error: "Elige el tipo de documento." };
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAXIMO_POR_PEDIDO) return { ok: false, error: `Pide entre 1 y ${MAXIMO_POR_PEDIDO} folios.` };

  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, c.apr.id), columns: { rutEmisor: true, certificado: true, certificadoClave: true, ambiente: true } });
  if (!config?.rutEmisor) return { ok: false, error: "Guarda primero los datos del emisor." };
  if (!config.certificado || !config.certificadoClave) return { ok: false, error: "Falta el certificado digital." };
  const abierto = abrirCertificado(Buffer.from(descifrarSii(config.certificado), "base64"), descifrarSii(config.certificadoClave));
  if (!abierto.ok) return abierto;
  if (!abierto.vigente) return { ok: false, error: "El certificado digital no está vigente." };

  const [rut, dv] = config.rutEmisor.split("-");
  if (!rut || !dv) return { ok: false, error: "El RUT del emisor no es válido." };
  const ambiente = ambienteDe(config.ambiente);

  const respuesta = await pedirFoliosSii({
    ambiente,
    rut,
    dv: dv.toUpperCase(),
    tipo,
    cantidad,
    llave: abierto.firmante.llave,
    certificado: abierto.firmante.certificado,
    cadena: abierto.cadena,
  });
  if (!respuesta.ok) return respuesta;

  const guardado = await guardarCaf(c.apr.id, config.rutEmisor, ambiente, Buffer.from(respuesta.xml, "latin1"), `folios-${respuesta.caf.tipo}-${respuesta.caf.desde}-${respuesta.caf.hasta}.xml`);
  return guardado.ok
    ? guardado
    : { ok: false, error: `El SII entregó los folios ${respuesta.caf.desde} a ${respuesta.caf.hasta}, pero no se pudieron guardar: ${guardado.error} Descárgalos en sii.cl y cárgalos con el archivo.` };
}

/** Quita un tramo. En producción uno usado se conserva: sus folios ya están en documentos reales. En pruebas se puede quitar siempre. */
export async function quitarFolios(id: string): Promise<ResultadoSii> {
  const c = await comite();
  if (!c.ok) return c;
  const fila = await db.query.siiFolios.findFirst({ where: and(eq(siiFolios.id, id), eq(siiFolios.aprId, c.apr.id)), columns: { desde: true, siguiente: true, ambiente: true } });
  if (!fila) return { ok: false, error: "No encontramos esos folios." };
  if (fila.siguiente !== fila.desde && fila.ambiente !== "certificacion") return { ok: false, error: "Ya se usaron folios de ese archivo: no se puede quitar." };
  await db.delete(siiFolios).where(eq(siiFolios.id, id));
  revalidatePath("/panel/sii");
  return { ok: true };
}
