import type { Metadata } from "next";
import { requireApr } from "@/lib/apr-session";
import { datosModoTerreno } from "@/lib/terreno";
import { LecturaForm } from "@/components/panel/lectura-form";

export const metadata: Metadata = {
  title: "Modo terreno",
};

/**
 * La pantalla de quien sale a terreno: el operador y también la directiva (p. ej. el presidente que toma las lecturas
 * él mismo) con su propia cuenta. Se instala como app y guarda las lecturas sin señal, igual que la del operador.
 */
export default async function TerrenoPage() {
  const { user, apr } = await requireApr();
  return <LecturaForm {...await datosModoTerreno(user, apr)} />;
}
