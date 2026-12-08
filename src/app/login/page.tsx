import type { Metadata } from "next";
import Link from "next/link";
import { JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";
import { LoginForm } from "@/components/auth/login-form";
import { PanelMarca } from "./panel-marca";
import "./acceso.css";

const texto = Schibsted_Grotesk({ subsets: ["latin"], variable: "--f-texto" });
const cifras = JetBrains_Mono({ subsets: ["latin"], weight: ["500", "700"], variable: "--f-cifras" });

export const metadata: Metadata = {
  title: "Acceso para tu APR",
  description: "Entra con la cuenta de tu comité de agua potable rural (APR o SSR) para administrar socios, lecturas y boletas en Facilapr.",
  robots: { index: false },
};

const trazo = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", "aria-hidden": true } as const;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ cuenta?: string }> }) {
  const { cuenta } = await searchParams;

  return (
    <div className={`acceso ${texto.variable} ${cifras.variable}`}>
      <main className="left">
        <div className="top">
          <Link className="logo" href="/">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/landing/img/logo.png" alt="" width={36} height={36} />
            Facilapr
          </Link>
          <Link className="back" href="/">
            <span aria-hidden="true">←</span> Volver al inicio
          </Link>
        </div>
        <div className="form">
          <h1 className="rv" style={{ "--d": 0 } as React.CSSProperties}>
            Acceso para tu APR
          </h1>
          <p className="s rv" style={{ "--d": 1 } as React.CSSProperties}>
            Entra con la cuenta de tu comité para administrar socios y boletas.
          </p>
          <LoginForm desactivada={cuenta === "desactivada"} />
          <div className="alt rv" style={{ "--d": 3 } as React.CSSProperties}>
            <Link href="/registro">
              <div>
                <span>¿Tu comité no tiene cuenta?</span>
                <b>Registrar mi APR</b>
              </div>
              <i>
                <svg {...trazo}>
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </i>
            </Link>
            <Link href="/socios">
              <div>
                <span>¿Eres socio?</span>
                <b>Busca tu comité</b>
              </div>
              <i>
                <svg {...trazo}>
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
              </i>
            </Link>
          </div>
        </div>
        <div className="foot">
          <span>© 2026 Facilapr · Para comités de agua potable rural de Chile</span>
          <a className="wa" href="https://wa.me/56942506724">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z" />
            </svg>
            ¿Problemas para entrar? Escríbenos
          </a>
        </div>
      </main>
      <PanelMarca />
    </div>
  );
}
