"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { socioFacturas, socios } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { datosSocios } from "@/lib/socios-datos";
import { fichaSocio, type FichaSocio } from "@/lib/ficha-socio";
import type { SocioFila } from "@/components/panel/socios-tabla";

/** Las cuentas de la pantalla de Socios, para que la vuelva a pedir sin recargar la página (la usa TanStack Query). */
export async function consultarSocios(): Promise<SocioFila[]> {
  const { apr } = await requireAdmin();
  return datosSocios(apr);
}

/** La ficha de una persona del comité. Null si no es de él. */
export async function consultarFicha(socioId: string): Promise<FichaSocio | null> {
  const { apr } = await requireAdmin();
  return fichaSocio(apr.id, socioId);
}

/** Los datos de factura de un socio del comité, o null si no tiene. */
export async function consultarFactura(socioId: string): Promise<{ razonSocial: string; rut: string; giro: string | null; correo: string } | null> {
  const { apr } = await requireAdmin();
  try {
    const [fila] = await db
      .select({ razonSocial: socioFacturas.razonSocial, rut: socioFacturas.rut, giro: socioFacturas.giro, correo: socioFacturas.correo })
      .from(socioFacturas)
      .innerJoin(socios, eq(socioFacturas.socioId, socios.id))
      .where(and(eq(socios.id, socioId), eq(socios.aprId, apr.id)));
    return fila ?? null;
  } catch (error) {
    console.error("Socios: no se leyeron los datos de factura:", error);
    return null;
  }
}
