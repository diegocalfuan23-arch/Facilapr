"use client";

import { LogIn, Menu } from "lucide-react";

import { Button } from "@/components/landing/ui/button";
import { Separator } from "@/components/landing/ui/separator";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/landing/ui/sheet";
import { LOGIN_URL, WHATSAPP_URL } from "@/components/landing/datos/content";
import { cn } from "@/lib/utils";
import { NAV_LINKS } from "./nav-links";
import { WhatsAppIcon } from "./icons";

export function Logo({ tabIndex, className }: { tabIndex?: number; className?: string }) {
  return (
    <a
      href="#top"
      tabIndex={tabIndex}
      className={cn(
        "flex items-center gap-[9px] text-[21px] font-extrabold tracking-[-0.03em] no-underline",
        className,
      )}
    >
      <img
        src="/landing/img/logo.png"
        alt=""
        width={34}
        height={34}
        className="size-[34px] flex-none rounded-[9px] shadow-[0_0_0_1.5px_rgb(255_255_255/0.35),0_6px_14px_-6px_rgb(10_4_60/0.6)]"
      />
      facilapr
    </a>
  );
}

/** Barra de navegación: enlaces a las secciones, Entrar, Pedir demo y menú lateral en pantallas chicas. */
export function SiteNav({ active = -1, tabIndex }: { active?: number; tabIndex?: number }) {
  return (
    <>
      <Logo tabIndex={tabIndex} className="max-[420px]:text-lg" />
      <nav aria-label="Principal" className="hidden gap-[22px] text-[15px] text-[#d9d3ff] min-[1180px]:flex">
        {NAV_LINKS.map((l, i) => (
          <a
            key={l.href}
            href={l.href}
            tabIndex={tabIndex}
            aria-current={i === active ? "location" : undefined}
            className={cn(
              "relative py-1.5 whitespace-nowrap no-underline transition-colors hover:text-white",
              i === active &&
                "text-white after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-mint",
            )}
          >
            {l.label}
          </a>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-3.5 max-[420px]:gap-2">
        <Button asChild variant="outlineLight" size="pillSm" className="max-[519px]:hidden">
          <a href={LOGIN_URL} tabIndex={tabIndex}>
            <LogIn className="max-[700px]:hidden" />
            Entrar
          </a>
        </Button>
        <Button asChild variant="glass" size="pillSm">
          <a href="#demo" tabIndex={tabIndex}>
            Pedir una demo
          </a>
        </Button>
        <Sheet>
          <SheetTrigger asChild>
            <Button
              variant="outlineLight"
              size="icon"
              tabIndex={tabIndex}
              className="size-10 rounded-full min-[1180px]:hidden"
              aria-label="Abrir menú"
            >
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[300px] gap-0">
            <SheetHeader className="pb-2">
              <SheetTitle className="text-xl font-extrabold tracking-tight">facilapr</SheetTitle>
              <SheetDescription>Sistema para comités de agua potable rural</SheetDescription>
            </SheetHeader>
            <Separator />
            <nav aria-label="Secciones" className="flex flex-col p-2">
              {NAV_LINKS.map((l) => (
                <SheetClose asChild key={l.href}>
                  <a
                    href={l.href}
                    className="hover:bg-accent hover:text-accent-foreground rounded-md px-3 py-2.5 text-base font-medium no-underline"
                  >
                    {l.label}
                  </a>
                </SheetClose>
              ))}
            </nav>
            <SheetFooter>
              <SheetClose asChild>
                <Button asChild size="lg">
                  <a href="#demo">Pedir una demo</a>
                </Button>
              </SheetClose>
              <Button asChild variant="outline" size="lg">
                <a href={LOGIN_URL}>
                  <LogIn />
                  Entrar
                </a>
              </Button>
              <Button asChild variant="ghost" size="lg" className="text-[#14864c]">
                <a href={WHATSAPP_URL}>
                  <WhatsAppIcon />
                  Escríbenos por WhatsApp
                </a>
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
