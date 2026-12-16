"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import { usePathname } from "next/navigation";

/**
 * Google Analytics (GA4) solo en las páginas públicas del sitio. El panel, el login y las cuentas de los socios
 * nunca se miden: llevan datos de comités y de socios en la dirección. Sin `NEXT_PUBLIC_GA_ID` no hace nada.
 */
const ID = process.env.NEXT_PUBLIC_GA_ID;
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
    if (!ID) return;
    const w = window as unknown as Ventana;
    w[`ga-disable-${ID}`] = !publica;
    if (publica) w.gtag?.("event", "page_view", { page_path: ruta, page_location: location.href, page_title: document.title });
  }, [ruta, publica]);

  if (!ID || !cargar) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${ID}`} strategy="afterInteractive" />
      <Script id="ga-inicio" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${ID}',{send_page_view:false});`}
      </Script>
    </>
  );
}
