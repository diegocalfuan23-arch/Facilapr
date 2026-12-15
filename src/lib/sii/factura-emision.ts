import { and, asc, eq, inArray, lte, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, siiConfigs, siiDocumentos, siiFolios, socioFacturas } from "@/lib/db/schema";
import { descifrarSii } from "@/lib/sii/seguridad";
import { abrirCertificado } from "@/lib/sii/dte/certificado";
import { rebajas } from "@/lib/sii/dte/boleta";
import { generarFactura, type DatosFactura, type EmisorFactura, type LineaFactura } from "@/lib/sii/dte/factura";
import { rutSii, texto } from "@/lib/sii/dte/xml";
import { ambienteDe, type Ambiente } from "@/lib/sii/conexion";
import { abrirFolios, boletasSinEmitir, motivoDelFallo, type FotoDocumento } from "@/lib/sii/emision";
import { lineasDeBoleta } from "@/lib/sii/lineas";
import { partirCargos } from "@/lib/cargos-boleta";
import { OBSERVACION_CORTADO } from "@/lib/boletas";
import { hoyEnChile } from "@/lib/finanzas-comun";

/**
 * Emitir facturas (33 afecta, 34 exenta) a los socios que piden factura, y notas de crédito (61) que anulan un documento.
 * Cada documento gasta un folio dentro de una transacción, igual que las boletas. Los envía envio-dte.ts, que usa otro
 * canal del SII. Los documentos se guardan en la misma tabla; su `datos` es un FotoFactura, no un FotoDocumento.
 */

const IVA = 1.19;
const POR_TANDA = 100;

/** Lo que se guarda junto a una factura o nota para volver a imprimirla igual. */
export type FotoFactura = {
  factura: DatosFactura;
  emisor: EmisorFactura;
  resolucion: { fecha: string; numero: number };
  /** En una nota de crédito: el documento que anula. */
  anulaId?: string;
};

export const esFotoFactura = (datos: unknown): datos is FotoFactura => typeof datos === "object" && datos !== null && "factura" in datos;

/**
 * Las líneas de una boleta (con IVA incluido) como líneas de factura (sin IVA). El subsidio y los descuentos se rebajan
 * por línea, igual que en la boleta, y el neto total sale del total con IVA para que cuadre al peso.
 */
export function itemsNeto(items: { nombre: string; monto: number; exento?: boolean }[], rebajaTotal: number, afecta: boolean): LineaFactura[] {
  const rebaja = rebajas(items, rebajaTotal);
  const finales = items.map((i, n) => i.monto - rebaja[n]);
  const esAfecto = (n: number) => afecta && !items[n].exento;
  const netos = finales.map((m, n) => (esAfecto(n) ? Math.round(m / IVA) : m));

  const afectos = finales.map((_, n) => n).filter(esAfecto);
  const diferencia = Math.round(afectos.reduce((s, n) => s + finales[n], 0) / IVA) - afectos.reduce((s, n) => s + netos[n], 0);
  if (diferencia && afectos.length) {
    // El peso que sobra o falta por el redondeo va a la línea más grande.
    const mayor = afectos.reduce((a, b) => (netos[b] > netos[a] ? b : a));
    netos[mayor] += diferencia;
  }
  return items.flatMap((i, n) => (netos[n] > 0 ? [{ nombre: i.nombre, cantidad: 1, precio: netos[n], ...(esAfecto(n) ? {} : { exento: true }) }] : []));
}

/** Los datos del emisor y el certificado abierto para firmar facturas, o por qué no se puede. */
export async function prepararFirmaFactura(aprId: string) {
  const config = await db.query.siiConfigs.findFirst({ where: eq(siiConfigs.aprId, aprId) });
  if (!config?.rutEmisor || !config.razonSocial || !config.giro || !config.direccion || !config.comuna || (config.tipoBoleta !== 39 && config.tipoBoleta !== 41))
    return { ok: false as const, error: "Completa los datos del emisor." };
  if (!config.acteco) return { ok: false as const, error: "Falta el código de actividad económica del emisor (en Datos del emisor)." };
  if (!config.certificado || !config.certificadoClave) return { ok: false as const, error: "Falta el certificado digital." };
  const certificado = abrirCertificado(Buffer.from(descifrarSii(config.certificado), "base64"), descifrarSii(config.certificadoClave));
  if (!certificado.ok) return { ok: false as const, error: certificado.error };
  if (!certificado.vigente) return { ok: false as const, error: "El certificado digital no está vigente." };

  const fecha = hoyEnChile();
  const emisor: EmisorFactura = {
    rut: config.rutEmisor,
    razonSocial: config.razonSocial,
    giro: config.giro,
    acteco: config.acteco,
    direccion: config.direccion,
    comuna: config.comuna,
  };
  return {
    ok: true as const,
    // Si el comité da boletas afectas, sus facturas también lo son.
    tipo: (config.tipoBoleta === 39 ? 33 : 34) as 33 | 34,
    ambiente: ambienteDe(config.ambiente),
    emisor,
    fecha,
    resolucion: { fecha: config.resolucionFecha ?? fecha, numero: config.resolucionNumero ?? 0 },
    firmante: certificado.firmante,
  };
}

type PorEmitir = Awaited<ReturnType<typeof boletasSinEmitir>>[number];
type DatosEmpresa = { razonSocial: string; rut: string; giro: string | null; correo: string | null };

/** Por qué esta boleta no se puede facturar; null si se puede. Se revisa antes de gastar un folio. */
export function motivoParaNoFacturar(b: PorEmitir, empresa: DatosEmpresa | undefined): string | null {
  if (b.observacion === "Deuda anterior") return "Es una deuda anterior";
  if (b.observacion === OBSERVACION_CORTADO) return "Servicio cortado";
  if (b.montoTotal <= 0) return b.montoSubsidio > 0 ? "El subsidio cubre todo" : "Monto en cero";
  if (!empresa) return "Faltan los datos de factura del socio";
  if (!rutSii(empresa.rut)) return "El RUT de la empresa no es válido";
  if (!texto(empresa.razonSocial, 100)) return "Falta la razón social";
  if (!texto(empresa.giro ?? "", 40)) return "Falta el giro";
  if (!texto(b.socio.direccion ?? "", 70)) return "Falta la dirección";
  return null;
}

/** Las boletas del mes (o las indicadas) de socios que piden factura y aún no tienen documento, con sus datos de empresa. */
export async function facturasPorEmitir(aprId: string, cuales: string | string[], ambiente: Ambiente) {
  const pendientes = (await boletasSinEmitir(aprId, cuales, ambiente)).filter((b) => b.socio.pideFactura);
  if (pendientes.length === 0) return [];
  const duenos = await db.select({ id: boletas.id, socioId: boletas.socioId }).from(boletas).where(inArray(boletas.id, pendientes.map((b) => b.id)));
  const socioDe = new Map(duenos.map((d) => [d.id, d.socioId]));
  const ids = [...new Set(duenos.map((d) => d.socioId))];
  const empresas = await db
    .select({ socioId: socioFacturas.socioId, razonSocial: socioFacturas.razonSocial, rut: socioFacturas.rut, giro: socioFacturas.giro, correo: socioFacturas.correo })
    .from(socioFacturas)
    .where(inArray(socioFacturas.socioId, ids))
    // Por si la tabla guarda más de una fila por socio en el futuro: la más reciente manda.
    .orderBy(asc(socioFacturas.updatedAt));
  return pendientes.map((b) => {
    const e = empresas.find((x) => x.socioId === socioDe.get(b.id));
    return { boleta: b, empresa: e ? { razonSocial: e.razonSocial, rut: e.rut, giro: e.giro, correo: e.correo } : undefined };
  });
}

function datosDeFactura(b: PorEmitir, empresa: DatosEmpresa, { tipo, folio, fecha, comuna }: { tipo: 33 | 34; folio: number; fecha: string; comuna: string }): DatosFactura {
  const rebaja = b.montoSubsidio + partirCargos(b.cargos).descuentosTotal;
  return {
    tipo,
    folio,
    fecha,
    vencimiento: b.fechaVencimiento.toISOString().slice(0, 10),
    formaPago: 2,
    receptor: { rut: empresa.rut, razonSocial: empresa.razonSocial, giro: empresa.giro!, direccion: b.socio.direccion!, comuna, correo: empresa.correo ?? undefined },
    items: itemsNeto(lineasDeBoleta(b), rebaja, tipo === 33),
  };
}

export type ResultadoFacturas =
  | { ok: true; emitidas: number; quedan: number; omitidas: { socio: string; motivo: string }[] }
  | { ok: false; error: string };

/** Numera, firma y guarda las facturas de los socios que las piden. No las envía. */
export async function emitirFacturas(aprId: string, cuales: string | string[]): Promise<ResultadoFacturas> {
  const f = await prepararFirmaFactura(aprId);
  if (!f.ok) return f;
  const { tipo, ambiente, emisor, fecha, resolucion, firmante } = f;

  const omitidas: { socio: string; motivo: string }[] = [];
  const listas = (await facturasPorEmitir(aprId, cuales, ambiente)).flatMap(({ boleta, empresa }) => {
    const motivo = motivoParaNoFacturar(boleta, empresa);
    if (motivo) omitidas.push({ socio: boleta.socio.nombre, motivo });
    return motivo ? [] : [{ boleta, empresa: empresa! }];
  });
  if (listas.length === 0) return { ok: true, emitidas: 0, quedan: 0, omitidas };

  let emitidas = 0;
  for (const { boleta: b, empresa } of listas.slice(0, POR_TANDA)) {
    const resultado = await db
      .transaction(async (tx) => {
        const [tramo] = await tx
          .select()
          .from(siiFolios)
          .where(and(eq(siiFolios.aprId, aprId), eq(siiFolios.ambiente, ambiente), eq(siiFolios.tipo, tipo), lte(siiFolios.siguiente, siiFolios.hasta)))
          .orderBy(asc(siiFolios.desde))
          .limit(1)
          .for("update");
        if (!tramo) return "SIN_FOLIOS" as const;

        const ya = await tx
          .select({ id: siiDocumentos.id })
          .from(siiDocumentos)
          .where(and(eq(siiDocumentos.boletaId, b.id), eq(siiDocumentos.ambiente, ambiente), ne(siiDocumentos.estado, "ANULADA")))
          .limit(1);
        if (ya.length > 0) return "YA_EMITIDA" as const;

        const datos = datosDeFactura(b, empresa, { tipo, folio: tramo.siguiente, fecha, comuna: emisor.comuna });
        const firmada = generarFactura(datos, { emisor, caf: abrirFolios(tramo.caf), firmante });
        await tx.insert(siiDocumentos).values({
          aprId,
          boletaId: b.id,
          ambiente,
          tipo,
          folio: datos.folio,
          monto: firmada.total,
          datos: { factura: datos, emisor, resolucion } satisfies FotoFactura,
          xml: firmada.xml,
        });
        await tx.update(siiFolios).set({ siguiente: tramo.siguiente + 1 }).where(eq(siiFolios.id, tramo.id));
        return "EMITIDA" as const;
      })
      .catch(motivoDelFallo);

    if (resultado === "SIN_FOLIOS") {
      if (emitidas === 0) return { ok: false, error: `No quedan folios de ${tipo === 33 ? "factura afecta" : "factura exenta"}.` };
      break;
    }
    if (typeof resultado === "object") return { ok: false, error: `${b.socio.nombre}: ${resultado.error}${emitidas ? ` Se alcanzaron a emitir ${emitidas}.` : ""}` };
    if (resultado === "EMITIDA") emitidas++;
  }
  return { ok: true, emitidas, quedan: listas.length - emitidas, omitidas };
}

export type ResultadoNota = { ok: true; folio: number } | { ok: false; error: string };

/**
 * Emite una nota de crédito que anula un documento aceptado (factura o boleta). La nota se envía como cualquier factura;
 * el documento original queda «anulado» solo cuando el SII acepta la nota (ver envio-dte.ts).
 */
export async function emitirNotaCredito(aprId: string, documentoId: string): Promise<ResultadoNota> {
  const f = await prepararFirmaFactura(aprId);
  if (!f.ok) return f;
  const { ambiente, emisor, fecha, resolucion, firmante } = f;

  const original = await db.query.siiDocumentos.findFirst({ where: and(eq(siiDocumentos.id, documentoId), eq(siiDocumentos.aprId, aprId)) });
  if (!original || original.ambiente !== ambiente) return { ok: false, error: "No encontramos ese documento." };
  if (![33, 34, 39, 41].includes(original.tipo)) return { ok: false, error: "Solo se anulan facturas y boletas." };
  if (original.estado !== "ACEPTADA") return { ok: false, error: "El SII todavía no acepta ese documento: si no se envió, se descarta sin nota." };

  // Una anulación en camino no se repite.
  const [pendiente] = await db
    .select({ id: siiDocumentos.id })
    .from(siiDocumentos)
    .where(
      and(
        eq(siiDocumentos.aprId, aprId),
        eq(siiDocumentos.ambiente, ambiente),
        eq(siiDocumentos.tipo, 61),
        sql`${siiDocumentos.datos}->>'anulaId' = ${original.id}`,
        inArray(siiDocumentos.estado, ["FIRMADA", "ENVIANDO", "ENVIADA", "ACEPTADA"])
      )
    )
    .limit(1);
  if (pendiente) return { ok: false, error: "Ya hay una nota de crédito para ese documento." };

  const foto: unknown = original.datos;
  let receptor: DatosFactura["receptor"];
  let items: LineaFactura[];
  let fechaOriginal: string;
  let descuentoGlobalPct: number | undefined;
  if (esFotoFactura(foto)) {
    ({ receptor, items, descuentoGlobalPct } = foto.factura);
    fechaOriginal = foto.factura.fecha;
  } else if ((foto as Partial<FotoDocumento>).boleta) {
    const b = (foto as FotoDocumento).boleta;
    receptor = { rut: b.receptor.rut, razonSocial: b.receptor.nombre, giro: "Particular", direccion: b.receptor.direccion, comuna: b.receptor.comuna ?? emisor.comuna };
    items = itemsNeto(b.items, (b.subsidio ?? 0) + (b.descuento ?? 0), b.tipo === 39);
    fechaOriginal = b.fecha;
  } else {
    return { ok: false, error: "No se puede leer ese documento." };
  }

  try {
    return await db.transaction(async (tx) => {
      const [tramo] = await tx
        .select()
        .from(siiFolios)
        .where(and(eq(siiFolios.aprId, aprId), eq(siiFolios.ambiente, ambiente), eq(siiFolios.tipo, 61), lte(siiFolios.siguiente, siiFolios.hasta)))
        .orderBy(asc(siiFolios.desde))
        .limit(1)
        .for("update");
      if (!tramo) return { ok: false as const, error: "No quedan folios de nota de crédito." };

      const datos: DatosFactura = {
        tipo: 61,
        folio: tramo.siguiente,
        fecha,
        receptor,
        items,
        descuentoGlobalPct,
        referencias: [{ tipo: String(original.tipo), folio: original.folio, fecha: fechaOriginal, codigo: 1, razon: "Anula documento" }],
      };
      const firmada = generarFactura(datos, { emisor, caf: abrirFolios(tramo.caf), firmante });
      await tx.insert(siiDocumentos).values({
        aprId,
        ambiente,
        tipo: 61,
        folio: datos.folio,
        monto: firmada.total,
        datos: { factura: datos, emisor, resolucion, anulaId: original.id } satisfies FotoFactura,
        xml: firmada.xml,
      });
      await tx.update(siiFolios).set({ siguiente: tramo.siguiente + 1 }).where(eq(siiFolios.id, tramo.id));
      return { ok: true as const, folio: datos.folio };
    });
  } catch (e) {
    return { ok: false, ...motivoDelFallo(e) };
  }
}
