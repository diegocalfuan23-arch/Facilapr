import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, CircleAlert } from "lucide-react";
import { AvisosSocio, type AvisoSocio } from "@/components/socio/avisos-socio";
import { BotonAvisos } from "@/components/socio/boton-avisos";
import { BotonPagarPortal } from "@/components/socio/boton-pagar-portal";
import { ConsumoSocio } from "@/components/socio/consumo-socio";
import { InstalarApp } from "@/components/socio/instalar-app";
import { BORDE, CabeceraTarjeta, clp, Dato, diaMes, Encabezado, Pastilla, SinDatos, TARJETA, TENUE } from "@/components/socio/piezas";
import { debeDe, filasDeBoletas, TablaBoletas } from "@/components/socio/tabla-boletas";
import { buttonVariants } from "@/components/ui/button";
import { formatearPeriodo } from "@/lib/boletas";
import { listarComunicados } from "@/lib/comunicados";
import { pagoEnLineaActivo } from "@/lib/mercadopago-pagos";
import { cortadosActuales, ordenesDeSocios } from "@/lib/ordenes-datos";
import { textoMedioPago } from "@/lib/pagos";
import { basePortal } from "@/lib/portal-socio";
import { boletasDelPortal, pagosDelPortal } from "@/lib/portal-socio-datos";
import { requireSocio } from "@/lib/socio-session";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }> };

export const metadata: Metadata = { title: "Mi cuenta" };

const DIA = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago" });
/** El instante actual. La página se arma en el servidor en cada visita, así que leer el reloj aquí es lo correcto. */
const instante = () => Date.now();
const mesDe = (periodo: string) => formatearPeriodo(periodo).split(" ")[0];

export default async function ResumenSocioPage({ params }: Props) {
  const { slug } = await params;
  const { socio } = await requireSocio(slug);
  const base = await basePortal(slug);
  const [{ cuentas, lista }, comunicados, pagoEnLinea] = await Promise.all([
    boletasDelPortal(socio),
    listarComunicados(socio.aprId, 10, 45),
    pagoEnLineaActivo(socio.apr),
  ]);
  const [ordenesSocio, pagos] = await Promise.all([ordenesDeSocios(cuentas.map((c) => c.id)), pagosDelPortal(lista)]);
  const cortados = cortadosActuales(ordenesSocio);

  const ahora = instante();
  const hoy = DIA.format(ahora);
  const anio = hoy.slice(0, 4);
  const variasCuentas = cuentas.length > 1;

  // Lo que debe: todas sus boletas impagas. La que se paga primero es la que vence primero.
  const porPagar = lista.filter((b) => debeDe(b) > 0).sort((a, b) => a.fechaVencimiento.getTime() - b.fechaVencimiento.getTime());
  const deuda = porPagar.reduce((s, b) => s + debeDe(b), 0);
  const primera = porPagar[0];
  const vencida = primera ? DIA.format(primera.fechaVencimiento) < hoy : false;

  const pagosAnio = pagos.filter((p) => DIA.format(p.fecha).startsWith(anio));
  const ultimoPago = pagos[0];
  const vigentes = lista.filter((b) => b.estado !== "ANULADA");
  const ultima = vigentes[0];

  // El consumo de los últimos 8 meses con lectura, sumando sus arranques.
  const porPeriodo = new Map<string, { m3: number; monto: number }>();
  for (const b of vigentes) {
    if (b.consumoM3 === null) continue;
    const v = porPeriodo.get(b.periodo) ?? { m3: 0, monto: 0 };
    porPeriodo.set(b.periodo, { m3: v.m3 + b.consumoM3, monto: v.monto + b.montoTotal });
  }
  const meses = [...porPeriodo]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-8)
    .map(([periodo, v]) => ({ periodo, mes: mesDe(periodo), corto: mesDe(periodo).slice(0, 3), ...v }));

  const avisos: AvisoSocio[] = comunicados.map((c) => {
    const [dia, mes] = diaMes(c.createdAt).split(" ");
    return { id: c.id, titulo: c.titulo, mensaje: c.mensaje, dia, mes, nuevo: ahora - c.createdAt.getTime() < 3 * 86_400_000 };
  });

  const nombre = socio.nombre.trim().split(/\s+/)[0] ?? socio.nombre;
  const arranque = variasCuentas ? `${cuentas.length} arranques` : socio.numeroCliente ? `Arranque N° ${socio.numeroCliente}` : null;

  return (
    <>
      <Encabezado titulo={`Hola, ${nombre.charAt(0).toUpperCase()}${nombre.slice(1).toLowerCase()}`} sub={arranque}>
        <BotonAvisos href="#avisos" nuevos={avisos.filter((a) => a.nuevo).length} className="max-lg:hidden" />
      </Encabezado>

      <InstalarApp />

      {cortados.length > 0 && (
        <p className="mb-4 flex gap-2.5 rounded-[14px] border border-[#f6cfd6] bg-[#fdecef] px-5 py-3.5 text-[13.5px] text-[#b3122e]">
          <CircleAlert className="mt-0.5 size-4 flex-none" />
          <span>
            <b className="font-semibold">{cortados.length === 1 ? "Tu servicio está cortado." : "Tienes servicios cortados."}</b>{" "}
            <Link href={`${base}/solicitudes`} className="font-semibold text-inherit underline underline-offset-4">
              Pide que lo repongan
            </Link>
          </span>
        </p>
      )}

      {/* Estado de cuenta */}
      <section data-tour="soc-saldo" className={cn(TARJETA, "grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,3fr)]")}>
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6 lg:flex-col lg:items-start lg:justify-start xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className={cn("text-[13px] font-medium", TENUE)}>Saldo a pagar</p>
            <p className="mt-1 text-[36px] leading-none font-bold tracking-[-0.03em] tabular-nums">{clp(deuda)}</p>
            <Pastilla tono={!primera ? "success" : vencida ? "danger" : "warning"} className="mt-3">
              {!primera ? "Al día" : `${vencida ? "Venció" : "Vence"} el ${diaMes(primera.fechaVencimiento)}`}
            </Pastilla>
          </div>
          {primera && pagoEnLinea ? (
            // En línea se paga de a una boleta: el botón dice lo que se va a pagar, no toda la deuda.
            <BotonPagarPortal slug={slug} boletaId={primera.id} monto={porPagar.length > 1 ? `${mesDe(primera.periodo).toLowerCase()} · ${clp(debeDe(primera))}` : clp(deuda)} />
          ) : (
            <Link href={`${base}/boletas`} className={cn(buttonVariants({ variant: "outline" }), "h-10 rounded-lg px-4 font-semibold no-underline", BORDE)}>
              Ver boletas
            </Link>
          )}
        </div>
        <div className={cn("grid grid-cols-3 border-t lg:border-t-0 lg:border-l", BORDE)}>
          <Dato titulo="Última boleta" valor={ultima ? clp(ultima.montoTotal) : "—"} sub={ultima ? formatearPeriodo(ultima.periodo) : "Sin boletas"} />
          <Dato titulo="Último pago" valor={ultimoPago ? clp(ultimoPago.monto) : "—"} sub={ultimoPago ? `${diaMes(ultimoPago.fecha)} · ${textoMedioPago(ultimoPago.medio)}` : "Sin pagos"} />
          <Dato titulo={`Pagado ${anio}`} valor={clp(pagosAnio.reduce((s, p) => s + p.monto, 0))} sub={`${pagosAnio.length} ${pagosAnio.length === 1 ? "pago" : "pagos"}`} />
        </div>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <ConsumoSocio meses={meses} />
        <AvisosSocio avisos={avisos} base={base} />
      </div>

      <section data-tour="soc-boletas" className={cn(TARJETA, "mt-4")}>
        <CabeceraTarjeta titulo="Últimas boletas">
          <Link href={`${base}/boletas`} className="-mr-2 flex h-8 items-center gap-1 rounded-lg px-2 text-[13px] font-semibold text-primary no-underline outline-none hover:bg-[#f6f5fe] focus-visible:bg-[#f6f5fe]">
            Ver todas
            <ChevronRight className="size-4" />
          </Link>
        </CabeceraTarjeta>
        {vigentes.length > 0 ? <TablaBoletas lista={filasDeBoletas(vigentes.slice(0, 4), pagos, variasCuentas)} base={base} pagarEn={pagoEnLinea ? slug : null} /> : <SinDatos>Todavía no tienes boletas.</SinDatos>}
      </section>
    </>
  );
}
