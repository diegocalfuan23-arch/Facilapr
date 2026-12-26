import { iniciales } from "@/lib/formato";
import { cn } from "@/lib/utils";

/** El logo del comité o, si no subió uno, sus iniciales. */
export function LogoComite({ nombre, logo, className }: { nombre: string; logo: string | null; className?: string }) {
  return (
    <span aria-hidden className={cn("grid flex-none place-items-center overflow-hidden rounded-[10px] bg-white ring-1 ring-[#e8e7ef]", className)}>
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className="size-full object-contain p-[3px]" />
      ) : (
        <span className="grid size-full place-items-center bg-[#f2f0fd] text-[13px] font-bold text-primary">{iniciales(nombre)}</span>
      )}
    </span>
  );
}
