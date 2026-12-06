"use server";

import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { busquedasSinResultado, comitesBuscados } from "@/lib/db/schema";
import { avisarComiteBuscado } from "@/lib/correo/comite-buscado";
import { normalizarTelefono } from "@/lib/formato";
import { telefonoValidoParaWhatsApp } from "@/lib/whatsapp";

export type ResultadoAviso = { ok: true } | { ok: false; error: string };

const limpiar = (v: FormDataEntryValue | null, largo: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, largo);
const clave = (nombre: string, comuna: string) =>
  `${nombre}|${comuna}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Anota que alguien buscó este texto y no encontró ningún comité. Nunca debe romper la página: cualquier fallo se ignora. */
export async function anotarBusquedaSinResultado(texto: string): Promise<void> {
  const t = limpiar(texto, 60);
  if (t.length < 3) return;
  const k = clave(t, "");
  try {
    await db
      .insert(busquedasSinResultado)
      .values({ texto: t, clave: k })
      .onConflictDoUpdate({ target: busquedasSinResultado.clave, set: { veces: sql`${busquedasSinResultado.veces} + 1`, updatedAt: new Date() } });
  } catch (e) {
    console.error("Socios: no se pudo anotar la búsqueda sin resultado:", e);
  }
}

/**
 * Un socio dice qué comité busca y no encuentra. Se guarda una fila por comité y se cuentan las veces; la primera vez se
 * avisa por correo. El teléfono es opcional: solo si el socio quiere que le avisen cuando su comité se sume.
 * Pública, sin sesión: por eso lleva un campo trampa para los robots.
 */
export async function avisarComiteQueBusco(_prev: ResultadoAviso | null, formData: FormData): Promise<ResultadoAviso> {
  // Un robot llena todos los campos; una persona no ve este.
  if (limpiar(formData.get("sitio"), 100)) return { ok: true };

  const nombre = limpiar(formData.get("nombre"), 80);
  const comuna = limpiar(formData.get("comuna"), 60);
  if (nombre.length < 3) return { ok: false, error: "Escribe el nombre de tu comité." };
  if (comuna.length < 3) return { ok: false, error: "Escribe la comuna." };

  const crudo = limpiar(formData.get("telefono"), 20);
  const telefono = crudo ? normalizarTelefono(crudo) : null;
  if (telefono && !telefonoValidoParaWhatsApp(telefono)) return { ok: false, error: "Revisa el teléfono o déjalo en blanco." };

  const k = clave(nombre, comuna);
  try {
    const [existente] = await db.select({ id: comitesBuscados.id, telefono: comitesBuscados.telefono }).from(comitesBuscados).where(eq(comitesBuscados.clave, k)).limit(1);
    if (existente) {
      await db
        .update(comitesBuscados)
        .set({ veces: sql`${comitesBuscados.veces} + 1`, updatedAt: new Date(), ...(telefono ? { telefono } : {}) })
        .where(eq(comitesBuscados.id, existente.id));
      // Un teléfono nuevo es un contacto que antes no había: se avisa aunque el comité ya estuviera anotado.
      if (telefono && telefono !== existente.telefono) await avisarComiteBuscado({ nombre, comuna, telefono });
    } else {
      await db.insert(comitesBuscados).values({ nombre, comuna, clave: k, telefono });
      await avisarComiteBuscado({ nombre, comuna, telefono });
    }
  } catch (e) {
    console.error("Socios: no se pudo anotar el comité buscado:", e);
    return { ok: false, error: "No pudimos anotarlo. Inténtalo de nuevo en un momento." };
  }
  return { ok: true };
}
