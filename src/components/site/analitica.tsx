"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";

/**
 * Medición solo en las páginas públicas del sitio. El panel, el login y las cuentas de los socios nunca se miden:
 * llevan datos de comités y de socios en la dirección.
 *
 * - `NEXT_PUBLIC_GTM_ID` (Google Tag Manager): si está, es lo que se usa. Las etiquetas (GA4, Google Ads) se configuran en
 *   Tag Manager y se disparan con el evento `pagina_publica`, que solo se envía desde páginas públicas.
 * - `NEXT_PUBLIC_GA_ID` (Google Analytics directo): se usa solo si no hay Tag Manager, para no medir dos veces.
 * Sin ninguno de los dos no hace nada.
 */
const GTM = process.env.NEXT_PUBLIC_GTM_ID;
const GA = process.env.NEXT_PUBLIC_GA_ID;
const PUBLICAS = ["/ayuda", "/beneficios", "/planilla-cobro-agua-potable-rural", "/privacidad", "/terminos"];
const esPublica = (ruta: string) => ruta === "/" || PUBLICAS.some((p) => ruta === p || ruta.startsWith(`${p}/`));

type Ventana = { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void } & Record<string, unknown>;

export function Analitica() {
  const ruta = usePathname();
  const publica = esPublica(ruta);
  // El script se carga la primera vez que se abre una página pública y se queda; fuera de ellas se apaga la medición.
  const [cargar, setCargar] = useState(publica);
  if (publica && !cargar) setCargar(true);

  useEffect(() => {
    const w = window as unknown as Ventana;
    if (GTM) {
      if (publica) {
        w.dataLayer = w.dataLayer ?? [];
        w.dataLayer.push({ event: "pagina_publica", page_path: ruta, page_location: location.href, page_title: document.title });
      }
      return;
    }
    if (!GA) return;
    w[`ga-disable-${GA}`] = !publica;
    if (publica) w.gtag?.("event", "page_view", { page_path: ruta, page_location: location.href, page_title: document.title });
  }, [ruta, publica]);

  if (!cargar) return null;
  if (GTM) {
    return (
      <Script id="gtm-inicio" strategy="afterInteractive">
        {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM}');`}
      </Script>
    );
  }
  if (!GA) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA}`} strategy="afterInteractive" />
      <Script id="ga-inicio" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${GA}',{send_page_view:false});`}
      </Script>
    </>
  );
}
