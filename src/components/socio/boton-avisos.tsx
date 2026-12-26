import Link from "next/link";
import { Bell } from "lucide-react";
import { cn } from "@/lib/utils";

/** Lleva a los avisos del comité, en el inicio del portal. El punto dice que hay alguno de estos días. */
export function BotonAvisos({ href, nuevos, className }: { href: string; nuevos: number; className?: string }) {
  return (
    <Link
      href={href}
      aria-label={nuevos ? `Avisos, ${nuevos} ${nuevos === 1 ? "nuevo" : "nuevos"}` : "Avisos"}
      className={cn("relative grid size-9 flex-none place-items-center rounded-lg border border-[#e8e7ef] bg-white text-[#55526f] outline-none transition-colors hover:bg-[#f6f6f9] focus-visible:ring-2 focus-visible:ring-primary/40", className)}
    >
      <Bell className="size-[17px]" />
      {nuevos > 0 && <span aria-hidden className="absolute top-1.5 right-1.5 size-2 rounded-full bg-primary ring-2 ring-white" />}
    </Link>
  );
}
