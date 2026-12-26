"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { pagarConMercadoPago } from "@/app/socio/[slug]/pagar-actions";
import { Button } from "@/components/ui/button";

/** «Pagar»: pide el link de pago de la boleta en el momento y lleva al socio a pagar. Con `monto` es el botón grande del inicio. */
export function BotonPagarPortal({ slug, boletaId, monto }: { slug: string; boletaId: string; monto?: string }) {
  const [cargando, setCargando] = useState(false);

  async function pagar() {
    setCargando(true);
    const r = await pagarConMercadoPago(slug, boletaId).catch(() => ({ ok: false as const, error: "No pudimos abrir el pago. Vuelve a intentarlo." }));
    if (r.ok) {
      window.location.href = r.url;
      return;
    }
    setCargando(false);
    toast.error(r.error);
  }

  return (
    <Button onClick={pagar} disabled={cargando} className={monto ? "h-10 rounded-lg px-5 font-semibold" : "h-8 rounded-lg px-3 text-[13px] font-semibold"}>
      {cargando && <Loader2 className="animate-spin" />}
      {monto ? `Pagar ${monto}` : "Pagar"}
    </Button>
  );
}
