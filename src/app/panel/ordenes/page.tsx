import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { socios } from "@/lib/db/schema";
import { requireApr } from "@/lib/apr-session";
import { consultarOrdenes } from "@/app/panel/ordenes/actions";
import { OrdenesTecnico } from "@/components/panel/ordenes-tecnico";
import { ConsultasProvider } from "@/components/panel/consultas-provider";

export const metadata: Metadata = {
  title: "Órdenes",
};

/** Las órdenes de terreno, para el operador y para la directiva cuando sale ella. */
export default async function OrdenesPage() {
  const { apr } = await requireApr();

  const inicial = await consultarOrdenes();
  const padron = await db.query.socios.findMany({
    where: eq(socios.aprId, apr.id),
    orderBy: [asc(socios.nombre)],
    columns: { id: true, nombre: true, rut: true, numeroCliente: true, tipo: true },
  });

  return (
    <ConsultasProvider>
      <OrdenesTecnico inicial={inicial} socios={padron} />
    </ConsultasProvider>
  );
}
