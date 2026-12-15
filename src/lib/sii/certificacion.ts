import { and, asc, desc, eq, inArray, lte, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { siiDocumentos, siiFolios } from "@/lib/db/schema";
import { generarBoleta, totales, type DatosBoleta } from "@/lib/sii/dte/boleta";
import { armarConsumo } from "@/lib/sii/dte/consumo";
import { abrirFolios, motivoDelFallo, prepararFirma, type FotoDocumento } from "@/lib/sii/emision";
import { leerSet } from "@/lib/sii/set";

/**
 * Las pruebas con que un comité se certifica: emitir las boletas del set que le entrega el SII y armar el reporte de
 * consumo de folios de esas boletas. Todo en el ambiente de pruebas; ninguna corresponde a un socio.
 */

/** Quien figura comprando en las boletas del set: el RUT genérico de consumidor final. */
const CONSUMIDOR = { rut: "66666666-6", nombre: "Consumidor Final", direccion: "Sin direccion" };

/** Los documentos del set llevan la referencia a su caso. */
export const esDelSet = sql`${siiDocumentos.datos}->'boleta'->>'referencia' is not null`;

/** Emite una boleta por caso, todas o ninguna. */
export async function emitirSet(aprId: string, texto: string): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  const { casos, errores } = leerSet(texto);
  if (errores.length > 0) return { ok: false, error: errores[0] };
  if (casos.length === 0) return { ok: false, error: "No encontré ningún caso. Cada uno empieza con «CASO-1»." };

  const f = await prepararFirma(aprId);
  if (!f.ok) return f;
  const { tipo, ambiente, emisor, fecha, resolucion, firmante } = f;
  if (ambiente !== "certificacion") return { ok: false, error: "Las pruebas se hacen en el ambiente de pruebas." };

  try {
    const ids = await db.transaction(async (tx) => {
      const tramos = await tx
        .select()
        .from(siiFolios)
        .where(and(eq(siiFolios.aprId, aprId), eq(siiFolios.ambiente, ambiente), eq(siiFolios.tipo, tipo), lte(siiFolios.siguiente, siiFolios.hasta)))
        .orderBy(asc(siiFolios.desde))
        .for("update");
      const libres = tramos.reduce((s, t) => s + t.hasta - t.siguiente + 1, 0);
      if (libres < casos.length) throw new Error(`Faltan folios: se necesitan ${casos.length} y quedan ${libres}.`);

      const creados: string[] = [];
      for (const caso of casos) {
        const tramo = tramos.find((t) => t.siguiente <= t.hasta)!;
        const datos: DatosBoleta = {
          tipo,
          folio: tramo.siguiente,
          fecha,
          vencimiento: fecha,
          servicio: 3,
          referencia: `CASO-${caso.numero}`,
          receptor: { ...CONSUMIDOR, comuna: emisor.comuna },
          items: caso.items,
        };
        const firmada = generarBoleta(datos, { emisor, caf: abrirFolios(tramo.caf), firmante });
        const [fila] = await tx
          .insert(siiDocumentos)
          .values({
            aprId,
            ambiente,
            tipo,
            folio: datos.folio,
            monto: firmada.total,
            datos: { boleta: datos, emisor, resolucion } satisfies FotoDocumento,
            xml: firmada.xml,
          })
          .returning({ id: siiDocumentos.id });
        creados.push(fila.id);
        tramo.siguiente++;
        await tx.update(siiFolios).set({ siguiente: tramo.siguiente }).where(eq(siiFolios.id, tramo.id));
      }
      return creados;
    });
    return { ok: true, ids };
  } catch (e) {
    return { ok: false, ...motivoDelFallo(e) };
  }
}

/** Las boletas del último set emitido (se emiten juntas, así que comparten la hora); vacío si no hay. */
export async function ultimoSet(aprId: string) {
  const filas = await db
    .select({ tipo: siiDocumentos.tipo, folio: siiDocumentos.folio, trackId: siiDocumentos.trackId, datos: siiDocumentos.datos, creado: siiDocumentos.createdAt })
    .from(siiDocumentos)
    .where(and(eq(siiDocumentos.aprId, aprId), eq(siiDocumentos.ambiente, "certificacion"), ne(siiDocumentos.estado, "ANULADA"), esDelSet))
    .orderBy(desc(siiDocumentos.createdAt), asc(siiDocumentos.folio));
  return filas.filter((f) => f.creado.getTime() === filas[0].creado.getTime());
}

/** Lo emitido en pruebas en los mismos días que el set: el reporte es diario e informa todos los folios usados. */
async function emitidasEsosDias(aprId: string, fechas: Set<string>) {
  const filas = await db
    .select({ tipo: siiDocumentos.tipo, folio: siiDocumentos.folio, datos: siiDocumentos.datos })
    .from(siiDocumentos)
    .where(and(eq(siiDocumentos.aprId, aprId), eq(siiDocumentos.ambiente, "certificacion"), inArray(siiDocumentos.tipo, [39, 41]), inArray(siiDocumentos.estado, ["ENVIADA", "ACEPTADA"])));
  return filas.filter((f) => fechas.has((f.datos as FotoDocumento).boleta.fecha));
}

/** El XML del consumo de folios de los días del último set. */
export async function consumoDelSet(aprId: string, secuencia: number) {
  const f = await prepararFirma(aprId);
  if (!f.ok) return f;
  const set = await ultimoSet(aprId);
  if (set.length === 0) return { ok: false as const, error: "Primero emite el set de pruebas." };
  if (!f.resolucionPuesta) return { ok: false as const, error: "Falta la fecha de resolución (en Datos del emisor)." };
  if (!f.rutEnvia) return { ok: false as const, error: "Falta el RUT del dueño del certificado." };

  const informadas = await emitidasEsosDias(aprId, new Set(set.map((d) => (d.datos as FotoDocumento).boleta.fecha)));
  const { bytes } = armarConsumo(
    informadas.map((d) => {
      const boleta = (d.datos as FotoDocumento).boleta;
      const { neto, iva, exento, total } = totales(boleta);
      return { tipo: d.tipo as 39 | 41, folio: d.folio, fecha: boleta.fecha, neto, iva, exento, total };
    }),
    { rutEmisor: f.emisor.rut, rutEnvia: f.rutEnvia, resolucion: f.resolucion, secuencia, firmante: f.firmante }
  );
  return { ok: true as const, bytes };
}
