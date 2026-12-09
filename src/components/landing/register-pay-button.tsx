"use client";

import { Check } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/landing/ui/button";
import { cn } from "@/lib/utils";

export function RegisterPayButton() {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      onClick={() => setDone((d) => !d)}
      className={cn(
        "mt-2.5 h-10 w-full rounded-[10px] text-[13px] transition-colors duration-300",
        done && "bg-[#1faa63] hover:bg-[#1faa63]/90",
      )}
    >
      {done ? (
        <>
          Pago registrado <Check />
        </>
      ) : (
        "Registrar pago"
      )}
    </Button>
  );
}
