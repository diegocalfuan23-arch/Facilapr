import type { Metadata } from "next";
import { requireApr } from "@/lib/apr-session";
import { datosTerreno } from "@/lib/terreno";
import { datosLecturas } from "@/lib/lecturas-datos";
import { LecturaForm } from "@/components/panel/lectura-form";
import { LecturasTabla } from "@/components/panel/lecturas-tabla";
import { db } from "@/lib/db";
import { and, eq } from "drizzle-orm";
import { lecturasOmitidas, socios } from "@/lib/db/schema";
import { ConsultasProvider } from "@/components/panel/consultas-provider";

export const metadata: Metadata = {
  title: "Lecturas",
};

export default async function LecturasPage() {
  const { user, apr } = await requireApr({ secretario: true });

  // El operador solo ve la pantalla de cargar lecturas.
  if (user.rol === "OPERADOR") {
    return <LecturaForm {...await datosTerreno(user.id, apr.id, user.rol ?? "OPERADOR")} />;
  }

  // Los arranques que el operador no pudo leer este mes, con su motivo (la tabla puede faltar si aún no se creó).
  const hoy = new Date();
  const periodo = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`;
  const sinLeer = await db
    .select({ id: lecturasOmitidas.id, nombre: socios.nombre, numeroCliente: socios.numeroCliente, motivo: lecturasOmitidas.motivo })
    .from(lecturasOmitidas)
    .innerJoin(socios, eq(socios.id, lecturasOmitidas.socioId))
    .where(and(eq(lecturasOmitidas.aprId, apr.id), eq(lecturasOmitidas.periodo, periodo)))
    .catch(() => []);

  return (
    <ConsultasProvider>
      {sinLeer.length > 0 && (
        <div className="mb-4 rounded-xl border border-[#F6E2C8] bg-[#FFF9F1] p-4">
          <p className="text-sm font-semibold text-[#7A3B00]">
            {sinLeer.length} {sinLeer.length === 1 ? "arranque que el operador no pudo leer" : "arranques que el operador no pudo leer"} este mes
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {sinLeer.map((l) => (
              <li key={l.id}>
                <b className="font-medium">{l.nombre}</b>
                {l.numeroCliente ? ` · N° ${l.numeroCliente}` : ""}
                <span className="text-muted-foreground"> — {l.motivo}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <LecturasTabla datos={await datosLecturas(apr.id)} />
    </ConsultasProvider>
  );
}
