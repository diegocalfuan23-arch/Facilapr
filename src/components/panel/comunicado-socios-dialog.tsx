"use client";

import { useState } from "react";
import { Check, MessageCircle } from "lucide-react";
import { Modal } from "@/components/panel/boletas/dialogos";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatearTelefono } from "@/lib/formato";
import { enlaceWhatsApp, telefonoValidoParaWhatsApp } from "@/lib/whatsapp";

type Socio = { id: string; nombre: string; telefono: string | null };

/** Un mensaje para los socios elegidos: se abre WhatsApp con cada uno y el texto ya escrito. */
export function ComunicadoSociosDialog({ socios, comite, onCerrar }: { socios: Socio[]; comite: string; onCerrar: () => void }) {
  const [mensaje, setMensaje] = useState("");
  const [enviados, setEnviados] = useState<Set<string>>(new Set());
  const conTelefono = socios.filter((s) => telefonoValidoParaWhatsApp(s.telefono));
  const sinTelefono = socios.length - conTelefono.length;

  function enviar(s: Socio) {
    if (!s.telefono) return;
    window.open(enlaceWhatsApp(s.telefono, `Hola ${s.nombre.split(" ")[0]}, te escribe ${comite}.\n\n${mensaje.trim()}`), "_blank", "noopener");
    setEnviados((prev) => new Set(prev).add(s.id));
  }

  return (
    <Modal
      abierto
      onCerrar={onCerrar}
      titulo="Comunicado"
      detalle={`Por WhatsApp, uno a uno · ${conTelefono.length} con teléfono${sinTelefono ? ` · ${sinTelefono} sin teléfono` : ""}`}
      pie={
        <Button variant="outline" onClick={onCerrar}>
          Cerrar
        </Button>
      }
    >
      <Textarea aria-label="Mensaje" value={mensaje} onChange={(e) => setMensaje(e.target.value.slice(0, 700))} placeholder="Mañana habrá corte de agua de 9 a 13 h." rows={4} className="rounded-xl" />
      <ul className="mt-4 divide-y rounded-xl border">
        {conTelefono.map((s) => {
          const enviado = enviados.has(s.id);
          return (
            <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2">
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-semibold">{s.nombre}</p>
                <p className="text-[12px] text-muted-foreground tabular-nums">{s.telefono && formatearTelefono(s.telefono)}</p>
              </div>
              <Button size="sm" variant={enviado ? "outline" : "default"} className="rounded-lg" disabled={!mensaje.trim()} onClick={() => enviar(s)}>
                {enviado ? <Check /> : <MessageCircle />}
                {enviado ? "Reenviar" : "Enviar"}
              </Button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
