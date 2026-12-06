import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletaCargos, boletas, siiConfigs, siiDocumentos, siiFolios, socios } from "@/lib/db/schema";
import { descifrarSii } from "@/lib/sii/seguridad";
import { generarBoleta, type DatosBoleta, type Emisor } from "@/lib/sii/dte/boleta";
import { abrirCertificado } from "@/lib/sii/dte/certificado";
import { abrirCaf } from "@/lib/sii/dte/timbre";
import { ambienteDe, type Ambiente } from "@/lib/sii/conexion";
import { lineasDeBoleta, motivoParaNoEmitir } from "@/lib/sii/lineas";
import { partirCargos } from "@/lib/cargos-boleta";
import { hoyEnChile } from "@/lib/finanzas-comun";

/**
 * Emitir: a cada boleta del comité se le asigna el folio siguiente, se firma y se guarda. Todo ocurre en una sola
 * transacción por boleta: o quedan el folio gastado y el documento guardado, o no pasa nada. Todavía no se envía al SII.
 */

/** Cuántas boletas se emiten de una vez, para no pasar el tiempo que dura una petición. */
const POR_TANDA = 200;

/** Lo que se guarda junto al documento para volver a imprimirlo igual. */
export type FotoDocumento = { boleta: DatosBoleta; emisor: Emisor; resolucion: { fecha: string; numero: number } };

/** Un documento anulado ya no ocupa su boleta: se puede emitir otro. */
const vigente = ne(siiDocumentos.estado, "ANULADA");

/** Las boletas sin documento en ese ambiente: las de un mes («AAAA-MM») o las que se indiquen. */
export async function boletasSinEmitir(aprId: string, cuales: string | string[], ambiente: Ambiente) {
  const filas = await db
    .select({
      id: boletas.id,
      periodo: boletas.periodo,
      montoTotal: boletas.montoTotal,
      montoSubsidio: boletas.montoSubsidio,
      montoCargos: boletas.montoCargos,
      cargoFijo: boletas.cargoFijo,
      valorM3: boletas.valorM3,
      consumoM3: boletas.consumoM3,
      observacion: boletas.observacion,
      fechaVencimiento: boletas.fechaVencimiento,
      nombre: sql<string>`coalesce(${boletas.titularNombre}, ${socios.nombre})`,
      rut: sql<string | null>`coalesce(${boletas.titularRut}, ${socios.rut})`,
      direccion: socios.direccion,
      numeroCliente: socios.numeroCliente,
      pideFactura: socios.pideFactura,
    })
    .from(boletas)
    .innerJoin(socios, eq(boletas.socioId, socios.id))
    .leftJoin(siiDocumentos, and(eq(siiDocumentos.boletaId, boletas.id), eq(siiDocumentos.ambiente, ambiente), vigente))
    .where(
      and(
        eq(socios.aprId, aprId),
        typeof cuales === "string" ? eq(boletas.periodo, cuales) : inArray(boletas.id, cuales),
        ne(boletas.estado, "ANULADA"),
        isNull(siiDocumentos.id)
      )
    )
    .orderBy(asc(socios.nombre), asc(boletas.id));

  // Los cargos y descuentos que el comité agregó a cada boleta (multas, cuota de incorporación…).
  const conCargos = filas.filter((f) => f.montoCargos !== 0).map((f) => f.id);
  const cargos = conCargos.length
    ? await db
        .select({ boletaId: boletaCargos.boletaId, concepto: boletaCargos.concepto, monto: boletaCargos.monto })
        .from(boletaCargos)
        .where(inArray(boletaCargos.boletaId, conCargos))
        .orderBy(asc(boletaCargos.createdAt), asc(boletaCargos.id))
    : [];

  return filas.map(({ nombre, rut, direccion, numeroCliente, pideFactura, ...b }) => ({
    ...b,
    cargos: cargos.filter((c) => c.boletaId === b.id).map(({ concepto, monto }) => ({ concepto, monto })),
    socio: { nombre, rut, direccion, numeroCliente, pideFactura },
  }));
}

/** Los meses que tienen boletas, del más nuevo al más antiguo. */
export async function periodosConBoletas(aprId: string) {
  const filas = await db
    .selectDistinct({ periodo: boletas.periodo })
    .from(boletas)
    .innerJoin(socios, eq(boletas.socioId, socios.id))
    .where(and(eq(socios.aprId, aprId), ne(boletas.estado, "ANULADA")))
    .orderBy(desc(boletas.periodo))
    .limit(24);
  return filas.map((f) => f.periodo);
}

export type ResultadoEmision =
  | { ok: true; emitidas: number; quedan: number; omitidas: { socio: string; motivo: string }[] }
  | { ok: false; error: string };

/** Lo que hace falta para firmar: los datos del emisor y el certificado abierto, o por qué no se puede. */
export async function prepararFirma(aprId: string) {
  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, aprId) });
  if (!config?.rutEmisor || !config.razonSocial || !config.giro || !config.direccion || !config.comuna || (config.tipoBoleta !== 39 && config.tipoBoleta !== 41))
    return { ok: false as const, error: "Completa los datos del emisor." };
  if (!config.certificado || !config.certificadoClave) return { ok: false as const, error: "Falta el certificado digital." };
  const certificado = abrirCertificado(Buffer.from(descifrarSii(config.certificado), "base64"), descifrarSii(config.certificadoClave));
  if (!certificado.ok) return { ok: false as const, error: certificado.error };
  if (!certificado.vigente) return { ok: false as const, error: "El certificado digital no está vigente." };

  const tipo: 39 | 41 = config.tipoBoleta;
  const ambiente = ambienteDe(config.ambiente);
  const rut = config.rutEmisor;
  const emisor: Emisor = { rut, razonSocial: config.razonSocial, giro: config.giro, direccion: config.direccion, comuna: config.comuna };
  const fecha = hoyEnChile();
  const resolucion = { fecha: config.resolucionFecha ?? fecha, numero: config.resolucionNumero ?? 0 };
  return {
    ok: true as const,
    tipo,
    ambiente,
    emisor,
    fecha,
    resolucion,
    resolucionPuesta: Boolean(config.resolucionFecha),
    rutEnvia: certificado.rut ?? config.representanteRut,
    firmante: certificado.firmante,
  };
}

type PorEmitir = Awaited<ReturnType<typeof boletasSinEmitir>>[number];

/** La boleta del comité convertida en lo que se firma. */
function datosDe(b: PorEmitir, { tipo, folio, fecha, comuna }: { tipo: 39 | 41; folio: number; fecha: string; comuna: string }): DatosBoleta {
  return {
    tipo,
    folio,
    fecha,
    // El mismo día que muestra el recibo del comité.
    vencimiento: b.fechaVencimiento.toISOString().slice(0, 10),
    receptor: {
      rut: b.socio.rut!,
      nombre: b.socio.nombre,
      direccion: b.socio.direccion!,
      comuna,
      numeroCliente: b.socio.numeroCliente ?? undefined,
    },
    items: lineasDeBoleta(b),
    subsidio: b.montoSubsidio || undefined,
    descuento: partirCargos(b.cargos).descuentosTotal || undefined,
  };
}

export function abrirFolios(guardado: string) {
  const caf = abrirCaf(Buffer.from(descifrarSii(guardado), "base64").toString("latin1"));
  if (!caf) throw new Error("El archivo de folios no se puede abrir. Vuelve a cargarlo.");
  return caf;
}

/** Los mensajes del motor son para la directiva. Los de la base traen la consulta con sus datos: no se muestran ni se registran. */
export function motivoDelFallo(e: unknown) {
  const deLaBase = !(e instanceof Error) || "query" in e || "code" in e;
  if (deLaBase) console.error("SII: no se pudo guardar una boleta", (e as { cause?: { code?: string } }).cause?.code);
  return { error: deLaBase ? "No se pudo guardar la boleta." : e.message };
}

export async function emitir(aprId: string, cuales: string | string[]): Promise<ResultadoEmision> {
  const f = await prepararFirma(aprId);
  if (!f.ok) return f;
  const { tipo, ambiente, emisor, fecha, resolucion, firmante } = f;

  const pendientes = await boletasSinEmitir(aprId, cuales, ambiente);
  const omitidas: { socio: string; motivo: string }[] = [];
  const listas = pendientes.filter((b) => {
    const motivo = motivoParaNoEmitir(b);
    if (motivo) omitidas.push({ socio: b.socio.nombre, motivo });
    return !motivo;
  });
  if (listas.length === 0) return { ok: true, emitidas: 0, quedan: 0, omitidas };

  let emitidas = 0;
  for (const b of listas.slice(0, POR_TANDA)) {
    const resultado = await db
      .transaction(async (tx) => {
        // El tramo se bloquea hasta terminar: dos personas emitiendo a la vez no reciben el mismo folio.
        const [tramo] = await tx
          .select()
          .from(siiFolios)
          .where(and(eq(siiFolios.aprId, aprId), eq(siiFolios.ambiente, ambiente), eq(siiFolios.tipo, tipo), lte(siiFolios.siguiente, siiFolios.hasta)))
          .orderBy(asc(siiFolios.desde))
          .limit(1)
          .for("update");
        if (!tramo) return "SIN_FOLIOS" as const;

        // Ya con el tramo tomado: puede que otra tanda la haya emitido recién.
        const ya = await tx
          .select({ id: siiDocumentos.id })
          .from(siiDocumentos)
          .where(and(eq(siiDocumentos.boletaId, b.id), eq(siiDocumentos.ambiente, ambiente), vigente))
          .limit(1);
        if (ya.length > 0) return "YA_EMITIDA" as const;

        const datos = datosDe(b, { tipo, folio: tramo.siguiente, fecha, comuna: emisor.comuna });
        const firmada = generarBoleta(datos, { emisor, caf: abrirFolios(tramo.caf), firmante });

        await tx.insert(siiDocumentos).values({
          aprId,
          boletaId: b.id,
          ambiente,
          tipo,
          folio: datos.folio,
          monto: firmada.total,
          datos: { boleta: datos, emisor, resolucion } satisfies FotoDocumento,
          xml: firmada.xml,
        });
        await tx.update(siiFolios).set({ siguiente: tramo.siguiente + 1 }).where(eq(siiFolios.id, tramo.id));
        return "EMITIDA" as const;
      })
      .catch(motivoDelFallo);

    if (resultado === "SIN_FOLIOS") {
      if (emitidas === 0) return { ok: false, error: "No quedan folios para este tipo de boleta." };
      break;
    }
    if (typeof resultado === "object") {
      // Un fallo así se repetiría en las demás: se corta aquí, con lo ya emitido guardado.
      return { ok: false, error: `${b.socio.nombre}: ${resultado.error}${emitidas ? ` Se alcanzaron a emitir ${emitidas}.` : ""}` };
    }
    if (resultado === "EMITIDA") emitidas++;
  }

  return { ok: true, emitidas, quedan: listas.length - emitidas, omitidas };
}

/**
 * Vuelve a firmar una boleta que el SII rechazó, con el mismo folio y los datos de hoy: lo rechazado nunca se
 * recibió, así que el folio sigue libre. Queda lista para enviar.
 */
export async function reemitir(aprId: string, documentoId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const f = await prepararFirma(aprId);
  if (!f.ok) return f;
  const { tipo, ambiente, emisor, fecha, resolucion, firmante } = f;

  const suyo = and(eq(siiDocumentos.id, documentoId), eq(siiDocumentos.aprId, aprId), eq(siiDocumentos.ambiente, ambiente));
  const rechazada = and(suyo, eq(siiDocumentos.estado, "RECHAZADA"));
  const [documento] = await db.select({ boletaId: siiDocumentos.boletaId, folio: siiDocumentos.folio, tipo: siiDocumentos.tipo }).from(siiDocumentos).where(rechazada);
  if (!documento) return { ok: false, error: "Esa boleta no está rechazada." };
  if (documento.tipo !== tipo) return { ok: false, error: "Cambiaste el tipo de boleta: descártala y emítela de nuevo." };

  const [boleta] = documento.boletaId
    ? await db
        .select({
          id: boletas.id,
          periodo: boletas.periodo,
          montoTotal: boletas.montoTotal,
          montoSubsidio: boletas.montoSubsidio,
          montoCargos: boletas.montoCargos,
          cargoFijo: boletas.cargoFijo,
          valorM3: boletas.valorM3,
          consumoM3: boletas.consumoM3,
          observacion: boletas.observacion,
          fechaVencimiento: boletas.fechaVencimiento,
          nombre: sql<string>`coalesce(${boletas.titularNombre}, ${socios.nombre})`,
          rut: sql<string | null>`coalesce(${boletas.titularRut}, ${socios.rut})`,
          direccion: socios.direccion,
          numeroCliente: socios.numeroCliente,
          pideFactura: socios.pideFactura,
        })
        .from(boletas)
        .innerJoin(socios, eq(boletas.socioId, socios.id))
        .where(and(eq(boletas.id, documento.boletaId), eq(socios.aprId, aprId), ne(boletas.estado, "ANULADA")))
    : [];
  if (!boleta) return { ok: false, error: "Su boleta ya no existe: descártala." };
  const { nombre, rut, direccion, numeroCliente, pideFactura, ...resto } = boleta;
  const cargos = await db
    .select({ concepto: boletaCargos.concepto, monto: boletaCargos.monto })
    .from(boletaCargos)
    .where(eq(boletaCargos.boletaId, boleta.id))
    .orderBy(asc(boletaCargos.createdAt), asc(boletaCargos.id));
  const b: PorEmitir = { ...resto, cargos, socio: { nombre, rut, direccion, numeroCliente, pideFactura } };
  const motivo = motivoParaNoEmitir(b);
  if (motivo) return { ok: false, error: `No se puede emitir: ${motivo.toLowerCase()}.` };

  const tramo = await db.query.siiFolios.findFirst({
    where: and(
      eq(siiFolios.aprId, aprId),
      eq(siiFolios.ambiente, ambiente),
      eq(siiFolios.tipo, tipo),
      lte(siiFolios.desde, documento.folio),
      gte(siiFolios.hasta, documento.folio)
    ),
    columns: { caf: true },
  });
  if (!tramo) return { ok: false, error: `Falta el archivo de folios del N° ${documento.folio}.` };

  try {
    const datos = datosDe(b, { tipo, folio: documento.folio, fecha, comuna: emisor.comuna });
    const firmada = generarBoleta(datos, { emisor, caf: abrirFolios(tramo.caf), firmante });
    const cambiadas = await db
      .update(siiDocumentos)
      .set({
        estado: "FIRMADA",
        monto: firmada.total,
        datos: { boleta: datos, emisor, resolucion } satisfies FotoDocumento,
        xml: firmada.xml,
        trackId: null,
        error: null,
        intentos: 0,
        updatedAt: new Date(),
      })
      // Solo si sigue rechazada.
      .where(rechazada)
      .returning({ id: siiDocumentos.id });
    return cambiadas.length ? { ok: true } : { ok: false, error: "Esa boleta cambió mientras tanto. Revísala." };
  } catch (e) {
    return { ok: false, ...motivoDelFallo(e) };
  }
}
