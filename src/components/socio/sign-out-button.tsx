"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/auth-client";

export function SignOutSocioButton({ base }: { base: string }) {
  const router = useRouter();

  async function salir() {
    await signOut();
    router.push(`${base}/entrar`);
  }

  return (
    <Button variant="ghost" size="icon" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={salir} className="size-8 flex-none rounded-lg text-[#9a97ad]">
      <LogOut className="size-4" />
    </Button>
  );
}
