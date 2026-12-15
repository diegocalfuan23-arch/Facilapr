"use client";

import { useState, useTransition } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { enviarSetFacturaSii } from "@/app/panel/sii/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { leerSetFactura } from "@/lib/sii/set-factura";

const NOMBRES: Record<number, string> = { 33: "Factura", 34: "Factura exenta", 56: "Nota de débito", 61: "Nota de crédito" };

/** El set de pruebas de factura: pegar el texto del SII, emitir todos los casos juntos y enviarlos en un solo envío. */
export function SiiCertificacionFactura() {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, enviarCon] = useTransition();

  const { casos, errores } = leerSetFactura(texto);

  const enviar = () =>
    enviarCon(async () => {
      setError(null);
      const r = await enviarSetFacturaSii(texto);
      if (!r.ok) return setError(r.error);
      toast.success(`Enviados: ${r.documentos}`);
      setTexto("");
    });

  return (
    <Card className="gap-4 rounded-2xl border-0 p-6 shadow-[0_8px_24px_rgba(58,12,227,0.08)]">
      <h2 className="text-base font-semibold">Set de facturas</h2>
      <div className="flex flex-col gap-1">
        <Label htmlFor="setFacturas">Set básico del SII</Label>
        <textarea
          id="setFacturas"
          value={texto}
          onChange={(e) => {
            setError(null);
            setTexto(e.target.value);
          }}
          rows={8}
          maxLength={30000}
          spellCheck={false}
          placeholder={"SET BASICO - NUMERO DE ATENCION: 1234567\n\nCASO 1234567-1\n..."}
          className="rounded-md border border-input bg-background p-2 font-mono text-xs whitespace-pre"
        />
      </div>
      {texto.trim() !== "" &&
        (errores.length > 0 ? (
          <ul className="text-sm text-destructive">
            {errores.slice(0, 5).map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        ) : (
          casos.length > 0 && (
            <ul className="divide-y divide-[#F3F1F8] text-sm">
              {casos.map((c) => (
                <li key={c.id} className="flex justify-between gap-4 py-1">
                  <span className="min-w-0 truncate">
                    <b>CASO {c.id}</b> · {NOMBRES[c.tipo]}
                  </span>
                  <span className="shrink-0 text-[#5B5970]">{c.ref ? `corrige ${c.ref.caso}` : `${c.items.length} ${c.items.length === 1 ? "línea" : "líneas"}`}</span>
                </li>
              ))}
            </ul>
          )
        ))}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button onClick={enviar} disabled={enviando || casos.length === 0 || errores.length > 0} className="self-start">
        {enviando ? <Loader2 className="animate-spin" /> : <Send />}
        Enviar {casos.length || ""} al SII de pruebas
      </Button>
    </Card>
  );
}
