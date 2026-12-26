import type { Metadata } from "next";
import { BoletasSocio } from "@/components/socio/boletas-socio";
import { filasDeBoletas } from "@/components/socio/tabla-boletas";
import { pagoEnLineaActivo } from "@/lib/mercadopago-pagos";
import { basePortal } from "@/lib/portal-socio";
import { boletasDelPortal, pagosDelPortal } from "@/lib/portal-socio-datos";
import { requireSocio } from "@/lib/socio-session";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ pago?: string }>;
};

const AVISOS_PAGO: Record<string, { texto: string; tono: string }> = {
  ok: { texto: "Recibimos tu pago. Puede tardar unos minutos en verse aquí.", tono: "bg-[#e3f9ee] text-[#0b7a46]" },
  pendiente: { texto: "Tu pago está pendiente en Mercado Pago. Cuando se confirme, lo verás aquí.", tono: "bg-[#fff1d6] text-[#8a5a00]" },
  fallo: { texto: "El pago no se completó. No se te cobró nada: puedes intentarlo de nuevo.", tono: "bg-[#fdecef] text-[#b3122e]" },
};

export const metadata: Metadata = { title: "Mis boletas" };

export default async function BoletasSocioPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { pago } = await searchParams;
  const aviso = pago ? AVISOS_PAGO[pago] : undefined;
  const { socio } = await requireSocio(slug);
  const [base, { cuentas, lista }, pagoEnLinea] = await Promise.all([basePortal(slug), boletasDelPortal(socio), pagoEnLineaActivo(socio.apr)]);
  const pagos = await pagosDelPortal(lista);

  return (
    <BoletasSocio boletas={filasDeBoletas(lista, pagos, cuentas.length > 1)} base={base} pagarEn={pagoEnLinea ? slug : null}>
      {aviso && (
        <p role="status" className={`mb-4 rounded-[14px] px-5 py-3.5 text-[13.5px] font-medium ${aviso.tono}`}>
          {aviso.texto}
        </p>
      )}
    </BoletasSocio>
  );
}
