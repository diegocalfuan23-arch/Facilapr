import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs } from "@/lib/db/schema";
import { normalizarTelefono } from "@/lib/formato";
import { pagoEnLineaActivo } from "@/lib/mercadopago-pagos";

export type ComitePortal = {
  id: string;
  nombre: string;
  /** «Comité de Agua Potable Quema» → «Quema»: lo que cabe en el encabezado. */
  corto: string;
  logo: string | null;
  /** Cómo contactarlo: WhatsApp si es un celular, llamada si es fijo. Null si no dejó teléfono. */
  contacto: { href: string; whatsapp: boolean } | null;
  pagoEnLinea: boolean;
};

const PREFIJO = /^\s*(comit[eé]|apr|ssr|servicio sanitario rural|cooperativa)(\s+de)?(\s+agua\s+potable(\s+rural)?)?(\s+de)?\s+/i;

function nombreCorto(nombre: string) {
  const corto = nombre.replace(PREFIJO, "").trim() || nombre.trim();
  return corto.charAt(0).toUpperCase() + corto.slice(1);
}

function contactoDe(telefono: string | null) {
  if (!telefono?.trim()) return null;
  const numero = normalizarTelefono(telefono);
  if (!/^\+\d{8,15}$/.test(numero)) return null;
  const whatsapp = /^\+569\d{8}$/.test(numero);
  return { whatsapp, href: whatsapp ? `https://wa.me/${numero.slice(1)}` : `tel:${numero}` };
}

/** El comité dueño del portal, con lo que muestran las pantallas de acceso (todas públicas). Null si la dirección no existe. */
export const comitePortal = cache(async (slug: string): Promise<ComitePortal | null> => {
  const apr = await db.query.aprs.findFirst({
    where: eq(aprs.slug, slug),
    columns: { id: true, nombre: true, logoUrl: true, telefono: true, mercadoPagoHabilitado: true },
  });
  if (!apr) return null;
  return {
    id: apr.id,
    nombre: apr.nombre,
    corto: nombreCorto(apr.nombre),
    logo: apr.logoUrl,
    contacto: contactoDe(apr.telefono),
    pagoEnLinea: await pagoEnLineaActivo(apr).catch(() => false),
  };
});
