import { Plus_Jakarta_Sans } from "next/font/google";
import { inArray, max, sql } from "drizzle-orm";
import { BotonAvisos } from "@/components/socio/boton-avisos";
import { ChatComite } from "@/components/socio/chat-comite";
import { LogoComite } from "@/components/socio/logo-comite";
import { PortalNav } from "@/components/socio/portal-nav";
import { BORDE, SUAVE } from "@/components/socio/piezas";
import { SignOutSocioButton } from "@/components/socio/sign-out-button";
import { listarComunicados } from "@/lib/comunicados";
import { db } from "@/lib/db";
import { ordenes } from "@/lib/db/schema";
import { iniciales } from "@/lib/formato";
import { puede, type Plan } from "@/lib/planes";
import { basePortal } from "@/lib/portal-socio";
import { cuentasDelSocio, requireSocio } from "@/lib/socio-session";
import { cn } from "@/lib/utils";

const fuente = Plus_Jakarta_Sans({ subsets: ["latin"] });

/** Cuántas órdenes tiene en curso (el número del menú) y cuándo cambió algo por última vez en ellas. */
async function resumenOrdenes(ids: string[]) {
  try {
    const [f] = await db
      .select({ abiertas: sql<number>`count(*) filter (where ${ordenes.estado} in ('SOLICITADA', 'EN_TRAMITE', 'POR_CONFIRMAR'))::int`, ultima: max(ordenes.updatedAt) })
      .from(ordenes)
      .where(inArray(ordenes.socioId, ids));
    return { abiertas: f?.abiertas ?? 0, novedad: f?.ultima?.toISOString() ?? null };
  } catch {
    // Sin número en el menú.
    return { abiertas: 0, novedad: null };
  }
}

/**
 * Marco del portal del socio: menú a la izquierda en escritorio; en el celular, encabezado arriba y barra de pestañas
 * abajo; y el botón del chat si el plan lo incluye. Cada pantalla (inicio, boletas, pagos, órdenes) solo pone su contenido.
 */
export default async function PortalSocioLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { socio } = await requireSocio(slug);
  const [base, cuentas] = await Promise.all([basePortal(slug), cuentasDelSocio(socio)]);
  const [{ abiertas, novedad }, comunicados] = await Promise.all([resumenOrdenes(cuentas.map((c) => c.id)), listarComunicados(socio.aprId, 10, 3)]);

  const { nombre, logoUrl } = socio.apr;
  const numero = cuentas.length > 1 ? `${cuentas.length} arranques` : socio.numeroCliente ? `Arranque N° ${socio.numeroCliente}` : "Socio";
  const comite = (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[14px] leading-tight font-bold lg:text-[14.5px]">{nombre}</span>
      <span className={cn("block text-[11.5px] lg:text-[12px]", SUAVE)}>Portal del socio</span>
    </span>
  );

  return (
    <div className="min-h-dvh bg-[#f6f6f9] text-[#17152b] antialiased">
      {/* La tipografía del portal, también en los diálogos, que se dibujan fuera de él. */}
      <style>{`html:root{--font-sans:${fuente.style.fontFamily},system-ui,sans-serif}`}</style>

      <aside className={cn("fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r bg-white lg:flex", BORDE)}>
        <div className="flex h-[72px] flex-none items-center gap-3 px-5">
          <LogoComite nombre={nombre} logo={logoUrl} className="size-10" />
          {comite}
        </div>
        <PortalNav base={base} novedad={novedad} abiertas={abiertas} />
        <div className={cn("mt-auto border-t p-3", BORDE)}>
          <div className="flex items-center gap-3 rounded-lg px-2 py-1.5">
            <span aria-hidden className="grid size-9 flex-none place-items-center rounded-full bg-[#f0eef7] text-[12px] font-bold text-[#55526f]">
              {iniciales(socio.nombre)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{socio.nombre}</span>
              <span className={cn("block truncate text-[11.5px]", SUAVE)}>{numero}</span>
            </span>
            <SignOutSocioButton base={base} />
          </div>
        </div>
      </aside>

      <header className={cn("sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-white/95 px-4 backdrop-blur lg:hidden", BORDE)}>
        <LogoComite nombre={nombre} logo={logoUrl} className="size-9" />
        {comite}
        <BotonAvisos href={`${base}#avisos`} nuevos={comunicados.length} />
        <SignOutSocioButton base={base} />
      </header>

      <main className="px-4 pt-5 pb-28 sm:px-6 lg:ml-[248px] lg:px-10 lg:pt-8 lg:pb-20">
        <div className="mx-auto max-w-[1120px]">{children}</div>
      </main>

      <PortalNav base={base} variante="inferior" novedad={novedad} abiertas={abiertas} />

      {/* El portal existe en todos los planes; el chat (y la IA dentro de él) es desde el Estándar. */}
      {puede(socio.apr.plan as Plan, "chat") && <ChatComite socioId={socio.id} slug={slug} nombreApr={nombre} logo={logoUrl} />}
    </div>
  );
}
