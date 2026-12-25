import { Plus_Jakarta_Sans } from "next/font/google";
import { CreditCard, Droplets, FileText, MessageCircle, Phone, ReceiptText } from "lucide-react";
import type { ComitePortal } from "@/lib/comite-portal";
import { iniciales } from "@/lib/formato";

const fuente = Plus_Jakarta_Sans({ subsets: ["latin"] });
const DEGRADADO = "bg-[linear-gradient(90deg,#22078F_0%,#3A0CE3_38%,#2B5BF5_78%,#3B82F6_100%)]";

/** Marco de las pantallas de acceso del socio: el formulario a la izquierda, con la marca de su comité, y lo que tendrá a la derecha. */
export function MarcoAcceso({ comite, slug, children }: { comite: ComitePortal; slug: string; children: React.ReactNode }) {
  const { corto, logo, contacto, pagoEnLinea } = comite;
  const Contacto = contacto?.whatsapp ? MessageCircle : Phone;
  const ventajas = [
    pagoEnLinea ? { i: CreditCard, t: "Paga tu boleta" } : { i: ReceiptText, t: "Mira cuánto debes" },
    { i: Droplets, t: "Revisa tu consumo" },
    { i: FileText, t: "Descarga tus boletas" },
  ];

  return (
    <div className={`${fuente.className} grid min-h-dvh grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)] bg-white text-[#1f1d33] max-[960px]:grid-cols-1`}>
      <main className="flex flex-col px-[clamp(20px,5vw,64px)] py-7">
        <header className="flex items-center gap-3">
          <span className="grid size-11 flex-none place-items-center overflow-hidden rounded-xl bg-white ring-1 ring-[#ebe9f5]">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt={`Logo de ${corto}`} className="size-full object-contain p-1" />
            ) : (
              <span aria-hidden className="grid size-full place-items-center bg-[#f1eefe] text-[14px] font-bold text-[#3A0CE3]">
                {iniciales(corto)}
              </span>
            )}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[15px] leading-tight font-bold">{corto}</span>
            <span className="block text-[12.5px] text-[#8f8bab]">Portal del socio</span>
          </span>
        </header>

        <div className="m-auto w-full max-w-[420px] py-12">{children}</div>

        <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[13px] text-[#8f8bab]">
          <span className="min-w-0 truncate">
            facilapr.cl/<b className="font-semibold text-[#6f6b8f]">{slug}</b>/cuenta
          </span>
          {contacto ? (
            <a
              href={contacto.href}
              {...(contacto.whatsapp ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className="-mr-2 inline-flex h-8 items-center gap-1.5 rounded-lg px-2 font-semibold text-[#6f6b8f] transition-colors hover:bg-[#f5f3fe] hover:text-[#3A0CE3]"
            >
              <Contacto className="size-4" />
              {contacto.whatsapp ? "Escribir al comité" : "Llamar al comité"}
            </a>
          ) : null}
        </footer>
      </main>

      <aside className="relative hidden overflow-hidden bg-[#f4f2fe] min-[961px]:flex">
        <div aria-hidden className={`absolute -top-24 -right-24 size-[420px] rounded-full opacity-10 blur-2xl ${DEGRADADO}`} />
        <div className="relative m-auto w-full max-w-[400px] px-8 py-12">
          <h2 className="text-[22px] leading-snug font-bold tracking-[-0.02em]">Tu cuenta de agua, en línea.</h2>
          <ul className="mt-5 grid gap-2.5">
            {ventajas.map(({ i: I, t }) => (
              <li key={t} className="flex items-center gap-3 text-[14.5px] font-medium text-[#3b3760]">
                <span className="grid size-8 place-items-center rounded-[10px] bg-white text-[#3A0CE3] shadow-[0_1px_2px_rgb(29_15_134/0.06)]">
                  <I className="size-4" />
                </span>
                {t}
              </li>
            ))}
          </ul>
          <Vistazo pagoEnLinea={pagoEnLinea} />
        </div>
      </aside>
    </div>
  );
}

/** Cómo se ve la cuenta por dentro: un dibujo con cifras de ejemplo, no datos de nadie. */
function Vistazo({ pagoEnLinea }: { pagoEnLinea: boolean }) {
  const barras = [58, 64, 52, 71, 66, 48];
  return (
    <div aria-hidden className="mt-8 rounded-[22px] bg-white p-5 shadow-[0_24px_50px_-24px_rgb(29_15_134/0.28)] ring-1 ring-[#ebe8fb]">
      <div className="flex items-center justify-between">
        <span className="text-[12.5px] font-semibold text-[#8f8bab]">Saldo a pagar</span>
        <span className="rounded-full bg-[#fff1d6] px-2.5 py-1 text-[12.5px] leading-4 font-semibold text-[#8a5a00]">Vence 15 ene</span>
      </div>
      <p className="mt-1 text-[30px] leading-none font-bold tracking-[-0.02em] tabular-nums">$12.400</p>
      <div className="mt-4 flex h-16 items-end gap-2">
        {barras.map((h, i) => (
          <span key={i} className={`flex-1 rounded-t-md ${i === barras.length - 1 ? "bg-[#3A0CE3]" : "bg-[#e4defd]"}`} style={{ height: `${h}%` }} />
        ))}
      </div>
      <div className="mt-1.5 flex gap-2 text-[10.5px] text-[#a19eba]">
        {["Jul", "Ago", "Sep", "Oct", "Nov", "Dic"].map((m) => (
          <span key={m} className="flex-1 text-center">
            {m}
          </span>
        ))}
      </div>
      <div className={`mt-4 grid h-11 place-items-center rounded-xl text-[14px] font-semibold text-white ${DEGRADADO}`}>{pagoEnLinea ? "Pagar en línea" : "Ver mi boleta"}</div>
    </div>
  );
}
