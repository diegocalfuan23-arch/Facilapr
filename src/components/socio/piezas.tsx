import { cn } from "@/lib/utils";

/** Lo que comparten las pantallas del portal del socio. Sirve en el servidor y en el navegador. */

export const BORDE = "border-[#e8e7ef]";
export const TENUE = "text-[#6e6b86]";
export const SUAVE = "text-[#9a97ad]";
export const TARJETA = "overflow-hidden rounded-[14px] border border-[#e8e7ef] bg-white shadow-[0_1px_2px_rgb(17_12_46/0.04)]";

const PESOS = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
export const clp = (n: number) => PESOS.format(n);

const DIA_MES = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" });
const HORA = new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago" });
/** «23 dic». */
export const diaMes = (d: Date) => DIA_MES.format(d).replace(".", "").replace("-", " ");
export const horaDe = (d: Date) => HORA.format(d);

export type Tono = "success" | "warning" | "danger" | "info" | "muted";
const TONOS: Record<Tono, { fondo: string; punto: string }> = {
  success: { fondo: "bg-[#e3f9ee] text-[#0b7a46]", punto: "bg-[#1faa63]" },
  warning: { fondo: "bg-[#fff1d6] text-[#8a5a00]", punto: "bg-[#e0a100]" },
  danger: { fondo: "bg-[#fdecef] text-[#b3122e]", punto: "bg-[#c8102e]" },
  info: { fondo: "bg-[#eef4ff] text-[#1d4b85]", punto: "bg-[#5b86c5]" },
  muted: { fondo: "bg-[#f1effe] text-[#5f5a85]", punto: "bg-[#b9b4d6]" },
};

export function Pastilla({ tono, punto = true, className, children }: { tono: Tono; punto?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 w-fit flex-none items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold whitespace-nowrap", TONOS[tono].fondo, className)}>
      {punto && <span aria-hidden className={cn("size-1.5 rounded-full", TONOS[tono].punto)} />}
      {children}
    </span>
  );
}

export function Encabezado({ titulo, sub, children }: { titulo: string; sub?: string | null; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {sub && <p className={cn("mb-1 truncate text-[13px]", TENUE)}>{sub}</p>}
        <h1 className="text-[24px] leading-tight font-bold tracking-[-0.02em] sm:text-[26px]">{titulo}</h1>
      </div>
      {children && <div className="flex flex-none items-center gap-2">{children}</div>}
    </div>
  );
}

export function CabeceraTarjeta({ titulo, children }: { titulo: string; children?: React.ReactNode }) {
  return (
    <div className={cn("flex min-h-[56px] items-center justify-between gap-3 border-b px-5", BORDE)}>
      <h2 className="text-[14.5px] font-semibold">{titulo}</h2>
      {children}
    </div>
  );
}

export function Dato({ titulo, valor, sub }: { titulo: string; valor: string; sub: string }) {
  return (
    <div className="min-w-0 border-l border-[#e8e7ef] px-3.5 py-4 first:border-l-0 sm:px-6 sm:py-6">
      <p className={cn("truncate text-[12px] font-medium sm:text-[13px]", TENUE)}>{titulo}</p>
      <p className="mt-1 truncate text-[16px] font-bold tabular-nums sm:text-[20px]">{valor}</p>
      <p className={cn("mt-0.5 truncate text-[11.5px] sm:text-[12.5px]", SUAVE)}>{sub}</p>
    </div>
  );
}

export function SinDatos({ children }: { children: React.ReactNode }) {
  return <p className={cn("px-6 py-14 text-center text-[14px]", SUAVE)}>{children}</p>;
}
