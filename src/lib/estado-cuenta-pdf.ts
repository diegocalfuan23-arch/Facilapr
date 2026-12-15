import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatearPeriodo } from "@/lib/boletas";
import type { FichaSocio } from "@/lib/ficha-socio";
import { formatearRut } from "@/lib/formato";
import { dibujarLogo, seguro } from "@/lib/pdf-comun";

const NEGRO = rgb(0.09, 0.09, 0.09);
const GRIS = rgb(0.4, 0.4, 0.4);
const LINEA = rgb(0.82, 0.82, 0.82);

const clp = (n: number) => `$${n.toLocaleString("es-CL")}`;
const fecha = new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Santiago" });

/** El estado de cuenta de una persona en PDF (A4): lo que debe, sus boletas y sus pagos. No es un documento tributario. */
export async function estadoCuentaPdf(
  comite: { nombre: string; logo: string | null },
  persona: { nombre: string; rut: string | null },
  ficha: FichaSocio
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Estado de cuenta - ${persona.nombre}`);
  pdf.setProducer("Facilapr");

  const ancho = 595.28;
  const alto = 841.89;
  const margen = 48;
  const derecha = ancho - margen;
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page: PDFPage = pdf.addPage([ancho, alto]);
  let y = alto - margen;

  function texto(t: string, x: number, tam: number, o: { fuente?: PDFFont; gris?: boolean; alDerecho?: boolean } = {}) {
    const fuente = o.fuente ?? normal;
    const limpio = seguro(fuente, t);
    page.drawText(limpio, { x: o.alDerecho ? x - fuente.widthOfTextAtSize(limpio, tam) : x, y, size: tam, font: fuente, color: o.gris ? GRIS : NEGRO });
  }
  function espacio(necesario: number) {
    if (y - necesario >= margen) return;
    page = pdf.addPage([ancho, alto]);
    y = alto - margen;
  }
  function linea() {
    page.drawLine({ start: { x: margen, y: y + 11 }, end: { x: derecha, y: y + 11 }, thickness: 0.6, color: LINEA });
  }

  const izq = margen + (await dibujarLogo(pdf, page, comite.logo, margen, y + 11, 40));
  texto(comite.nombre, izq, 14, { fuente: negrita });
  texto("ESTADO DE CUENTA", derecha, 11, { fuente: negrita, alDerecho: true });
  y -= 16;
  texto(`Al ${fecha.format(new Date())}`, derecha, 9.5, { gris: true, alDerecho: true });
  y -= 40;

  texto(persona.nombre, margen, 13, { fuente: negrita });
  texto(ficha.deuda > 0 ? `Debe ${clp(ficha.deuda)}` : "Al día", derecha, 16, { fuente: negrita, alDerecho: true });
  y -= 15;
  const numeros = ficha.arranques.map((a) => a.numero).filter(Boolean).join(", ");
  texto([persona.rut ? `RUT ${formatearRut(persona.rut)}` : null, numeros ? `Arranque N.º ${numeros}` : null].filter(Boolean).join(" · "), margen, 10, { gris: true });
  y -= 36;

  const varios = ficha.arranques.length > 1;
  function cabeceraBoletas() {
    texto("Período", margen, 9, { fuente: negrita, gris: true });
    if (varios) texto("Arranque", 210, 9, { fuente: negrita, gris: true });
    texto("m³", 340, 9, { fuente: negrita, gris: true, alDerecho: true });
    texto("Total", 440, 9, { fuente: negrita, gris: true, alDerecho: true });
    texto("Saldo", derecha, 9, { fuente: negrita, gris: true, alDerecho: true });
    y -= 18;
  }

  texto("Boletas", margen, 11.5, { fuente: negrita });
  y -= 20;
  cabeceraBoletas();
  if (ficha.boletas.length === 0) {
    texto("Sin boletas.", margen, 10, { gris: true });
    y -= 18;
  }
  for (const b of ficha.boletas) {
    if (y - 18 < margen) {
      espacio(100);
      cabeceraBoletas();
    }
    linea();
    texto(formatearPeriodo(b.periodo), margen, 10);
    if (varios) texto(b.arranque, 210, 10);
    texto(b.m3 === null ? "-" : String(b.m3), 340, 10, { alDerecho: true });
    texto(clp(b.total), 440, 10, { alDerecho: true });
    texto(b.saldo > 0 ? clp(b.saldo) : "Pagada", derecha, 10, { fuente: b.saldo > 0 ? negrita : normal, alDerecho: true });
    y -= 18;
  }

  if (ficha.pagos.length > 0) {
    y -= 18;
    espacio(60);
    texto("Pagos", margen, 11.5, { fuente: negrita });
    y -= 20;
    for (const p of ficha.pagos) {
      espacio(18);
      linea();
      texto(fecha.format(new Date(p.fecha)), margen, 10);
      texto(p.que, 130, 10);
      texto(p.medio, 340, 10, { gris: true });
      texto(clp(p.monto), derecha, 10, { alDerecho: true });
      y -= 18;
    }
  }

  return pdf.save();
}
