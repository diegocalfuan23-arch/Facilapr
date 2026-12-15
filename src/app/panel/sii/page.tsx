import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { and, asc, count, desc, eq, inArray, notInArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, siiConfigs, siiDocumentos, siiFolios, socios } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { cifradoListo, siiHabilitado } from "@/lib/sii/seguridad";
import { boletasSinEmitir, periodosConBoletas, type FotoDocumento } from "@/lib/sii/emision";
import { motivoParaNoEmitir } from "@/lib/sii/lineas";
import { esFotoFactura, facturasPorEmitir, motivoParaNoFacturar } from "@/lib/sii/factura-emision";
import { esFactura, nombreTipoBoleta } from "@/lib/sii/folios";
import { ambienteDe } from "@/lib/sii/conexion";
import { ultimoSet } from "@/lib/sii/certificacion";
import { SiiCertificacion } from "@/components/panel/sii-certificacion";
import { SiiCertificacionFactura } from "@/components/panel/sii-certificacion-factura";
import { reintentarEnvios } from "@/lib/sii/automatico";
import { revisionPorEnviar } from "@/lib/sii/revision";
import { SiiVista } from "@/components/panel/sii-vista";
import { SiiBoletas } from "@/components/panel/sii-boletas";

export const metadata: Metadata = {
  title: "Boletas SII",
};

/** Cuántos documentos se listan. */
const ULTIMOS = 50;

export default async function SiiPage({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { apr } = await requireAdmin();
  // Solo los comités activados la ven: no se muestra ni por la dirección directa.
  if (!siiHabilitado(apr.slug, apr.plan)) redirect("/panel");
  // Lo que quedó sin salir se vuelve a intentar, sin hacer esperar a la pantalla.
  after(() => reintentarEnvios(apr));

  // Nunca se traen el certificado, su clave ni el contenido de los folios: la pantalla no los necesita.
  const config = await db.query.siiConfigs.findFirst({
    where: eq(siiConfigs.aprId, apr.id),
    columns: { certificado: false, certificadoClave: false },
  });
  // Cada ambiente muestra solo lo suyo.
  const ambiente = ambienteDe(config?.ambiente);
  const delAmbiente = and(eq(siiDocumentos.aprId, apr.id), eq(siiDocumentos.ambiente, ambiente));
  const folios = await db.query.siiFolios.findMany({
    where: and(eq(siiFolios.aprId, apr.id), eq(siiFolios.ambiente, ambiente)),
    columns: { id: true, tipo: true, desde: true, hasta: true, siguiente: true, fechaAutorizacion: true },
    orderBy: [asc(siiFolios.tipo), asc(siiFolios.desde)],
  });

  const periodos = await periodosConBoletas(apr.id);
  const { mes } = await searchParams;
  const periodo = mes && periodos.includes(mes) ? mes : (periodos[0] ?? null);
  const [sinEmitir, porFacturar, documentos, porEstado, porEstadoFacturas] = await Promise.all([
    periodo ? boletasSinEmitir(apr.id, periodo, ambiente) : [],
    periodo ? facturasPorEmitir(apr.id, periodo, ambiente) : [],
    db
      .select({
        id: siiDocumentos.id,
        tipo: siiDocumentos.tipo,
        folio: siiDocumentos.folio,
        monto: siiDocumentos.monto,
        estado: siiDocumentos.estado,
        error: siiDocumentos.error,
        notaCredito: siiDocumentos.notaCredito,
        datos: siiDocumentos.datos,
        montoBoleta: boletas.montoTotal,
        estadoBoleta: boletas.estado,
        socio: socios.nombre,
      })
      .from(siiDocumentos)
      .leftJoin(boletas, eq(boletas.id, siiDocumentos.boletaId))
      .leftJoin(socios, eq(socios.id, boletas.socioId))
      .where(delAmbiente)
      .orderBy(desc(siiDocumentos.createdAt), desc(siiDocumentos.folio))
      .limit(ULTIMOS),
    db.select({ estado: siiDocumentos.estado, n: count() }).from(siiDocumentos).where(and(delAmbiente, notInArray(siiDocumentos.tipo, [33, 34, 56, 61]))).groupBy(siiDocumentos.estado),
    db.select({ estado: siiDocumentos.estado, n: count() }).from(siiDocumentos).where(and(delAmbiente, inArray(siiDocumentos.tipo, [33, 34, 56, 61]))).groupBy(siiDocumentos.estado),
  ]);
  const revision = await revisionPorEnviar(apr.id, ambiente);
  const set = ambiente === "certificacion" ? await ultimoSet(apr.id) : [];
  const cuantas = (estado: string) => porEstado.find((e) => e.estado === estado)?.n ?? 0;
  const cuantasFacturas = (estado: string) => porEstadoFacturas.find((e) => e.estado === estado)?.n ?? 0;
  const omitidas = sinEmitir.flatMap((b) => {
    const motivo = motivoParaNoEmitir(b);
    // A quien pide factura le toca factura: aparece en el bloque de facturas, no aquí.
    return motivo && motivo !== "Pide factura" ? [{ socio: b.socio.nombre, motivo }] : [];
  });
  const omitidasFactura = porFacturar.flatMap(({ boleta, empresa }) => {
    const motivo = motivoParaNoFacturar(boleta, empresa);
    return motivo ? [{ socio: boleta.socio.nombre, motivo }] : [];
  });
  const sinEmitirBoletas = sinEmitir.filter((b) => !b.socio.pideFactura);

  return (
    <div className="flex max-w-[720px] flex-col gap-4">
      <SiiVista
        comite={{ nombre: apr.nombre, razonSocial: apr.razonSocial, rut: apr.rut, direccion: apr.direccion, comuna: apr.comuna, incluyeIva: apr.incluyeIva }}
        listo={cifradoListo()}
        emisor={config ?? null}
        folios={folios}
        ambiente={ambiente}
        // Con una sola boleta real ya no hay vuelta a pruebas.
        puedeVolver={ambiente === "produccion" && porEstado.length === 0 && porEstadoFacturas.length === 0}
      />
      <SiiBoletas
        ambiente={ambiente}
        total={[...porEstado, ...porEstadoFacturas].reduce((s, e) => s + e.n, 0)}
        periodos={periodos}
        periodo={periodo}
        porEmitir={sinEmitirBoletas.length - omitidas.length}
        omitidas={omitidas}
        emitirAlAprobar={config?.emitirAlAprobar ?? false}
        // Sin la fecha de resolución no se puede enviar: el botón ni aparece. Las que quedaron «enviando» por una
        // petición cortada se pueden reintentar.
        porEnviar={config?.resolucionFecha ? cuantas("FIRMADA") + cuantas("ENVIANDO") : 0}
        enviadas={cuantas("ENVIADA")}
        revision={revision}
        facturas={{
          porEmitir: porFacturar.length - omitidasFactura.length,
          omitidas: omitidasFactura,
          // Sin la fecha de resolución no se puede enviar.
          porEnviar: config?.resolucionFecha ? cuantasFacturas("FIRMADA") + cuantasFacturas("ENVIANDO") : 0,
          enviadas: cuantasFacturas("ENVIADA"),
        }}
        documentos={documentos.map((d) => {
          const deFactura = esFotoFactura(d.datos);
          // Las del set de certificación no son de ningún socio ni de una boleta del comité.
          const caso = esFotoFactura(d.datos) ? d.datos.factura.referencias?.find((r) => r.tipo === "SET")?.razon : (d.datos as FotoDocumento).boleta.referencia;
          return {
            id: d.id,
            tipoNombre: esFactura(d.tipo) ? nombreTipoBoleta(d.tipo) : null,
            delSet: Boolean(caso),
            folio: d.folio,
            monto: d.monto,
            estado: d.estado,
            error: d.estado === "ANULADA" ? null : d.error,
            notaCredito: d.notaCredito,
            socio: caso ?? d.socio ?? (esFotoFactura(d.datos) ? d.datos.factura.receptor.razonSocial : (d.datos as FotoDocumento).boleta.receptor.nombre),
            // La boleta del comité se borró, se anuló o cambió de monto después de firmar el documento.
            revisar: !caso && !(deFactura && d.tipo === 61) && d.estado !== "ANULADA" && (d.estadoBoleta === null || d.estadoBoleta === "ANULADA" || d.montoBoleta !== d.monto),
          };
        })}
      />
      {ambiente === "certificacion" && <SiiCertificacion set={set.length ? { boletas: set.length, trackId: set[0].trackId } : null} />}
      {ambiente === "certificacion" && <SiiCertificacionFactura />}
    </div>
  );
}
