import type { Metadata } from "next";
import { requireAdmin } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { sociosConAnterior } from "@/lib/terreno";
import { laboresPorRuta, operadoresDelComite, ordenesPorSocio, rutasDelComite } from "@/lib/rutas";
import { listarLabores } from "@/lib/labores";
import { listarInsumos } from "@/lib/inventario";
import { RutasPagina } from "@/components/panel/rutas-pagina";
import type { EstadoLabor } from "@/lib/labores-comun";
import { ConsultasProvider } from "@/components/panel/consultas-provider";

export const metadata: Metadata = {
  title: "Rutas",
};

export default async function RutasPage() {
  const { user, apr } = await requireAdmin({ operador: true });
  // Las labores usan el inventario: van con el mismo plan.
  const conLabores = puede(apr.plan as Plan, "inventario");
  const [{ listaSocios }, rutas, operadores, labores, insumos, porRuta, ordenes] = await Promise.all([
    sociosConAnterior(apr.id),
    rutasDelComite(apr.id, user.id, "ADMIN", true),
    operadoresDelComite(apr.id),
    conLabores ? listarLabores(apr.id) : Promise.resolve([]),
    conLabores ? listarInsumos(apr.id) : Promise.resolve([]),
    conLabores ? laboresPorRuta(apr.id) : Promise.resolve({}),
    ordenesPorSocio(apr.id),
  ]);

  return (
    <ConsultasProvider>
      <RutasPagina
        socios={listaSocios.map((s) => ({ id: s.id, nombre: s.nombre, rut: s.rut, numeroCliente: s.numeroCliente, lat: s.lat, lng: s.lng, precision: s.ubicacionPrecision }))}
        rutas={rutas}
        operadores={operadores}
        laboresPorRuta={porRuta}
        ordenesPorSocio={ordenes}
        laboresAsignables={labores.map((l) => ({ id: l.id, numero: l.numero, titulo: l.titulo, tipo: l.tipo, fecha: l.fecha, estado: l.estado as EstadoLabor }))}
        insumos={insumos}
        conLabores={conLabores}
        esDirectiva={user.rol === "ADMIN"}
      />
    </ConsultasProvider>
  );
}
