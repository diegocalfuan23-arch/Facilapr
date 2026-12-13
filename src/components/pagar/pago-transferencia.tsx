"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Check, Copy, Loader2 } from "lucide-react";
import { enviarComprobante } from "@/app/pagar/[codigo]/transferencia/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { CuentaTransferencia } from "@/lib/db/schema";

const FILAS: [string, keyof CuentaTransferencia][] = [
  ["Banco", "banco"],
  ["Tipo", "tipo"],
  ["Cuenta", "numero"],
  ["RUT", "rut"],
  ["Nombre", "nombre"],
  ["Correo", "correo"],
];

/** Las fotos del teléfono pesan varios MB: se achican antes de subirlas. */
async function achicar(archivo: File): Promise<File> {
  if (!archivo.type.startsWith("image/")) return archivo;
  try {
    const img = await createImageBitmap(archivo);
    const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.round(img.width * escala);
    lienzo.height = Math.round(img.height * escala);
    lienzo.getContext("2d")!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", 0.82));
    return blob ? new File([blob], "comprobante.jpg", { type: "image/jpeg" }) : archivo;
  } catch {
    return archivo;
  }
}

export function PagoTransferencia({
  codigo,
  cuenta,
  enRevision,
  rechazo,
}: {
  codigo: string;
  cuenta: CuentaTransferencia;
  enRevision: boolean;
  rechazo: string | null;
}) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [copiado, setCopiado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const filas = FILAS.filter(([, clave]) => cuenta[clave]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(filas.map(([label, clave]) => `${label}: ${cuenta[clave]}`).join("\n"));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setError("No se pudo copiar. Mantén presionado el dato para copiarlo.");
    }
  }

  function subir(archivo: File | undefined) {
    if (!archivo) return;
    setError(null);
    iniciar(async () => {
      try {
        const datos = new FormData();
        datos.set("archivo", await achicar(archivo));
        const r = await enviarComprobante(codigo, datos);
        if (!r.ok) setError(r.error);
        else router.refresh();
      } catch {
        setError("No se pudo enviar. Revisa tu conexión e inténtalo de nuevo.");
      }
    });
  }

  return (
    <>
      {enRevision ? (
        <Card className="items-center gap-2 p-8 text-center">
          <Check className="size-8 text-emerald-600" />
          <p className="text-lg font-semibold">Comprobante recibido</p>
          <p className="text-sm text-muted-foreground">El comité lo va a revisar.</p>
        </Card>
      ) : (
        <>
          {rechazo && <p className="rounded-lg bg-destructive/10 p-4 text-sm text-destructive">{rechazo}</p>}
          <Card className="gap-0 p-4">
            {filas.map(([label, clave]) => (
              <div key={clave} className="flex justify-between gap-4 py-2 text-sm">
                <span className="text-muted-foreground">{label}</span>
                <span className="text-right font-medium break-all select-all">{cuenta[clave]}</span>
              </div>
            ))}
          </Card>
          <Button type="button" variant="outline" size="lg" className="h-12" onClick={copiar}>
            {copiado ? <Check /> : <Copy />}
            {copiado ? "Copiado" : "Copiar datos"}
          </Button>
          <Button type="button" size="lg" className="h-12" disabled={enviando} onClick={() => entrada.current?.click()}>
            {enviando ? <Loader2 className="animate-spin" /> : <Camera />}
            Ya transferí: subir comprobante
          </Button>
          <input
            ref={entrada}
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            className="hidden"
            onChange={(e) => {
              subir(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </>
  );
}
