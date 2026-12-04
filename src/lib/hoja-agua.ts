import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage } from "pdf-lib";
import { dibujarLogo, envolver, nombreEnEncabezado, seguro } from "@/lib/pdf-comun";

/**
 * La hoja de cobro del agua, en tamaño carta: la comparten el recibo del comité y la boleta electrónica impresa. Quien
 * la usa entrega los textos ya resueltos; aquí solo se dibuja.
 */

export type HojaAgua = {
  /** Título del PDF. */
  titulo: string;
  comite: { nombre: string; lineas: string[]; logo: string | null };
  /** El recuadro de arriba a la derecha: RUT, tipo de documento y número. */
  recuadro: string[];
  /** Rojo para el documento tributario, azul para el recibo. */
  tributario: boolean;
  cliente: [string, string][];
  numeroServicio: string | null;
  periodo: string | null;
  fechas: [string, string][];
  lecturas: [string, string][];
  /** Consumo de los últimos meses, del más antiguo al actual. */
  historial: { mes: string; m3: number }[];
  /** `columnas`: cantidad y precio, cuando la línea los tiene. */
  detalle: { nombre: string; columnas?: string; monto: string }[];
  comoPagar: string | null;
  /** El aviso del comité para todos sus socios (asamblea, corte programado…). */
  nota?: string | null;
  /** «CORTE EN TRÁMITE», «SERVICIO CORTADO»… */
  aviso: string | null;
  totales: [string, string][];
  totalAPagar: [string, string];
  vencimiento: string | null;
  estado: string | null;
  /** El código de barras del timbre (PNG) y sus leyendas. */
  timbre: { png: Buffer; leyendas: string[] } | null;
  /** El QR a la cuenta en línea (PNG) y su dirección. */
  portal: { png: Buffer; direccion: string } | null;
  pie: string[];
  notas: string[];
  /** Marca de agua en las muestras. */
  marca: string | null;
};

const CM = 72 / 2.54;
const ANCHO = 612;
const ALTO = 792;
const MARGEN = 36;
const NEGRO = rgb(0.08, 0.09, 0.12);
const GRIS = rgb(0.38, 0.4, 0.46);
const AZUL = rgb(0.1, 0.27, 0.5);
const CELESTE = rgb(0.92, 0.95, 0.99);
const LINEA = rgb(0.8, 0.83, 0.88);
const ROJO = rgb(0.75, 0.09, 0.09);
const BLANCO = rgb(1, 1, 1);

export async function hojaAguaPdf(d: HojaAgua): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(d.titulo);
  pdf.setProducer("Facilapr");
  const pagina = pdf.addPage([ANCHO, ALTO]);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const derecha = ANCHO - MARGEN;

  type Opciones = { fuente?: PDFFont; color?: ReturnType<typeof rgb>; alinear?: "derecha" | "centro"; maximo?: number };
  const escribir = (t: string, x: number, y: number, tam = 9, { fuente = normal, color = NEGRO, alinear, maximo }: Opciones = {}) => {
    let s = seguro(fuente, t);
    if (maximo && fuente.widthOfTextAtSize(s, tam) > maximo) {
      while (s.length > 1 && fuente.widthOfTextAtSize(`${s}…`, tam) > maximo) s = s.slice(0, -1);
      s = `${s.trimEnd()}…`;
    }
    const w = fuente.widthOfTextAtSize(s, tam);
    pagina.drawText(s, { x: alinear === "derecha" ? x - w : alinear === "centro" ? x - w / 2 : x, y, size: tam, font: fuente, color });
  };
  const raya = (x: number, y: number, hasta: number, grosor = 0.6, color = LINEA) =>
    pagina.drawLine({ start: { x, y }, end: { x: hasta, y }, thickness: grosor, color });
  /** Una franja de color con el título de la sección. */
  const franja = (t: string, x: number, y: number, ancho: number) => {
    pagina.drawRectangle({ x, y: y - 5, width: ancho, height: 17, color: AZUL });
    escribir(t, x + 8, y, 9, { fuente: negrita, color: BLANCO });
  };

  // ---- Encabezado.
  const caja = { ancho: 188, alto: 74, x: derecha - 188, y: ALTO - MARGEN - 74 };
  const color = d.tributario ? ROJO : AZUL;
  pagina.drawRectangle({ x: caja.x, y: caja.y, width: caja.ancho, height: caja.alto, borderWidth: 1.8, borderColor: color });
  const paso = caja.alto / (d.recuadro.length + 1);
  d.recuadro.forEach((t, i) => {
    const tam = i === 0 || i === d.recuadro.length - 1 ? 12 : 10;
    escribir(t, caja.x + caja.ancho / 2, caja.y + caja.alto - paso * (i + 1) - 3, tam, { fuente: negrita, color, alinear: "centro", maximo: caja.ancho - 10 });
  });

  const izq = MARGEN + (await dibujarLogo(pdf, pagina, d.comite.logo, MARGEN, ALTO - MARGEN, 66));
  const anchoNombre = caja.x - izq - 12;
  const nombre = nombreEnEncabezado(negrita, d.comite.nombre, 15, anchoNombre);
  let y = ALTO - MARGEN - 13;
  for (const l of nombre.lineas) {
    escribir(l, izq, y, nombre.tam, { fuente: negrita, color: AZUL });
    y -= nombre.tam + 2;
  }
  for (const l of d.comite.lineas.slice(0, 5)) {
    escribir(l, izq, y, 8.5, { color: GRIS, maximo: anchoNombre });
    y -= 11;
  }
  y = Math.min(y, caja.y) - 16;

  // ---- Cliente a la izquierda; número de servicio, período y fechas a la derecha.
  const anchoCliente = 350;
  const xDatos = MARGEN + anchoCliente + 16;
  const centroDatos = (xDatos + derecha) / 2;
  const inicio = y;
  franja("Datos del cliente", MARGEN, y, anchoCliente);
  y -= 20;
  for (const [etiqueta, valor] of d.cliente) {
    escribir(etiqueta, MARGEN + 8, y, 8.5, { color: GRIS });
    escribir(valor, MARGEN + 80, y, 9, { fuente: etiqueta === "Nombre" ? negrita : normal, maximo: anchoCliente - 88 });
    y -= 12.5;
  }
  let yd = inicio;
  if (d.numeroServicio) {
    escribir("N° DE SERVICIO", centroDatos, yd, 8, { fuente: negrita, color: AZUL, alinear: "centro" });
    escribir(d.numeroServicio, centroDatos, yd - 18, 16, { fuente: negrita, alinear: "centro", maximo: derecha - xDatos });
    yd -= 34;
  }
  if (d.periodo) {
    escribir("PERÍODO FACTURADO", centroDatos, yd, 8, { fuente: negrita, color: AZUL, alinear: "centro" });
    escribir(d.periodo.toUpperCase(), centroDatos, yd - 16, 12, { fuente: negrita, alinear: "centro", maximo: derecha - xDatos });
    yd -= 31;
  }
  for (const [etiqueta, valor] of d.fechas) {
    escribir(etiqueta, xDatos, yd, 8.5, { color: GRIS });
    escribir(valor, derecha, yd, 9, { alinear: "derecha", maximo: derecha - xDatos - 56 });
    yd -= 12;
  }
  y = Math.min(y, yd) - 12;

  // ---- Consumo a la izquierda, detalle del cobro a la derecha.
  const hayConsumo = d.lecturas.length > 0 || d.historial.length > 0;
  const anchoConsumo = 220;
  const xDetalle = hayConsumo ? MARGEN + anchoConsumo + 16 : MARGEN;
  const arriba = y;
  let yc = arriba;
  if (hayConsumo) {
    franja("Su consumo en m³", MARGEN, yc, anchoConsumo);
    yc -= 20;
    for (const [etiqueta, valor] of d.lecturas) {
      escribir(etiqueta, MARGEN + 8, yc, 9, { color: GRIS });
      escribir(valor, MARGEN + anchoConsumo - 8, yc, 10, { fuente: negrita, alinear: "derecha" });
      yc -= 14;
    }
    if (d.historial.length > 1) {
      yc -= 8;
      escribir("CONSUMO DE LOS ÚLTIMOS MESES", MARGEN + anchoConsumo / 2, yc, 8, { fuente: negrita, color: AZUL, alinear: "centro" });
      const alto = 68;
      const base = yc - alto - 20;
      const mayor = Math.max(...d.historial.map((h) => h.m3), 1);
      const hueco = (anchoConsumo - 16) / 6;
      // Con menos de seis meses las barras quedan centradas, del mismo ancho.
      const desde = MARGEN + 8 + ((6 - d.historial.length) * hueco) / 2;
      raya(MARGEN + 8, base, MARGEN + anchoConsumo - 8);
      d.historial.forEach((h, i) => {
        const x = desde + i * hueco + hueco * 0.2;
        const w = hueco * 0.6;
        const altura = (h.m3 / mayor) * alto;
        const actual = i === d.historial.length - 1;
        if (altura > 0) pagina.drawRectangle({ x, y: base, width: w, height: altura, color: actual ? AZUL : rgb(0.52, 0.68, 0.9) });
        escribir(String(h.m3), x + w / 2, base + altura + 3, 7.5, { fuente: actual ? negrita : normal, alinear: "centro" });
        escribir(h.mes, x + w / 2, base - 10, 7.5, { color: GRIS, alinear: "centro" });
      });
      yc = base - 18;
    }
  }

  let yt = arriba;
  const anchoDetalle = derecha - xDetalle;
  franja("Detalle del cobro", xDetalle, yt, anchoDetalle);
  yt -= 21;
  for (const l of d.detalle) {
    const xColumnas = derecha - 70;
    const maximo = (l.columnas ? xColumnas - normal.widthOfTextAtSize(seguro(normal, l.columnas), 8) - 8 : xColumnas) - xDetalle - 8;
    escribir(l.nombre, xDetalle + 8, yt, 9, { maximo });
    if (l.columnas) escribir(l.columnas, xColumnas, yt, 8, { color: GRIS, alinear: "derecha" });
    escribir(l.monto, derecha - 8, yt, 9.5, { alinear: "derecha" });
    yt -= 7;
    raya(xDetalle, yt, derecha);
    yt -= 12;
  }
  // El título de la sección siguiente sube 12 pt sobre su línea: se le deja el espacio.
  y = Math.min(yc, yt) - 16;

  // Abajo van los totales y el timbre, anclados al pie: lo de más arriba no puede pisarlos.
  const piso = 78;
  const altoTotales = d.totales.length * 13 + 30 + (d.vencimiento ? 16 : 0) + (d.estado ? 18 : 0) + 10;
  const techo = Math.max(piso + altoTotales, d.timbre ? piso + 24 + 3.6 * CM : 0) + 10;

  // ---- Nota del comité: va primero en espacio, pero se dibuja bajo «Cómo pagar».
  const lineasNota = d.nota
    ? d.nota
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .flatMap((l) => envolver(normal, 9, l.trim(), ANCHO - MARGEN * 2 - 16))
        .slice(0, 3)
    : [];
  const altoNota = lineasNota.length > 0 ? 12 + 19 + lineasNota.length * 11.5 : 0;

  // ---- Cómo pagar.
  if (d.comoPagar) {
    franja("Cómo pagar", MARGEN, y, ANCHO - MARGEN * 2);
    y -= 19;
    const lineas = d.comoPagar
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .flatMap((l) => envolver(normal, 9, l.trim(), ANCHO - MARGEN * 2 - 16));
    const caben = Math.floor((y - techo - (d.aviso ? 28 : 0) - altoNota) / 11.5);
    for (const l of lineas.slice(0, Math.max(1, Math.min(6, caben)))) {
      escribir(l, MARGEN + 8, y, 9);
      y -= 11.5;
    }
  }
  if (lineasNota.length > 0) {
    if (d.comoPagar) y -= 12;
    franja("Nota para los socios", MARGEN, y, ANCHO - MARGEN * 2);
    y -= 19;
    const caben = Math.floor((y - techo - (d.aviso ? 28 : 0)) / 11.5);
    for (const l of lineasNota.slice(0, Math.max(1, caben))) {
      escribir(l, MARGEN + 8, y, 9);
      y -= 11.5;
    }
  }
  if (d.aviso) {
    y -= 12;
    escribir(d.aviso, ANCHO / 2, y, 14, { fuente: negrita, color: ROJO, alinear: "centro", maximo: ANCHO - MARGEN * 2 });
  }

  // ---- Abajo: timbre o QR a la izquierda, totales a la derecha.
  const anchoTotales = 232;
  const xTotales = derecha - anchoTotales;
  pagina.drawRectangle({ x: xTotales, y: piso, width: anchoTotales, height: altoTotales, color: CELESTE });
  let ys = piso + altoTotales - 15;
  for (const [etiqueta, valor] of d.totales) {
    escribir(etiqueta, xTotales + 10, ys, 9, { color: GRIS });
    escribir(valor, derecha - 10, ys, 9.5, { alinear: "derecha" });
    ys -= 13;
  }
  raya(xTotales + 10, ys + 6, derecha - 10, 1, AZUL);
  ys -= 14;
  escribir(d.totalAPagar[0], xTotales + 10, ys, 11, { fuente: negrita, color: AZUL });
  escribir(d.totalAPagar[1], derecha - 10, ys - 1, 17, { fuente: negrita, color: AZUL, alinear: "derecha" });
  ys -= 18;
  if (d.vencimiento) {
    escribir("Fecha de vencimiento", xTotales + 10, ys, 9, { fuente: negrita });
    escribir(d.vencimiento, derecha - 10, ys, 10, { fuente: negrita, alinear: "derecha" });
    ys -= 18;
  }
  if (d.estado) escribir(d.estado.toUpperCase(), derecha - 10, ys, 9, { fuente: negrita, color: /^vencida/i.test(d.estado) ? ROJO : GRIS, alinear: "derecha" });

  if (d.timbre) {
    // Manual de muestras impresas del SII: a 2 cm o más del borde izquierdo, entre 2×5 y 4×9 cm, con margen en blanco.
    const imagen: PDFImage = await pdf.embedPng(d.timbre.png);
    const x = 2 * CM;
    const proporcion = imagen.width / imagen.height;
    let w = 7.5 * CM;
    let h = w / proporcion;
    if (h > 3.6 * CM) {
      h = 3.6 * CM;
      w = h * proporcion;
    }
    if (w < 5 * CM || h < 2 * CM) throw new Error("El timbre quedaría fuera de los tamaños que acepta el SII.");
    const base = piso + 24;
    pagina.drawImage(imagen, { x, y: base, width: w, height: h });
    d.timbre.leyendas.forEach((t, i) => escribir(t, x + w / 2, base - 12 - i * 9, 7, { alinear: "centro" }));
    if (base + h + 8 > y) throw new Error("El detalle no deja espacio para el timbre.");
  } else if (d.portal) {
    const imagen = await pdf.embedPng(d.portal.png);
    const lado = 76;
    pagina.drawImage(imagen, { x: MARGEN, y: piso, width: lado, height: lado });
    escribir("Tu cuenta en línea", MARGEN + lado + 10, piso + 46, 10, { fuente: negrita, color: AZUL });
    escribir("Escanea para ver tus boletas.", MARGEN + lado + 10, piso + 32, 8.5, { color: GRIS });
    escribir(d.portal.direccion, MARGEN + lado + 10, piso + 20, 8, { color: GRIS, maximo: xTotales - MARGEN - lado - 20 });
  }

  // ---- Pie.
  if (d.pie.length > 0) {
    pagina.drawRectangle({ x: MARGEN, y: 38, width: ANCHO - MARGEN * 2, height: 18, color: CELESTE });
    escribir(d.pie.join("   |   "), ANCHO / 2, 44, 8.5, { fuente: negrita, color: AZUL, alinear: "centro", maximo: ANCHO - MARGEN * 2 - 12 });
  }
  d.notas.forEach((t, i) => escribir(t, ANCHO / 2, 26 - i * 10, 7.5, { color: GRIS, alinear: "centro", maximo: ANCHO - MARGEN * 2 }));

  if (d.marca) {
    // Sobre el detalle y lejos del timbre, para que el código se pueda seguir leyendo.
    pagina.drawText(d.marca, { x: 110, y: 300, size: 48, font: negrita, color: rgb(0.85, 0.1, 0.1), opacity: 0.18, rotate: degrees(30) });
  }

  return pdf.save();
}
