import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiDocumentos, siiFolios } from "@/lib/db/schema";
import { generarFactura, type DatosFactura, type EmisorFactura, type LineaFactura } from "@/lib/sii/dte/factura";
import type { Firmante } from "@/lib/sii/dte/firma";
import type { CafCompleto } from "@/lib/sii/dte/timbre";
import { abrirFolios, motivoDelFallo } from "@/lib/sii/emision";
import { prepararFirmaFactura, type FotoFactura } from "@/lib/sii/factura-emision";
import { leerSetFactura, type CasoFactura } from "@/lib/sii/set-factura";

/**
 * El set de pruebas de factura de la certificación: cada caso del set se emite como documento, con una primera
 * referencia «SET» que le dice al SII a qué caso responde, y las notas, además, con otra al documento que corrigen. Solo
 * en el ambiente de pruebas. Todo se emite junto, o nada.
 */

/** Receptores de pruebas: el SII pide RUT distintos para las distintas facturas. */
const RECEPTORES = [
  { rut: "66666666-6", razonSocial: "COMERCIAL LOS ANDES LIMITADA", giro: "Venta al por mayor de abarrotes", direccion: "Av. Libertador 1234", comuna: "Providencia" },
  { rut: "77777777-7", razonSocial: "DISTRIBUIDORA DEL SUR SPA", giro: "Distribucion de mercaderias", direccion: "Camino Real 567", comuna: "Temuco" },
  { rut: "88888888-8", razonSocial: "SERVICIOS AGRICOLAS EL ROBLE EIRL", giro: "Servicios agricolas y forestales", direccion: "Parcela 12 Los Maitenes", comuna: "Rancagua" },
  { rut: "99999999-9", razonSocial: "TRANSPORTES CORDILLERA LIMITADA", giro: "Transporte de carga", direccion: "Ruta 5 Sur 120", comuna: "Osorno" },
] as const;

export type ResultadoSetFactura = { ok: true; ids: string[]; casos: number } | { ok: false; error: string };

type Emitido = { datos: DatosFactura; total: number };

/** Las líneas de un caso: las suyas (con el precio y descuento del documento que corrigen, si no los traen) o las que corresponden a la nota. */
function lineasDe(caso: CasoFactura, anterior: Emitido | undefined): { items: LineaFactura[]; descuentoGlobalPct?: number } | string {
  const propias = caso.items.map((i): LineaFactura | string => {
    if (i.precio !== undefined) return { nombre: i.nombre, cantidad: i.cantidad, precio: i.precio, ...(i.descuentoPct ? { descuentoPct: i.descuentoPct } : {}), ...(i.exento ? { exento: true } : {}) };
    // Una nota que devuelve parte de lo vendido usa el precio y el descuento de la línea original.
    const original = anterior?.datos.items.find((x) => x.nombre === i.nombre);
    if (!original) return `CASO ${caso.id}: no encuentro «${i.nombre}» en el documento que corrige.`;
    return { nombre: i.nombre, cantidad: i.cantidad, precio: original.precio, ...(original.descuentoPct ? { descuentoPct: original.descuentoPct } : {}), ...(original.exento ? { exento: true } : {}) };
  });
  const error = propias.find((l): l is string => typeof l === "string");
  if (error) return error;
  if (propias.length > 0) return { items: propias as LineaFactura[], descuentoGlobalPct: caso.descuentoGlobalPct };

  if (!caso.ref) return `CASO ${caso.id}: sin líneas ni documento que corregir.`;
  // Una nota que anula copia el documento entero; la que corrige un texto, o anula otra nota en cero, va en cero.
  if (caso.ref.codRef === 1 && anterior && anterior.total > 0) return { items: anterior.datos.items, descuentoGlobalPct: anterior.datos.descuentoGlobalPct };
  return { items: [{ nombre: caso.ref.razon, cantidad: 1, precio: 0 }] };
}

/** Un documento del set ya firmado, con su caso. */
export type DocumentoDeSet = { caso: CasoFactura; datos: DatosFactura; total: number; xml: string };

/**
 * Arma y firma todos los documentos del set, en el orden de los casos. Pura: los folios y los archivos de folios los pone
 * quien llama (`folioDe` devuelve el siguiente folio libre de un tipo, o null si no quedan).
 */
export function construirSet(
  casos: CasoFactura[],
  { emisor, fecha, firmante, folioDe }: { emisor: EmisorFactura; fecha: string; firmante: Firmante; folioDe: (tipo: number) => { folio: number; caf: CafCompleto } | null }
): DocumentoDeSet[] {
  const emitidos = new Map<string, Emitido>();
  const salida: DocumentoDeSet[] = [];
  let receptorN = 0;
  for (const caso of casos) {
    const anterior = caso.ref ? emitidos.get(caso.ref.caso) : undefined;
    if (caso.ref && !anterior) throw new Error(`CASO ${caso.id}: corrige el caso ${caso.ref.caso}, que viene después en el set.`);
    const lineas = lineasDe(caso, anterior);
    if (typeof lineas === "string") throw new Error(lineas);

    const asignado = folioDe(caso.tipo);
    if (!asignado) throw new Error(`Faltan folios de ${caso.tipo === 33 ? "factura afecta (33)" : caso.tipo === 34 ? "factura exenta (34)" : caso.tipo === 61 ? "nota de crédito (61)" : "nota de débito (56)"}. Pide más y vuelve a intentar.`);

    const receptor = anterior ? anterior.datos.receptor : RECEPTORES[receptorN++ % RECEPTORES.length];
    const datos: DatosFactura = {
      tipo: caso.tipo,
      folio: asignado.folio,
      fecha,
      receptor,
      items: lineas.items,
      descuentoGlobalPct: lineas.descuentoGlobalPct,
      referencias: [
        { tipo: "SET", folio: caso.nroCaso, fecha, razon: `CASO ${caso.id}` },
        ...(caso.ref && anterior ? [{ tipo: String(anterior.datos.tipo), folio: anterior.datos.folio, fecha, codigo: caso.ref.codRef, razon: caso.ref.razon }] : []),
      ],
    };
    const firmada = generarFactura(datos, { emisor, caf: asignado.caf, firmante });
    emitidos.set(caso.id, { datos, total: firmada.total });
    salida.push({ caso, datos, total: firmada.total, xml: firmada.xml });
  }
  return salida;
}

export async function emitirSetFactura(aprId: string, texto: string): Promise<ResultadoSetFactura> {
  const f = await prepararFirmaFactura(aprId);
  if (!f.ok) return f;
  if (f.ambiente !== "certificacion") return { ok: false, error: "El set de pruebas solo se emite en el ambiente de pruebas." };
  const { emisor, fecha, resolucion, firmante } = f;

  const { casos, errores } = leerSetFactura(texto);
  if (errores.length > 0) return { ok: false, error: errores.slice(0, 3).join(" ") };
  if (casos.length === 0) return { ok: false, error: "No encontré casos de factura en ese texto." };
  // El caso 1 de un set ya emitido no se vuelve a gastar en folios.
  const razones = casos.map((c) => `CASO ${c.id}`);
  const [ya] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(siiDocumentos)
    .where(
      and(
        eq(siiDocumentos.aprId, aprId),
        eq(siiDocumentos.ambiente, "certificacion"),
        sql`${siiDocumentos.datos}->'factura'->'referencias'->0->>'razon' in (${sql.join(razones.map((r) => sql`${r}`), sql`, `)})`,
        sql`${siiDocumentos.estado} <> 'ANULADA'`
      )
    );
  if (ya.n > 0) return { ok: false, error: "Ese set ya está emitido. Si quieres rehacerlo, descarta antes esos documentos." };

  try {
    return await db.transaction(async (tx) => {
      // Los tramos de cada tipo se bloquean antes de repartir folios.
      const tipos = [...new Set(casos.map((c) => c.tipo))];
      const tramos = await tx
        .select()
        .from(siiFolios)
        .where(and(eq(siiFolios.aprId, aprId), eq(siiFolios.ambiente, "certificacion"), inArray(siiFolios.tipo, tipos)))
        .orderBy(asc(siiFolios.tipo), asc(siiFolios.desde))
        .for("update");
      const siguiente = new Map(tramos.map((t) => [t.id, t.siguiente]));
      const folioDe = (tipo: number) => {
        const t = tramos.find((x) => x.tipo === tipo && siguiente.get(x.id)! <= x.hasta);
        if (!t) return null;
        const folio = siguiente.get(t.id)!;
        siguiente.set(t.id, folio + 1);
        return { folio, tramo: t };
      };

      const documentos = construirSet(casos, {
        emisor,
        fecha,
        firmante,
        folioDe: (tipo) => {
          const asignado = folioDe(tipo);
          return asignado ? { folio: asignado.folio, caf: abrirFolios(asignado.tramo.caf) } : null;
        },
      });
      const filas: (typeof siiDocumentos.$inferInsert)[] = documentos.map((d) => ({
        aprId,
        ambiente: "certificacion",
        tipo: d.datos.tipo,
        folio: d.datos.folio,
        monto: d.total,
        datos: { factura: d.datos, emisor, resolucion } satisfies FotoFactura,
        xml: d.xml,
      }));

      const insertadas = await tx.insert(siiDocumentos).values(filas).returning({ id: siiDocumentos.id, folio: siiDocumentos.folio, tipo: siiDocumentos.tipo });
      for (const t of tramos) if (siguiente.get(t.id) !== t.siguiente) await tx.update(siiFolios).set({ siguiente: siguiente.get(t.id)! }).where(eq(siiFolios.id, t.id));
      // En el orden de los casos: así van en el sobre.
      const porClave = new Map(insertadas.map((i) => [`${i.tipo}-${i.folio}`, i.id]));
      return { ok: true as const, ids: filas.map((x) => porClave.get(`${x.tipo}-${x.folio}`)!), casos: filas.length };
    });
  } catch (e) {
    // Los mensajes que escribimos aquí empiezan por «CASO» o «Faltan»; los de la base no se muestran.
    if (e instanceof Error && !("query" in e) && !("code" in e)) return { ok: false, error: e.message };
    return { ok: false, ...motivoDelFallo(e) };
  }
}
