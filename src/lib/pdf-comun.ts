import { type PDFDocument, type PDFFont, type PDFPage } from "pdf-lib";
import { bytesDeLogo } from "@/lib/logo";

/** Lo que comparten los PDF que dibuja Facilapr. */

/** Las fuentes estándar no codifican cualquier carácter: lo que no sirve pasa a "?". */
export function seguro(fuente: PDFFont, texto: string) {
  const permitidos = new Set(fuente.getCharacterSet());
  return Array.from(texto.replace(/\s+/g, " "))
    .map((c) => (permitidos.has(c.codePointAt(0)!) ? c : "?"))
    .join("");
}

/**
 * El nombre del comité para el encabezado: lo achica (de `tamMax` a 12 pt) hasta que cabe en `ancho` pt sin
 * pisar el título de la derecha y, si ni así cabe, lo parte en dos líneas (la segunda con «…» si se pasa).
 */
export function nombreEnEncabezado(fuente: PDFFont, nombre: string, tamMax: number, ancho: number) {
  const limpio = seguro(fuente, nombre).trim();
  const mide = (t: string, tam: number) => fuente.widthOfTextAtSize(t, tam);
  for (let tam = tamMax; tam >= 12; tam--) {
    if (mide(limpio, tam) <= ancho) return { tam, lineas: [limpio] };
  }
  const tam = Math.min(tamMax, 12);
  const palabras = limpio.split(" ");
  let primera = "";
  let i = 0;
  while (i < palabras.length && mide(primera ? `${primera} ${palabras[i]}` : palabras[i], tam) <= ancho) {
    primera = primera ? `${primera} ${palabras[i]}` : palabras[i];
    i++;
  }
  if (!primera) return { tam, lineas: [limpio] };
  let resto = palabras.slice(i).join(" ");
  while (resto.length > 1 && mide(resto, tam) > ancho) resto = `${resto.slice(0, -2).trimEnd()}…`;
  return { tam, lineas: resto ? [primera, resto] : [primera] };
}

/**
 * Dibuja el logo del comité en la esquina del encabezado, dentro de un cuadrado de
 * `lado` pt y sin deformarlo. Devuelve cuánto hay que correr el texto a su derecha
 * (0 si no hay logo, o si la imagen está dañada: un logo malo no debe romper el recibo).
 */
export async function dibujarLogo(
  pdf: PDFDocument,
  page: PDFPage,
  logo: string | null,
  x: number,
  arriba: number,
  lado: number
): Promise<number> {
  const bytes = bytesDeLogo(logo);
  if (!bytes) return 0;
  try {
    const imagen = await pdf.embedPng(bytes);
    const escala = Math.min(lado / imagen.width, lado / imagen.height);
    const w = imagen.width * escala;
    const h = imagen.height * escala;
    page.drawImage(imagen, { x, y: arriba - h, width: w, height: h });
    return lado + 10;
  } catch {
    return 0;
  }
}

/** Parte un texto en líneas que caben en `ancho` pt. */
export function envolver(fuente: PDFFont, tam: number, texto: string, ancho: number) {
  const palabras = seguro(fuente, texto).split(" ");
  const lineas: string[] = [];
  let actual = "";
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (fuente.widthOfTextAtSize(prueba, tam) <= ancho || !actual) {
      actual = prueba;
    } else {
      lineas.push(actual);
      actual = p;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}
