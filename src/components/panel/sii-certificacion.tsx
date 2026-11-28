"use client";

import { useState, useTransition } from "react";
import { Download, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { enviarSetSii } from "@/app/panel/sii/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { leerSet } from "@/lib/sii/set";

/** Las pruebas de certificación: pegar el set del SII, enviarlo y bajar el reporte de consumo de folios. */
export function SiiCertificacion({ set }: { set: { boletas: number; trackId: string | null } | null }) {
  const [texto, setTexto] = useState("");
  const [secuencia, setSecuencia] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [enviando, enviarCon] = useTransition();

  const { casos, errores } = leerSet(texto);
  const total = casos.reduce((s, c) => s + c.items.reduce((t, i) => t + i.monto, 0), 0);

  const enviar = () =>
    enviarCon(async () => {
      setError(null);
      const r = await enviarSetSii(texto);
      if (!r.ok) return setError(r.error);
      toast.success(`Enviadas: ${r.boletas}`);
      setTexto("");
    });

  return (
    <Card className="gap-4 rounded-2xl border-0 p-6 shadow-[0_8px_24px_rgba(58,12,227,0.08)]">
      <h2 className="text-base font-semibold">Certificación</h2>
      <div className="flex flex-col gap-1">
        <Label htmlFor="setPruebas">Set de pruebas del SII</Label>
        <textarea
          id="setPruebas"
          value={texto}
          onChange={(e) => {
            setError(null);
            setTexto(e.target.value);
          }}
          rows={8}
          maxLength={20000}
          spellCheck={false}
          placeholder={"CASO-1\nCambio de aceite    1    19.900"}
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
                <li key={c.numero} className="flex justify-between gap-4 py-1">
                  <span className="min-w-0 truncate">
                    <b>CASO {c.numero}</b> · {c.items.map((i) => `${i.cantidad.toLocaleString("es-CL")} ${i.nombre}`).join(", ")}
                  </span>
                  <span className="shrink-0 tabular-nums">${c.items.reduce((s, i) => s + i.monto, 0).toLocaleString("es-CL")}</span>
                </li>
              ))}
              <li className="flex justify-between gap-4 py-1 font-semibold">
                <span>Total</span>
                <span className="tabular-nums">${total.toLocaleString("es-CL")}</span>
              </li>
            </ul>
          )
        ))}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button onClick={enviar} disabled={enviando || casos.length === 0 || errores.length > 0} className="self-start">
        {enviando ? <Loader2 className="animate-spin" /> : <Send />}
        Enviar {casos.length || ""} al SII de pruebas
      </Button>
      {set && (
        <div className="flex flex-wrap items-end gap-4 border-t border-[#F3F1F8] pt-4">
          <p className="min-w-0 flex-1 text-sm">
            Último set: {set.boletas} boletas · {set.trackId ? <b className="select-all">envío N° {set.trackId}</b> : "sin enviar"}
          </p>
          <div className="flex flex-col gap-1">
            <Label htmlFor="secuencia">Secuencia</Label>
            <Input id="secuencia" inputMode="numeric" value={secuencia} onChange={(e) => setSecuencia(e.target.value.replace(/\D/g, "").slice(0, 3))} className="w-20" />
          </div>
          <Button variant="outline" nativeButton={false} render={<a href={`/panel/sii/consumo?secuencia=${secuencia || 1}`} download />}>
            <Download />
            Reporte de folios
          </Button>
        </div>
      )}
    </Card>
  );
}
