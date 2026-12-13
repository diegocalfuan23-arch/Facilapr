import { Badge } from "@/components/landing/ui/badge";
import { Button } from "@/components/landing/ui/button";
import { Separator } from "@/components/landing/ui/separator";
import { REGIONS, WHATSAPP_URL } from "@/components/landing/datos/content";
import { WhatsAppIcon } from "./icons";
import { Logo } from "./site-nav";

const COLUMNS = [
  {
    title: "Producto",
    links: [
      { href: "#producto", label: "Panel del comité" },
      { href: "#whatsapp", label: "Agente de IA en WhatsApp" },
      { href: "#precios", label: "Precios" },
      { href: "#preguntas", label: "Preguntas frecuentes" },
      { href: "#demo", label: "Pedir una demo" },
    ],
  },
  {
    title: "Para socios",
    links: [
      { href: "/socios", label: "Soy socio: mira tu cuenta" },
      { href: "/socios", label: "Busca tu comité" },
      { href: "/socios", label: "Envía tu comprobante de pago" },
      { href: "/ayuda", label: "Centro de ayuda" },
    ],
  },
  {
    title: "Recursos",
    links: [
      { href: "/ayuda/como-calcular-tarifa-agua-apr", label: "Cómo calcular la tarifa" },
      { href: "/ayuda/cortes-por-morosidad-apr", label: "Cortes por morosidad" },
      { href: "/planilla-cobro-agua-potable-rural", label: "Planilla gratis en Excel" },
      { href: "/terminos", label: "Términos de uso" },
      { href: "/privacidad", label: "Privacidad" },
    ],
  },
];

const CONTACT = [
  { href: "tel:+56942506724", label: "Teléfono +56 9 4250 6724" },
  { href: WHATSAPP_URL, label: "WhatsApp +56 9 4250 6724" },
  { href: "mailto:contacto@facilapr.cl", label: "contacto@facilapr.cl" },
  { href: "https://www.instagram.com/facilapr2026", label: "Instagram @facilapr2026" },
];

const LINK = "no-underline transition-colors hover:text-white";

export function SiteFooter() {
  return (
    <>
      <footer
        id="socio"
        aria-label="Pie de página"
        className="relative overflow-hidden bg-[#120a52] pt-[clamp(56px,7vw,88px)] text-[15px] text-[#cfc8ff]"
      >
        <div className="wrap">
          <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] gap-10 max-[900px]:grid-cols-2 max-[480px]:grid-cols-1">
            <div className="max-[900px]:col-span-full">
              <Logo className="text-white" />
              <p className="mt-4 max-w-[26em] leading-[1.6]">
                Tech Provider oficial de Meta para WhatsApp. Software para comités y cooperativas de agua potable rural
                (APR) y servicios sanitarios rurales (SSR) de Chile. Hecho en Temuco, La Araucanía.
              </p>
              <div className="mt-[22px] grid gap-2">
                {CONTACT.map((c) => (
                  <a key={c.label} href={c.href} className="hover:text-mint font-semibold text-white no-underline">
                    {c.label}
                  </a>
                ))}
              </div>
            </div>
            {COLUMNS.map((col) => (
              <div key={col.title}>
                <h4 className="mb-3.5 text-[15px] text-white">{col.title}</h4>
                <ul className="grid gap-2.5">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      <a href={l.href} className={LINK}>
                        {l.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-10">
            <h4 className="mb-3 text-[15px] text-white">Software APR por región</h4>
            <ul className="flex flex-wrap gap-2">
              {REGIONS.map((r) => (
                <li key={r}>
                  <Badge
                    asChild
                    variant="outline"
                    className="hover:border-mint rounded-full border-white/16 px-3 py-1.5 text-[13.5px] font-normal text-[#cfc8ff] no-underline transition-colors hover:text-white"
                  >
                    <a href="#">{r}</a>
                  </Badge>
                </li>
              ))}
            </ul>
          </div>

          <Separator className="mt-12 bg-white/12" />
          <p className="pt-7 text-[14.5px] leading-[1.7] text-[#bdb5f0]">
            <b className="font-semibold text-[#e6e1ff]">Sistema para APR y SSR:</b> lecturas de medidores desde el
            celular, boletas con cargo fijo y consumo, tarifas residenciales y comerciales, pagos por transferencia con
            comprobante por WhatsApp, en efectivo o en Caja Vecina, caja, compras y rendiciones, cortes por morosidad,
            subsidios, inventario, activos fijos, órdenes de trabajo, remuneraciones del personal y un agente de IA que
            atiende a los socios por WhatsApp. Para comités de agua potable rural de todo Chile, de Arica a Magallanes.
          </p>
          <Separator className="mt-7 bg-white/12" />
          <div className="flex flex-wrap justify-between gap-x-6 gap-y-2.5 py-[22px] text-sm text-[#bdb5f0]">
            <span>
              © 2026 Facilapr · DESARROLLO DE SOFTWARES A MEDIDAS SpA · RUT 78.324.975-8 · Vicuña Mackenna 678, oficina
              307, Temuco, Región de La Araucanía, Chile
            </span>
            <span>
              <a href="/terminos" className={LINK}>
                Términos
              </a>{" "}
              ·{" "}
              <a href="/privacidad" className={LINK}>
                Privacidad
              </a>
            </span>
          </div>
        </div>
        <div
          aria-hidden="true"
          className="mb-[-0.12em] text-center text-[clamp(80px,17vw,260px)] leading-[.8] font-extrabold tracking-[-0.06em] text-white/5 select-none"
        >
          facilapr
        </div>
      </footer>
      <Button
        asChild
        variant="whatsapp"
        size="fab"
        className="fixed right-[18px] bottom-[18px] z-30 shadow-[0_12px_30px_-8px_rgb(0_0_0/0.4)]"
      >
        <a href={WHATSAPP_URL} aria-label="Escríbenos por WhatsApp">
          <WhatsAppIcon />
        </a>
      </Button>
    </>
  );
}
