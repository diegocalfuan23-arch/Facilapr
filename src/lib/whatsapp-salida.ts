import { and, asc, desc, eq, gt } from "drizzle-orm";
import { db } from "@/lib/db";
import { mensajesSocio, socios } from "@/lib/db/schema";
import { credencialesFacilapr, enviarArchivo, enviarTexto } from "@/lib/whatsapp-api";
import { adjuntoDeFila, direccionCompleta } from "@/lib/adjuntos";
import { textoDeAdjunto, type Adjunto } from "@/lib/adjuntos-comun";
import { credencialesDelComite } from "@/lib/whatsapp-conexion";

/** Meta deja escribir un texto libre hasta 24 horas después del último mensaje de la persona. */
const VENTANA_MS = 24 * 60 * 60_000;

export type EntregaWhatsapp = { metaId?: string; entrega: null | "FALLIDA" | "FUERA_DE_VENTANA" };

/**
 * Cuando lo que se escribe en el chat responde a un mensaje que el socio mandó por WhatsApp, también sale por WhatsApp,
 * desde el número del comité. Si el último mensaje del socio fue por el portal, no hace nada. Nunca lanza.
 */
export async function entregarPorWhatsappSiCorresponde(socioId: string, texto: string, adjunto?: Adjunto | null): Promise<EntregaWhatsapp> {
  try {
    const ultimo = await db.query.mensajesSocio.findFirst({
      where: and(eq(mensajesSocio.socioId, socioId), eq(mensajesSocio.remitente, "SOCIO")),
      orderBy: [desc(mensajesSocio.createdAt)],
      columns: { canal: true, createdAt: true },
    });
    if (!ultimo || ultimo.canal !== "WHATSAPP") return { entrega: null };
    if (Date.now() - ultimo.createdAt.getTime() > VENTANA_MS) return { entrega: "FUERA_DE_VENTANA" };

    const socio = await db.query.socios.findFirst({ where: eq(socios.id, socioId), columns: { aprId: true, telefono: true } });
    if (!socio?.telefono) return { entrega: "FALLIDA" };
    // Sin número propio, la respuesta sale por el número de Facilapr, el mismo al que escribió el socio.
    const credenciales = (await credencialesDelComite(socio.aprId)) ?? credencialesFacilapr();
    if (!credenciales) return { entrega: "FALLIDA" };

    const r = adjunto
      ? await enviarArchivo(
          socio.telefono,
          { url: direccionCompleta(adjunto.url), nombre: adjunto.nombre, tipo: adjunto.tipo },
          // Sin mensaje propio, el archivo va solo.
          texto === textoDeAdjunto(adjunto.nombre) ? undefined : texto,
          credenciales
        )
      : await enviarTexto(socio.telefono, texto, credenciales);
    if (!r.ok) {
      console.error("WhatsApp: no se pudo enviar la respuesta del chat:", r.error);
      return { entrega: "FALLIDA" };
    }
    return { metaId: r.id, entrega: null };
  } catch (e) {
    console.error("WhatsApp: error al enviar la respuesta del chat:", e instanceof Error ? e.message : "error");
    return { entrega: "FALLIDA" };
  }
}

/**
 * El socio volvió a escribir por WhatsApp: se abrió otra ventana de 24 h. Lo que la directiva le escribió en la última
 * semana y no salió por haber pasado el plazo se le manda ahora, en orden. Nunca lanza.
 */
export async function reenviarLoQueNoLlego(socioId: string) {
  try {
    const pendientes = await db.query.mensajesSocio.findMany({
      where: and(eq(mensajesSocio.socioId, socioId), eq(mensajesSocio.entrega, "FUERA_DE_VENTANA"), gt(mensajesSocio.createdAt, new Date(Date.now() - 7 * 24 * 60 * 60_000))),
      orderBy: [asc(mensajesSocio.createdAt)],
      limit: 10,
      columns: { id: true, contenido: true, adjuntoClave: true, adjuntoNombre: true, adjuntoTipo: true, adjuntoTamano: true },
    });
    for (const m of pendientes) {
      const r = await entregarPorWhatsappSiCorresponde(socioId, m.contenido, adjuntoDeFila(m));
      if (r.entrega) break;
      await db.update(mensajesSocio).set({ entrega: null, metaId: r.metaId ?? null }).where(eq(mensajesSocio.id, m.id));
    }
  } catch (e) {
    console.error("WhatsApp: no se pudo reenviar lo pendiente:", e instanceof Error ? e.message : "error");
  }
}
