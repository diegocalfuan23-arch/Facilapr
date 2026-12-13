import type { Metadata } from "next";
import { requireFinanzas } from "@/lib/apr-session";
import { PagosTabla } from "@/components/panel/pagos-tabla";
import { MercadoPagoCard } from "@/components/panel/mercadopago-card";
import { ConsultasProvider } from "@/components/panel/consultas-provider";
import { estadoConexion, modoMp, mpConfigurado } from "@/lib/mercadopago";
import { envioAutomaticoActivo } from "@/lib/whatsapp-api";
import { datosPagos } from "@/lib/pagos-datos";
import { transferenciasPorRevisar } from "@/lib/transferencias-datos";
import { TransferenciasPorRevisar } from "@/components/panel/transferencias-por-revisar";

export const metadata: Metadata = {
  title: "Pagos",
};

export default async function PagosPage({ searchParams }: { searchParams: Promise<{ mp?: string; detalle?: string; registrar?: string }> }) {
  const { user, apr } = await requireFinanzas({ lectura: true, secretario: true });
  const { mp, detalle, registrar } = await searchParams;
  const conexionMp = apr.mercadoPagoHabilitado ? await estadoConexion(apr.id) : null;
  const datos = await datosPagos(apr);
  const porRevisar = await transferenciasPorRevisar(apr.id);

  return (
    <ConsultasProvider>
      <TransferenciasPorRevisar filas={porRevisar} puedeRevisar={user.rol !== "REVISOR"} />
      <PagosTabla
        datos={datos}
        registrarDe={registrar?.slice(0, 64) || null}
        costoReconexion={apr.costoReconexion || null}
        comite={{
          nombre: apr.nombre,
          slug: apr.slug,
          infoPago: apr.infoPago,
          comprobanteAutomatico: envioAutomaticoActivo() && apr.whatsappComprobanteAuto,
        }}
        mpConectado={Boolean(conexionMp)}
        mpHabilitado={apr.mercadoPagoHabilitado}
        mpModo={modoMp()}
        estadoMp={apr.mercadoPagoHabilitado ? <MercadoPagoCard configurado={mpConfigurado()} aviso={mp} detalle={detalle} /> : null}
      />
    </ConsultasProvider>
  );
}
