import { Check } from "lucide-react";

import { Card } from "@/components/landing/ui/card";
import { cn } from "@/lib/utils";

/** Aviso flotante de la portada (notificación del sistema). */
export function HeroToast({
  on,
  icon,
  title,
  text,
  className,
}: {
  on: boolean;
  icon: "ok" | "logo";
  title: string;
  text: string;
  className?: string;
}) {
  return (
    <Card
      className={cn(
        "text-foreground absolute flex-row items-center gap-3 rounded-2xl border-0 py-3 pr-4 pl-3 text-sm shadow-[0_24px_50px_-20px_rgb(10_4_60/0.7)] transition-all duration-500 ease-[cubic-bezier(.2,.8,.2,1)]",
        on ? "translate-y-0 opacity-100" : "translate-y-3.5 opacity-0",
        className,
      )}
    >
      {icon === "ok" ? (
        <span className="grid size-[38px] flex-none place-items-center rounded-[11px] bg-[#1faa63] text-white">
          <Check className="size-5" strokeWidth={3} />
        </span>
      ) : (
        <span className="size-[38px] flex-none rounded-[11px] bg-[url(/landing/img/logo.png)] bg-cover bg-center" />
      )}
      <div>
        <b className="block text-[15px]">{title}</b>
        <span className="text-muted-foreground">{text}</span>
      </div>
    </Card>
  );
}
