import type { Metadata, Viewport } from "next";

import { DemoSection } from "@/components/landing/demo-section";
import { FaqSection } from "@/components/landing/faq-section";
import { FlowSection } from "@/components/landing/flow-section";
import { fuenteMarca } from "@/components/landing/fuente";
import { Hero } from "@/components/landing/hero";
import { PageEffects } from "@/components/landing/page-effects";
import { PanelSection } from "@/components/landing/panel-section";
import { PricingSection } from "@/components/landing/pricing-section";
import { SiiSection } from "@/components/landing/sii-section";
import { SiteFooter } from "@/components/landing/site-footer";
import { SociosProvider } from "@/components/landing/socios-context";
import { StartSection } from "@/components/landing/start-section";
import { StickyHeader } from "@/components/landing/sticky-header";
import { SyncSection } from "@/components/landing/sync-section";
import { TrustSection } from "@/components/landing/trust-section";
import { WhatsAppSection } from "@/components/landing/whatsapp-section";
import { JSON_LD } from "@/components/landing/datos/content";
import "@/components/landing/devices.css";
import "@/components/landing/landing.css";

// El título y la descripción son los del layout (los mismos de siempre); aquí va lo propio de la portada.
const title = "Sistema para APR y SSR (agua potable rural) | Facilapr";
const description =
  "Sistema y software para comités de agua potable rural (APR/SSR) en Chile: lecturas, boletas, pagos y cortes, y la cuenta en línea de cada socio. Desde 0,7 UF al mes.";

export const metadata: Metadata = {
  robots: { index: true, follow: true, "max-image-preview": "large" },
  alternates: { canonical: "/", languages: { "es-CL": "/" } },
  openGraph: {
    type: "website",
    locale: "es_CL",
    siteName: "Facilapr",
    url: "/",
    title,
    description,
    images: [{ url: "/og.png", width: 1200, height: 630 }],
  },
  other: { "geo.region": "CL" },
};

export const viewport: Viewport = { themeColor: "#3b1fe0" };

export default function Home() {
  return (
    <div className={`landing ${fuenteMarca.variable}`}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      <StickyHeader />
      <Hero />
      <SociosProvider>
        <main>
          <FlowSection />
          <SiiSection />
          <SyncSection />
          <PanelSection />
          <WhatsAppSection />
          <StartSection />
          <PricingSection />
          <TrustSection />
          <FaqSection />
          <DemoSection />
        </main>
      </SociosProvider>
      <SiteFooter />
      <PageEffects />
    </div>
  );
}
