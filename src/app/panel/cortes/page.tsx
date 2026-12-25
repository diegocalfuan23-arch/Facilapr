import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { socios } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { acuerdosActivosPorSocio, cortadosActuales, deudaDeSocios, morososParaCorte, ordenesDelComite, ultimosAvisos } from "@/lib/ordenes-datos";
import { acuerdosDelComite, sociosParaRepactar } from "@/lib/repactaciones-datos";
import { puede, type Plan } from "@/lib/planes";
import { listarInsumos } from "@/lib/inventario";
import { operadoresDelComite } from "@/lib/rutas";
import { asignacionDisponible } from "@/lib/asignacion-ordenes";
import { CortesPanel } from "@/components/panel/cortes-panel";
import { envioAutomaticoActivo } from "@/lib/whatsapp-api";
import { plantillaAvisoCorteActiva } from "@/lib/whatsapp-plantillas-activas";

export const metadata: Metadata = {
  title: "Órdenes",
};

/** El instante actual, fuera del render para que el lint de pureza no lo confunda con un cálculo de pantalla. */
const ahoraMs = () => Date.now();

export default async function CortesPage() {
  const { apr } = await requireAdmin();

  const ordenes = await ordenesDelComite(apr.id);
  const cortados = cortadosActuales(ordenes);

  // No se sugiere cortar a quien ya tiene un corte en curso o ya está cortado.
  const excluir = new Set([
    ...cortados.map((o) => o.socioId),
    ...ordenes
      .filter((o) => o.tipo === "CORTE" && ["SOLICITADA", "EN_TRAMITE", "POR_CONFIRMAR"].includes(o.estado))
      .map((o) => o.socioId),
  ]);

  // Quien cumple su acuerdo de pago (repactación) no se corta: sale de la lista.
  // Quien se atrasó en el acuerdo sí se lista, avisando que tiene uno.
  const acuerdos = await acuerdosActivosPorSocio(apr.id);
  const alDia = [...acuerdos].filter(([, atraso]) => atraso === 0).map(([socioId]) => socioId);
  const atrasados = new Map([...acuerdos].filter(([, atraso]) => atraso > 0));
  const avisos = await ultimosAvisos(apr.id);
  const morosos = await morososParaCorte(apr.id, apr.diasGraciaCorte, new Set([...excluir, ...alDia]), atrasados, avisos, apr.boletasParaCorte);

  // Lo que debe hoy cada arranque con órdenes: un cortado que ya pagó queda «por reponer».
  const deudas = await deudaDeSocios([...new Set(ordenes.map((o) => o.socioId))]);

  const repactaciones = await acuerdosDelComite(apr.id);
  const sociosConDeuda = await sociosParaRepactar(apr.id);

  // Una reparación aprobada puede convertirse en labor (con fecha, responsable y materiales) desde el plan que incluye Labores.
  const conLabores = puede(apr.plan as Plan, "inventario");
  const [insumos, operadores, asignable] = await Promise.all([conLabores ? listarInsumos(apr.id) : [], operadoresDelComite(apr.id), asignacionDisponible()]);

  const arranques = await db.query.socios.findMany({
    where: eq(socios.aprId, apr.id),
    orderBy: [asc(socios.nombre)],
    columns: { id: true, nombre: true, rut: true, numeroCliente: true, tipo: true, lat: true, lng: true },
  });
  const padron = arranques.map(({ id, nombre, rut, numeroCliente, tipo }) => ({ id, nombre, rut, numeroCliente, tipo }));
  const ubicaciones = Object.fromEntries(arranques.flatMap((a) => (a.lat !== null && a.lng !== null ? [[a.id, { lat: a.lat, lng: a.lng }]] : [])));

  return (
    <CortesPanel
      ordenes={ordenes}
      cortados={cortados}
      deudas={deudas}
      ubicaciones={ubicaciones}
      ahora={ahoraMs()}
      morosos={morosos}
      conLabores={conLabores}
      insumos={insumos}
      responsables={operadores.map((o) => o.nombre)}
      operadores={asignable ? operadores : []}
      repactaciones={repactaciones}
      sociosConDeuda={sociosConDeuda}
      socios={padron}
      envioAutomatico={envioAutomaticoActivo()}
      plantillaAviso={envioAutomaticoActivo() ? await plantillaAvisoCorteActiva() : "aviso_corte_v2"}
      comite={{
        nombre: apr.nombre,
        slug: apr.slug,
        infoPago: apr.infoPago,
        diasAviso: apr.diasAvisoCorte,
        costoReconexion: apr.costoReconexion,
      }}
    />
  );
}
