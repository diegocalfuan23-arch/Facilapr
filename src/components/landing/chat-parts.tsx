import { Mic, Paperclip, Smile } from "lucide-react";

/** Doble tick de WhatsApp: gris = entregado, azul = leído. */
export function Ticks({ read }: { read: boolean }) {
  return (
    <svg viewBox="0 0 16 11" fill="none" className={read ? "rd" : undefined} aria-label={read ? "Leído" : "Entregado"}>
      <path d="M1 6l3 3 6-7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M6.5 8.2L7.5 9l6-7"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Barra para escribir, como en WhatsApp. */
export function ChatInput() {
  return (
    <div className="inp">
      <span>
        <Smile />
        <span className="grow">Mensaje</span>
        <Paperclip />
      </span>
      <i className="mic">
        <Mic />
      </i>
    </div>
  );
}
