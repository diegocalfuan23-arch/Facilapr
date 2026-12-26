import { after } from "next/server";

/**
 * Pasó algo que alguien del comité puede haber pedido por correo: se manda enseguida, después de responder. Nunca
 * interrumpe lo que se estaba haciendo; si falla, lo recoge el reloj de cada hora.
 */
export function avisarAhora(de: { aprId: string } | { socioId: string }) {
  try {
    after(async () => {
      try {
        const { mandarAvisosPorCorreo } = await import("@/lib/avisos-correo");
        await mandarAvisosPorCorreo(de);
      } catch (e) {
        console.error("[avisos por correo]", e instanceof Error ? e.message.split("\n")[0] : "error");
      }
    });
  } catch {
    // Fuera de una petición no hay «después»: queda para el reloj.
  }
}
