import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from "pdf-lib";
import { formatearRut } from "@/lib/formato";
import { dibujarLogo, seguro } from "@/lib/recibo-pdf";
import type { ComiteFicha } from "@/lib/activo-pdf";
import { formatearPeriodo } from "@/lib/boletas";
import { textoSecciones, type DatosInforme } from "@/lib/rendicion-informe";
import { mesCortoDe, metros, noFacturada, porcentaje, promedio, totalesDeAgua } from "@/lib/tarifa-comun";
import { presionCumple, resumenInterrupciones, resumenReclamos } from "@/lib/informe-comun";

/**
 * La rendición del período en PDF (A4), según el documento «Informe Regulatorio»: doce secciones numeradas. Cada una lleva
 * solo lo que el comité tiene registrado; lo que no, dice «Sin registro». Se dibuja a mano con pdf-lib.
 */

type Tarifa = { cargoFijo: number | null; valorM3: number | null; cargoFijoComercial: number | null; valorM3Comercial: number | null };

const color = (r: number, g: number, b: number) => rgb(r / 255, g / 255, b / 255);
const TINTA = color(22, 33, 62);
const MARINO = color(33, 56, 102);
const CLARO = color(185, 196, 218);
const GRIS = color(96, 106, 124);
const LINEA = color(224, 229, 237);
const REGLA = color(205, 212, 224);
const FONDO = color(245, 247, 250);
const VERDE = color(21, 114, 74);
const VERDE_FONDO = color(230, 244, 236);
const AMBAR = color(150, 90, 10);
const AMBAR_FONDO = color(254, 242, 222);
const BLANCO = color(255, 255, 255);

const SIN = "Sin registro";
const dinero = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(Math.round(n)).toLocaleString("es-CL")}`;
const fecha = (iso: string) => iso.split("-").reverse().join("-");

const ANCHO = 595.28;
const ALTO = 841.89;
const MARGEN = 42;
const DERECHA = ANCHO - MARGEN;
const UTIL = DERECHA - MARGEN;
/** Debajo de esto va el pie. */
const SUELO = 44;

type Columna = {
  titulo: string;
  /** Dónde empieza o, si va a la derecha, dónde termina, desde el borde izquierdo. */
  x: number;
  derecha?: boolean;
  /** Lo más que puede ocupar; sin esto, hasta la columna que sigue. */
  max?: number;
};
type Celda = string | { texto: string; color?: RGB; fondo?: RGB };

export async function generarRendicionPdf(comite: ComiteFicha & { region: string | null }, d: DatosInforme, tarifa: Tarifa, hoy: string): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const { adjetivo, periodo } = textoSecciones(d);
  const titulo = `Informe Regulatorio ${adjetivo}`;
  pdf.setTitle(`${titulo} ${d.etiqueta} - ${comite.nombre}`);
  pdf.setProducer("Facilapr");

  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRomanBold);

  let page: PDFPage = pdf.addPage([ANCHO, ALTO]);
  let y = ALTO - 40;

  type Estilo = { fuente?: PDFFont; color?: RGB; derecha?: boolean; centro?: boolean; max?: number; en?: PDFPage };
  function ajustar(t: string, tam: number, max: number, fuente: PDFFont) {
    let s = seguro(fuente, t);
    if (fuente.widthOfTextAtSize(s, tam) <= max) return s;
    while (s.length > 1 && fuente.widthOfTextAtSize(`${s}...`, tam) > max) s = s.slice(0, -1);
    return `${s.trimEnd()}...`;
  }
  function texto(t: string, x: number, yy: number, tam: number, o: Estilo = {}) {
    const fuente = o.fuente ?? normal;
    const s = o.max ? ajustar(t, tam, o.max, fuente) : seguro(fuente, t);
    const w = fuente.widthOfTextAtSize(s, tam);
    (o.en ?? page).drawText(s, { x: o.derecha ? x - w : o.centro ? x - w / 2 : x, y: yy, size: tam, font: fuente, color: o.color ?? TINTA });
    return w;
  }
  function raya(yy: number, o: { desde?: number; hasta?: number; grosor?: number; color?: RGB; trazos?: boolean } = {}) {
    page.drawLine({
      start: { x: o.desde ?? MARGEN, y: yy },
      end: { x: o.hasta ?? DERECHA, y: yy },
      thickness: o.grosor ?? 0.6,
      color: o.color ?? LINEA,
      ...(o.trazos ? { dashArray: [2, 2] } : {}),
    });
  }
  const caja = (x: number, yy: number, w: number, h: number, fondo: RGB, borde?: RGB) =>
    page.drawRectangle({ x, y: yy, width: w, height: h, color: fondo, ...(borde ? { borderColor: borde, borderWidth: 0.6 } : {}) });

  /** Hoja nueva, con su encabezado corto. */
  function hoja() {
    page = pdf.addPage([ANCHO, ALTO]);
    y = ALTO - 40;
    texto(`INFORME REGULATORIO ${adjetivo.toUpperCase()} ${d.anio}`, MARGEN, y, 7, { color: GRIS });
    texto(comite.nombre.toUpperCase(), DERECHA, y, 7, { color: GRIS, derecha: true, max: UTIL / 2 });
    y -= 10;
    raya(y, { color: REGLA, grosor: 1 });
    y -= 20;
  }
  const cabe = (alto: number) => y - alto >= SUELO;
  function asegurar(alto: number) {
    if (cabe(alto)) return false;
    hoja();
    return true;
  }

  /** El título numerado; `junto` es lo que no conviene separar de él. */
  function seccion(numero: number, nombre: string, junto: number, nota?: string) {
    asegurar(junto + 30);
    caja(MARGEN, y - 3, 11, 12, MARINO);
    texto(String(numero), MARGEN + 5.5, y, 7, { fuente: negrita, color: BLANCO, centro: true });
    texto(nombre, MARGEN + 17, y, 8.5, { fuente: negrita });
    if (nota) texto(nota, DERECHA, y, 7, { color: GRIS, derecha: true });
    y -= 9;
    raya(y, { color: REGLA, grosor: 1 });
    y -= 6;
  }

  /** Una tabla con su cabecera gris, que se repite si cambia de hoja. */
  function tabla(columnas: Columna[], filas: Celda[][], o: { total?: Celda[]; x?: number; ancho?: number; alto?: number; vacia?: string } = {}) {
    const x0 = o.x ?? MARGEN;
    const ancho = o.ancho ?? UTIL;
    const alto = o.alto ?? 15;
    const celdas = (fila: Celda[], yy: number, fuente: PDFFont) =>
      fila.forEach((celda, i) => {
        const c = columnas[i];
        const dato = typeof celda === "string" ? { texto: celda } : celda;
        const siguiente = columnas[i + 1];
        const max = c.max ?? (c.derecha ? undefined : (siguiente ? siguiente.x - (siguiente.derecha ? 60 : 0) : ancho) - c.x - 4);
        if (dato.fondo && dato.texto) {
          const w = fuente.widthOfTextAtSize(seguro(fuente, dato.texto), 7);
          caja(x0 + c.x - (c.derecha ? w : 0) - 4, yy - 3, w + 8, 11, dato.fondo);
        }
        texto(dato.texto, x0 + c.x, yy, dato.fondo ? 7 : 8, { fuente, color: dato.color, derecha: c.derecha, max });
      });
    const cabeza = () => {
      caja(x0, y - 14, ancho, 15, FONDO);
      columnas.forEach((c) => texto(c.titulo, x0 + c.x, y - 9, 6.5, { fuente: negrita, color: GRIS, derecha: c.derecha }));
      y -= 14;
      raya(y, { desde: x0, hasta: x0 + ancho, color: REGLA });
    };
    asegurar(15 + alto);
    cabeza();
    if (filas.length === 0) {
      texto(o.vacia ?? "Sin registro en el período.", x0 + 6, y - 11, 8, { color: GRIS });
      y -= alto;
      raya(y, { desde: x0, hasta: x0 + ancho });
    }
    for (const fila of filas) {
      if (asegurar(alto)) cabeza();
      celdas(fila, y - 10.5, normal);
      y -= alto;
      raya(y, { desde: x0, hasta: x0 + ancho });
    }
    if (o.total) {
      asegurar(alto);
      caja(x0, y - alto + 0.5, ancho, alto - 1, FONDO);
      celdas(o.total, y - 10.5, negrita);
      y -= alto;
    }
  }

  /** Filas «etiqueta … valor» separadas por una línea, en el tramo horizontal que se indique. */
  function pares(filas: [string, string][], x: number, ancho: number, arriba: number, o: { alto?: number; trazos?: boolean; negrita?: number } = {}) {
    const alto = o.alto ?? 18;
    filas.forEach(([etiqueta, valor], i) => {
      const yy = arriba - alto * i - alto / 2 - 3;
      const sin = valor === SIN;
      const fuente = o.negrita === i ? negrita : normal;
      texto(etiqueta, x + (o.trazos ? 0 : 6), yy, 8, { color: o.trazos ? GRIS : TINTA, fuente, max: ancho * 0.62 });
      texto(valor, x + ancho - (o.trazos ? 0 : 6), yy, 8, { fuente: sin ? normal : o.trazos ? negrita : fuente, color: sin ? GRIS : TINTA, derecha: true, max: ancho * 0.55 });
      raya(arriba - alto * (i + 1), { desde: x, hasta: x + ancho, trazos: o.trazos });
    });
    return arriba - alto * filas.length;
  }

  // ---- Encabezado de la primera hoja.
  texto("LEY N° 20.998 · DECRETO MOP N° 50/2020, ART. 65", MARGEN, y, 7, { color: GRIS });
  texto("DOCUMENTO PARA SUBDIRECCIÓN SSR Y SISS", DERECHA, y, 7, { color: GRIS, derecha: true });
  y -= 8;
  raya(y, { color: REGLA, grosor: 1 });
  y -= 10;
  const arriba = y;
  const corrido = await dibujarLogo(pdf, page, comite.logo, MARGEN, arriba, 36);
  const izq = MARGEN + corrido;
  const anchoTitulo = serif.widthOfTextAtSize(titulo, 13);
  const anchoNombre = DERECHA - anchoTitulo - 12 - izq;
  let tamNombre = 11;
  while (tamNombre > 8 && negrita.widthOfTextAtSize(seguro(negrita, comite.nombre), tamNombre) > anchoNombre) tamNombre -= 0.5;
  texto(comite.nombre, izq, arriba - 15, tamNombre, { fuente: negrita, max: anchoNombre });
  const datosComite = [comite.rut ? `RUT ${formatearRut(comite.rut)}` : null, [comite.direccion, comite.comuna].filter(Boolean).join(", "), comite.region]
    .filter(Boolean)
    .join(" · ");
  texto(datosComite, izq, arriba - 28, 7.5, { color: GRIS, max: anchoNombre });
  texto(titulo, DERECHA, arriba - 12, 13, { fuente: serif, derecha: true });
  texto(periodo, DERECHA, arriba - 25, 7.5, { color: GRIS, derecha: true });
  const emitido = `Emitido el ${fecha(hoy)}`;
  const anchoEmitido = normal.widthOfTextAtSize(emitido, 7);
  caja(DERECHA - anchoEmitido - 12, arriba - 42, anchoEmitido + 12, 13, BLANCO, REGLA);
  texto(emitido, DERECHA - 6, arriba - 38, 7, { color: GRIS, derecha: true });
  y = arriba - 50;
  raya(y, { color: TINTA, grosor: 1.5 });
  y -= 22;

  const agua = totalesDeAgua(d.meses);
  const resultado = d.totalIngresos - d.totalEgresos;
  const cuentas = d.cuentas.socios + d.cuentas.usuarios;
  const mitad = (UTIL - 20) / 2;

  const { ficha, registros, fondo } = d.informe;
  const anotado = (id: string) => ficha[id]?.trim() || SIN;
  const cortes = resumenInterrupciones(registros, d.horasDelPeriodo);
  const reclamos = resumenReclamos(registros);
  const presiones = registros.filter((r) => r.seccion === "PRESION");
  const hechos = registros.filter((r) => r.seccion === "HECHO");
  const horas = (n: number) => `${n.toLocaleString("es-CL", { maximumFractionDigits: 2 })} h`;
  const etiqueta = (t: string, bien: boolean): Celda => ({ texto: t, color: bien ? VERDE : AMBAR, fondo: bien ? VERDE_FONDO : AMBAR_FONDO });

  // ---- 1. Identificación.
  seccion(1, "IDENTIFICACIÓN DEL OPERADOR", 90);
  const columnaIzq: [string, string][] = [
    ["N° Registro de Operadores SSR", anotado("registroSsr")],
    ["Servicios prestados", ficha.servicios || "Agua potable"],
    ["Arranques activos", String(cuentas)],
    ["Población abastecida", ficha.poblacion ? `${Number(ficha.poblacion).toLocaleString("es-CL")} habitantes` : SIN],
    ["Derechos de aprovechamiento", anotado("derechos")],
  ];
  const columnaDer: [string, string][] = [
    ["Segmento", anotado("segmento")],
    ["Representante legal", anotado("representante")],
    ["Socios / no socios", `${d.cuentas.socios} / ${d.cuentas.usuarios}`],
    ["Fuente de captación", anotado("captacion")],
    ["Regulación · red", anotado("regulacion")],
  ];
  pares(columnaIzq, MARGEN, mitad, y + 3, { alto: 16, trazos: true });
  y = pares(columnaDer, MARGEN + mitad + 20, mitad, y + 3, { alto: 16, trazos: true }) - 17;

  // ---- 2. Resumen ejecutivo.
  seccion(2, "RESUMEN EJECUTIVO", 90);
  const bajo = agua.noFacturada !== null && agua.noFacturada < 20;
  const margenCaja = d.totalIngresos > 0 ? (resultado / d.totalIngresos) * 100 : null;
  const tarjetas: { nombre: string; valor: string; nota: string; fondo?: RGB; tinta?: RGB }[] = [
    {
      nombre: "AGUA PRODUCIDA",
      valor: agua.producido > 0 ? `${metros(agua.producido)} m³` : "—",
      nota: agua.producido > 0 ? `${d.meses.filter((m) => m.producido).length} de ${d.meses.length} meses` : SIN,
    },
    {
      nombre: "AGUA NO FACTURADA",
      valor: agua.noFacturada === null ? "—" : porcentaje(agua.noFacturada),
      nota: agua.noFacturada === null ? "Sin producción anotada" : bajo ? "Bajo 20 %" : "Sobre 20 %",
      ...(agua.noFacturada === null ? {} : bajo ? { fondo: VERDE_FONDO, tinta: VERDE } : { fondo: AMBAR_FONDO, tinta: AMBAR }),
    },
    { nombre: "RESULTADO OPERACIONAL", valor: dinero(resultado), nota: margenCaja === null ? "Sin ingresos" : `margen ${porcentaje(margenCaja)}` },
    cortes.continuidad === null
      ? { nombre: "CONTINUIDAD", valor: "—", nota: SIN }
      : { nombre: "CONTINUIDAD", valor: porcentaje(cortes.continuidad), nota: `${horas(cortes.horas)} sin servicio` },
  ];
  const anchoTarjeta = UTIL / tarjetas.length;
  caja(MARGEN, y - 52, UTIL, 55, BLANCO, REGLA);
  tarjetas.forEach((t, i) => {
    const x = MARGEN + anchoTarjeta * i;
    if (i > 0) page.drawLine({ start: { x, y: y - 52 }, end: { x, y: y + 3 }, thickness: 0.6, color: REGLA });
    texto(t.nombre, x + 9, y - 10, 6.5, { color: GRIS });
    texto(t.valor, x + 9, y - 28, 13, { fuente: negrita, max: anchoTarjeta - 14 });
    if (t.fondo) caja(x + 8, y - 45, normal.widthOfTextAtSize(t.nota, 6.5) + 9, 11, t.fondo);
    texto(t.nota, x + (t.fondo ? 12 : 9), y - 42, 6.5, { color: t.tinta ?? GRIS, fuente: t.fondo ? negrita : normal });
  });
  y -= 62;
  const conBoletas = d.meses.filter((m) => m.arranques > 0).length;
  const fuera = presiones.filter((r) => !presionCumple(r.datos)).length;
  const hechosDelServicio = [
    cortes.lista.length ? `${cortes.lista.length} ${cortes.lista.length === 1 ? "interrupción" : "interrupciones"} (${cortes.programadas} ${cortes.programadas === 1 ? "programada y avisada" : "programadas y avisadas"})` : null,
    presiones.length ? (fuera ? `${fuera} de ${presiones.length} controles de presión fuera de rango` : "presiones dentro de rango en los controles anotados") : null,
    reclamos.total ? `${reclamos.respondidos} de ${reclamos.total} reclamos respondidos` : null,
  ].filter(Boolean);
  const frases = [
    hechosDelServicio.length ? `En el período: ${hechosDelServicio.join(", ")}.` : null,
    d.totalEgresos > 0 ? `Los ingresos cubren ${(d.totalIngresos / d.totalEgresos).toLocaleString("es-CL", { maximumFractionDigits: 2 })} veces los costos del período.` : null,
    conBoletas > 0 ? `Se facturaron ${metros(agua.facturado)} m³ en ${conBoletas} ${conBoletas === 1 ? "mes" : "meses"} con boletas.` : "No hay boletas en el período.",
  ].filter(Boolean);
  // El resumen en palabras, en las líneas que necesite.
  const renglones: string[] = [];
  for (const palabra of seguro(normal, frases.join(" ")).split(" ")) {
    const junto = renglones.length ? `${renglones.at(-1)} ${palabra}` : palabra;
    if (renglones.length && normal.widthOfTextAtSize(junto, 8) <= UTIL - 22) renglones[renglones.length - 1] = junto;
    else renglones.push(palabra);
  }
  const altoResumen = 13 + renglones.length * 11;
  caja(MARGEN, y + 4 - altoResumen, UTIL, altoResumen, FONDO);
  caja(MARGEN, y + 4 - altoResumen, 2.5, altoResumen, MARINO);
  renglones.forEach((r, i) => texto(r, MARGEN + 11, y - 11 - 11 * i, 8));
  y -= altoResumen + 13;

  // ---- 3. Volúmenes.
  seccion(3, "VOLÚMENES PRODUCIDOS Y FACTURADOS", 160, "en m³");
  caja(MARGEN, y - 9, 6, 6, CLARO);
  texto("Producido (macromedidor)", MARGEN + 10, y - 8, 7, { color: GRIS });
  caja(MARGEN + 108, y - 9, 6, 6, MARINO);
  texto("Facturado (medidores domiciliarios)", MARGEN + 118, y - 8, 7, { color: GRIS });
  y -= 18;
  const mayor = Math.max(0, ...d.meses.map((m) => Math.max(m.producido ?? 0, m.facturado)));
  // El tope del eje: el siguiente múltiplo «redondo» divisible en tres.
  const orden = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, mayor / 3))));
  const tope = Math.max(3, Math.ceil(mayor / 3 / orden) * orden * 3);
  const altoGrafico = 96;
  const base = y - altoGrafico;
  const origen = MARGEN + 28;
  [0, 1, 2, 3].forEach((i) => {
    const yy = base + (altoGrafico * i) / 3;
    raya(yy, { desde: origen });
    texto(metros((tope * i) / 3), origen - 6, yy - 2.5, 7, { color: GRIS, derecha: true });
  });
  const paso = (DERECHA - origen) / Math.max(1, d.meses.length);
  const barra = Math.min(13, paso / 2 - 4);
  d.meses.forEach((m, i) => {
    const centro = origen + paso * i + paso / 2;
    if (m.producido) caja(centro - barra - 1.5, base, barra, (m.producido / tope) * altoGrafico, CLARO);
    if (m.facturado) caja(centro + 1.5, base, barra, (m.facturado / tope) * altoGrafico, MARINO);
    texto(mesCortoDe(m.mes), centro, base - 11, 7, { color: GRIS, centro: true });
  });
  y = base - 17;
  tabla(
    [
      { titulo: "MES", x: 6 },
      { titulo: "PRODUCIDO", x: 62 },
      { titulo: "FACTURADO", x: 190, derecha: true },
      { titulo: "NO FACTURADO", x: 278, derecha: true },
      { titulo: "ANF", x: 340, derecha: true },
      { titulo: "ARRANQUES", x: 420, derecha: true },
      { titulo: "M³ / ARRANQUE", x: UTIL - 6, derecha: true },
    ],
    d.meses.map((m) => [
      mesCortoDe(m.mes),
      m.producido === null ? "—" : metros(m.producido),
      metros(m.facturado),
      m.producido && m.facturado > 0 ? metros(m.producido - m.facturado) : "—",
      porcentaje(noFacturada(m.producido, m.facturado)),
      String(m.arranques),
      m.arranques > 0 ? promedio(m.facturado / m.arranques) : "—",
    ]),
    {
      alto: 14,
      total: [
        "Total",
        agua.producido > 0 ? metros(agua.producido) : "—",
        metros(agua.facturado),
        agua.mesesComparables > 0 ? metros(agua.producidoComparable - agua.facturadoComparable) : "—",
        porcentaje(agua.noFacturada),
        "",
        (() => {
          const arranques = d.meses.reduce((s, m) => s + m.arranques, 0);
          return arranques > 0 ? promedio(agua.facturado / arranques) : "—";
        })(),
      ],
    }
  );
  y -= 17;

  // ---- 4. Consumo por arranque.
  const consumo = d.consumo;
  seccion(4, "CONSUMO MENSUAL POR ARRANQUE", 120, consumo ? formatearPeriodo(consumo.mes).toLowerCase() : undefined);
  const arribaConsumo = y;
  const finTabla = (() => {
    if (!consumo) {
      tabla([{ titulo: "RANGO", x: 6 }], [], { ancho: mitad, vacia: "No hay boletas con consumo en el período." });
      return y;
    }
    const mayorRango = Math.max(1, ...consumo.rangos.map((r) => r.arranques));
    const inicio = y;
    tabla(
      [
        { titulo: "RANGO", x: 6 },
        { titulo: "ARRANQUES", x: 72 },
        { titulo: "%", x: 150, derecha: true },
      ],
      consumo.rangos.map((r) => [r.nombre, String(r.arranques), porcentaje((r.arranques / consumo.arranques) * 100)]),
      { ancho: mitad }
    );
    consumo.rangos.forEach((r, i) => {
      const w = (r.arranques / mayorRango) * (mitad - 168);
      if (w > 0) caja(MARGEN + mitad - 6 - w, inicio - 14 - 15 * i - 9.5, w, 4, MARINO);
    });
    return y;
  })();
  const finPares = pares(
    consumo
      ? [
          ["Consumo promedio por arranque", `${promedio(consumo.m3 / consumo.arranques)} m³/mes`],
          ["Arranques bajo 15 m³", `${consumo.rangos.slice(0, 3).reduce((s, r) => s + r.arranques, 0)} de ${consumo.arranques}`],
          ["Arranques sin lectura en el mes", String(Math.max(0, cuentas - consumo.arranques))],
          ["Medidores reemplazados en el año", String(d.medidoresCambiados)],
          ["Total facturado en el mes", `${metros(consumo.m3)} m³`],
        ]
      : [["Medidores reemplazados en el año", String(d.medidoresCambiados)]],
    MARGEN + mitad + 20,
    mitad,
    arribaConsumo,
    { alto: 21 }
  );
  y = Math.min(finTabla, finPares) - 17;

  // ---- 5 y 6. Ingresos y costos.
  const cuentasContables = (titulo: number, nombre: string, lineas: DatosInforme["cuentasIngresos"], total: number, rotulo: string, nota?: string) => {
    seccion(titulo, nombre, 30 + 15 * Math.min(lineas.length + 2, 8), nota);
    tabla(
      [
        { titulo: "CUENTA", x: 6 },
        { titulo: "CONCEPTO", x: 52 },
        { titulo: "MONTO", x: UTIL - 70, derecha: true },
        { titulo: "PART.", x: UTIL - 6, derecha: true },
      ],
      lineas.map((l) => [{ texto: l.codigo, color: GRIS }, l.nombre, dinero(l.monto), total > 0 ? porcentaje((l.monto / total) * 100) : "—"]),
      { total: ["", rotulo, dinero(total), total > 0 ? "100 %" : "—"] }
    );
  };
  cuentasContables(5, "INGRESOS DESGLOSADOS", d.cuentasIngresos, d.totalIngresos, "Total ingresos", "dinero recibido");
  const f = d.facturacion;
  if (f.boletas > 0) {
    asegurar(14);
    texto(
      `Facturado en el período: cargo fijo ${dinero(f.cargoFijo)} · cargo variable ${dinero(f.variable)} · subsidio ${dinero(f.subsidio)} · ${f.boletas} boletas.`,
      MARGEN,
      y - 10,
      7,
      { color: GRIS, max: UTIL }
    );
    y -= 14;
  }
  y -= 18;
  cuentasContables(6, "COSTOS Y GASTOS", d.cuentasEgresos, d.totalEgresos, "Total costos y gastos", "dinero pagado");
  y -= 17;

  // ---- 7. Resultado e inversiones.
  const inversiones = d.inversiones ?? [];
  seccion(7, "RESULTADO, FONDO DE RESERVA E INVERSIONES", 40 + 15 * Math.max(4, inversiones.length + 2));
  const arriba7 = y;
  const finResultado = pares(
    [
      ["Ingresos del período", dinero(d.totalIngresos)],
      ["Costos y gastos", dinero(-d.totalEgresos)],
      ["Resultado operacional", dinero(resultado)],
      // Si el comité anota su fondo de reserva, va ese; si no, lo que hay en la caja.
      fondo !== null ? ["Fondo de reserva al cierre", dinero(fondo)] : ["Saldo de caja al cierre", d.saldoCierre === null ? SIN : dinero(d.saldoCierre)],
    ],
    MARGEN,
    mitad,
    arriba7,
    { alto: 16, negrita: 2 }
  );
  tabla(
    [
      { titulo: "INVERSIÓN EJECUTADA", x: 6 },
      { titulo: "MONTO", x: mitad - 6, derecha: true },
    ],
    inversiones.map((l) => [l.nombre, dinero(l.monto)]),
    {
      x: MARGEN + mitad + 20,
      ancho: mitad,
      total: ["Total invertido", dinero(inversiones.reduce((s, l) => s + l.monto, 0))],
      vacia: d.inversiones ? "Sin inversiones en el período." : SIN,
    }
  );
  y = Math.min(y, finResultado) - 17;

  // ---- 8. Tarifa vigente.
  seccion(8, "TARIFA VIGENTE", 75);
  const valor = (n: number | null) => (n === null ? SIN : dinero(n));
  const comercial = tarifa.cargoFijoComercial !== null && tarifa.valorM3Comercial !== null;
  tabla(
    [
      { titulo: "COMPONENTE", x: 6 },
      { titulo: "TRAMO", x: 190 },
      { titulo: "VALOR", x: UTIL - 6, derecha: true },
    ],
    [
      ["Cargo fijo", comercial ? "Residencial, mensual por arranque" : "Mensual por arranque", valor(tarifa.cargoFijo)],
      ["Cargo variable", comercial ? "Residencial, por m³" : "Por m³", valor(tarifa.valorM3)],
      ...(comercial
        ? [
            ["Cargo fijo", "Comercial, mensual por arranque", valor(tarifa.cargoFijoComercial)],
            ["Cargo variable", "Comercial, por m³", valor(tarifa.valorM3Comercial)],
          ]
        : []),
    ]
  );
  y -= 17;

  // ---- 9. Continuidad.
  seccion(9, "CONTINUIDAD DEL SERVICIO", 36);
  tabla(
    [
      { titulo: "FECHA", x: 6 },
      { titulo: "CAUSA", x: 66, max: 172 },
      { titulo: "TIPO", x: 336, derecha: true },
      { titulo: "DURACIÓN", x: 390, derecha: true },
      { titulo: "ARRANQUES", x: 450, derecha: true },
      { titulo: "AFECTADO", x: UTIL - 6, derecha: true },
    ],
    cortes.lista.map((r) => [
      fecha(r.fecha),
      String(r.datos.causa),
      etiqueta(String(r.datos.tipo), r.datos.tipo === "Programada y avisada"),
      horas(Number(r.datos.horas)),
      String(r.datos.arranques),
      cuentas > 0 ? `${Math.min(100, Math.round((Number(r.datos.arranques) / cuentas) * 100))} %` : "—",
    ]),
    cortes.lista.length
      ? { total: ["Total", `${cortes.lista.length} ${cortes.lista.length === 1 ? "interrupción" : "interrupciones"}`, "", horas(cortes.horas), "", ""] }
      : {}
  );
  y -= 17;

  // ---- 10. Presiones.
  seccion(10, "PRESIONES DE SERVICIO", 36);
  const mca = (n: string | number) => Number(n).toLocaleString("es-CL");
  tabla(
    [
      { titulo: "FECHA", x: 6 },
      { titulo: "PUNTO DE CONTROL", x: 66, max: 190 },
      { titulo: "TIPO", x: 300, derecha: true },
      { titulo: "LECTURA", x: 362, derecha: true },
      { titulo: "RANGO ADMISIBLE", x: 445, derecha: true },
      { titulo: "ESTADO", x: UTIL - 6, derecha: true },
    ],
    presiones.map((r) => [
      fecha(r.fecha),
      String(r.datos.punto),
      String(r.datos.tipo),
      `${mca(r.datos.lectura)} mca`,
      `${mca(r.datos.minimo)} – ${mca(r.datos.maximo)} mca`,
      presionCumple(r.datos) ? etiqueta("Cumple", true) : etiqueta("No cumple", false),
    ])
  );
  y -= 17;

  // ---- 11. Atención de usuarios.
  seccion(11, "ATENCIÓN DE USUARIOS", 100);
  const arriba11 = y;
  const hay = reclamos.total > 0;
  const finAtencion = pares(
    [
      ["Reclamos respondidos", hay ? `${reclamos.respondidos} de ${reclamos.total}` : SIN],
      ["Tiempo medio de respuesta", reclamos.diasPromedio === null ? SIN : `${promedio(reclamos.diasPromedio)} días`],
      ["Reclamos derivados a la SISS", hay ? String(reclamos.derivados) : SIN],
      ["Canal más usado", reclamos.canal ?? SIN],
    ],
    MARGEN + mitad + 20,
    mitad,
    arriba11,
    { alto: 18 }
  );
  tabla(
    [
      { titulo: "TIPO DE RECLAMO", x: 6 },
      { titulo: "N°", x: mitad - 6, derecha: true },
    ],
    reclamos.porMotivo.map(([motivo, n]) => [motivo, String(n)]),
    { ancho: mitad, ...(hay ? { total: ["Total", String(reclamos.total)] } : {}) }
  );
  y = Math.min(y, finAtencion) - 17;

  // ---- 12. Calidad y hechos esenciales.
  seccion(12, "CALIDAD DEL AGUA Y HECHOS ESENCIALES", 36);
  tabla(
    [
      { titulo: "FECHA", x: 6 },
      { titulo: "HECHO O CONTROL", x: 66, max: 258 },
      { titulo: "INFORMADO A", x: 420, derecha: true, max: 90 },
      { titulo: "ESTADO", x: UTIL - 6, derecha: true },
    ],
    hechos.map((r) => [
      fecha(r.fecha),
      String(r.datos.descripcion),
      String(r.datos.informadoA),
      etiqueta(String(r.datos.estado), r.datos.estado === "Dentro de plazo" || r.datos.estado === "Al día"),
    ])
  );
  y -= 16;

  // ---- Declaración, firmas y nota: juntas.
  asegurar(112);
  caja(MARGEN, y - 27, UTIL, 31, FONDO, REGLA);
  const declaracion = "Declaración.";
  const corte = texto(declaracion, MARGEN + 10, y - 10, 8, { fuente: negrita });
  texto("La directiva declara que la información contenida en este informe es fiel a los registros del comité y se encuentra", MARGEN + 13 + corte, y - 10, 8);
  texto("disponible para su verificación por la Subdirección de Servicios Sanitarios Rurales y la Superintendencia de Servicios Sanitarios.", MARGEN + 10, y - 21, 8);
  y -= 62;
  const tercio = (UTIL - 32) / 3;
  const nombrados = ["presidente", "tesorero", "secretario"].some((id) => ficha[id]);
  ["Presidente(a)", "Tesorero(a)", "Secretario(a)"].forEach((cargo, i) => {
    const x = MARGEN + i * (tercio + 16);
    const nombre = ficha[["presidente", "tesorero", "secretario"][i]];
    raya(y, { desde: x, hasta: x + tercio, grosor: 1.2, color: TINTA });
    if (nombre) texto(nombre, x + tercio / 2, y - 11, 8, { fuente: negrita, centro: true, max: tercio });
    texto(cargo, x + tercio / 2, y - (nombrados ? 21 : 11), 8, { color: GRIS, centro: true });
  });
  y -= nombrados ? 35 : 25;
  texto("Generado por Facilapr con los registros del comité. Los códigos de cuenta son referenciales y deben ajustarse al plan de", MARGEN, y, 7, { color: GRIS });
  texto("cuentas regulatorio que instruya la Subdirección SSR.", MARGEN, y - 9, 7, { color: GRIS });

  // ---- Pie de cada hoja.
  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    p.drawLine({ start: { x: MARGEN, y: 36 }, end: { x: DERECHA, y: 36 }, thickness: 0.6, color: REGLA });
    texto(comite.nombre, MARGEN, 24, 7, { color: GRIS, en: p, max: UTIL - 80 });
    texto(`Página ${i + 1} de ${paginas.length}`, DERECHA, 24, 7, { color: GRIS, en: p, derecha: true });
  });

  return pdf.save();
}
