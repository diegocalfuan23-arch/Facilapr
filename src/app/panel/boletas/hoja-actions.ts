"use server";

import { requireAdmin } from "@/lib/apr-session";
import { hojaDelCobro, type HojaVista } from "@/lib/hoja-vista";
import { reciboDeComite } from "@/lib/recibo";

/** La hoja de una boleta del comité, para verla en el panel. */
export async function hojaDeCobro(boletaId: string, documentoId?: string): Promise<HojaVista | null> {
  const { apr } = await requireAdmin({ secretario: true });
  const cobro = await reciboDeComite(apr.id, boletaId);
  return cobro ? hojaDelCobro(apr.id, cobro, documentoId) : null;
}
