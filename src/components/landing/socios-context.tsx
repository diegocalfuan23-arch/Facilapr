"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

/** Cantidad de socios elegida en la calculadora; el formulario de demo la usa como valor inicial. */
const SociosContext = createContext<{ socios: number; setSocios: (n: number) => void } | null>(null);

export function SociosProvider({ children }: { children: ReactNode }) {
  const [socios, setSocios] = useState(150);
  return <SociosContext.Provider value={{ socios, setSocios }}>{children}</SociosContext.Provider>;
}

export function useSocios() {
  const ctx = useContext(SociosContext);
  if (!ctx) throw new Error("useSocios debe usarse dentro de <SociosProvider>");
  return ctx;
}

export const formatSocios = (n: number) => (n >= 1500 ? "1.500+" : n.toLocaleString("es-CL"));
