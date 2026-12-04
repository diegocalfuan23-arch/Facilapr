import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * El enlace privado con que Google Calendar (o cualquier calendario) se suscribe al del comité. Va firmado con el id
 * del comité, igual que el enlace del recibo: no necesita columna en la base y no se adivina el de otro comité.
 */

function firma(aprId: string) {
  const secreto = process.env.BETTER_AUTH_SECRET;
  if (!secreto) throw new Error("Falta BETTER_AUTH_SECRET.");
  return createHmac("sha256", secreto).update(`calendario:${aprId}`).digest("base64url").slice(0, 22);
}

/** El id del comité si el código es auténtico; null si fue alterado. */
export function aprIdDeCodigoCalendario(codigo: string): string | null {
  const punto = codigo.lastIndexOf(".");
  if (punto <= 0) return null;
  const id = codigo.slice(0, punto);
  const recibida = Buffer.from(codigo.slice(punto + 1));
  const esperada = Buffer.from(firma(id));
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada) ? id : null;
}

export function urlCalendario(aprId: string) {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? process.env.BETTER_AUTH_URL ?? "https://facilapr.cl").replace(/\/$/, "");
  return `${base}/cal/${aprId}.${firma(aprId)}.ics`;
}
