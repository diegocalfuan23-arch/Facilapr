import type { Plan } from "@/lib/planes";

/** Lo que cuesta recargar mensajes automáticos de WhatsApp: precio neto por mensaje según el tipo, y el descuento según el plan. */
export const PRECIO_MENSAJE = { UTILIDAD: 30, MARKETING: 110 } as const;
export const DESCUENTO_PLAN: Record<Plan, number> = { BASICO: 0, ESTANDAR: 0.1, PREMIUM: 0.2 };
export const IVA = 0.19;
export const RECARGA_MAXIMA = 20_000;

/** El total en CLP con IVA; 0 si es cortesía. */
export function totalRecarga(plan: Plan, categoria: keyof typeof PRECIO_MENSAJE, cantidad: number, cobro: "COMITE" | "CORTESIA") {
  if (cobro === "CORTESIA") return 0;
  const neto = PRECIO_MENSAJE[categoria] * (1 - (DESCUENTO_PLAN[plan] ?? 0)) * cantidad;
  return Math.round(neto * (1 + IVA));
}
