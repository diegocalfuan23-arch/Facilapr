import Link from "next/link";
import { JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";
import { PanelMarca } from "@/app/login/panel-marca";
import "@/app/login/acceso.css";

const texto = Schibsted_Grotesk({ subsets: ["latin"], variable: "--f-texto" });
const cifras = JetBrains_Mono({ subsets: ["latin"], weight: ["500", "700"], variable: "--f-cifras" });

/**
 * Marco de las pantallas de acceso que no son el login (registro, recuperar clave,
 * nueva clave, invitación): formulario a la izquierda y el panel de marca a la derecha,
 * con el mismo aspecto del login. Los estilos están en app/login/acceso.css.
 */
export function AccesoShell({
  children,
  ancho = 430,
  ayuda = "¿Necesitas ayuda? Escríbenos",
  volver = { href: "/", texto: "Volver al inicio" },
}: {
  children: React.ReactNode;
  /** Ancho máximo del formulario, en px. */
  ancho?: number;
  ayuda?: string;
  volver?: { href: string; texto: string };
}) {
  return (
    <div className={`acceso ${texto.variable} ${cifras.variable}`}>
      <main className="left">
        <div className="top">
          <Link className="logo" href="/">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/img/logo.png" alt="" width={36} height={36} />
            Facilapr
          </Link>
          <Link className="back" href={volver.href}>
            <span aria-hidden="true">←</span> {volver.texto}
          </Link>
        </div>
        <div className="form" style={{ maxWidth: ancho }}>
          {children}
        </div>
        <div className="foot">
          <span>© 2026 Facilapr · Para comités de agua potable rural de Chile</span>
          <a className="wa" href="https://wa.me/56942506724">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z" />
            </svg>
            {ayuda}
          </a>
        </div>
      </main>
      <PanelMarca />
    </div>
  );
}
