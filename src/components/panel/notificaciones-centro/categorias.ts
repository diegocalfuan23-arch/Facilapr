import { ClipboardList, CreditCard, Droplets, FileText, Gauge, MessageCircle, UserCheck, type LucideIcon } from "lucide-react";
import { NOMBRE_CATEGORIA, type Categoria } from "@/lib/avisos-comun";

const con = (cat: Categoria, icono: LucideIcon, tono: string) => ({ texto: NOMBRE_CATEGORIA[cat], icono, tono });

/** Cómo se ve cada tipo de aviso. */
export const CAT: Record<Categoria, { texto: string; icono: LucideIcon; tono: string }> = {
  incidentes: con("incidentes", Droplets, "bg-[#fdecef] text-[#c8102e]"),
  accesos: con("accesos", UserCheck, "bg-[#efebff] text-[#3A0CE3]"),
  ordenes: con("ordenes", ClipboardList, "bg-[#fff3df] text-[#b26a00]"),
  lecturas: con("lecturas", Gauge, "bg-[#e7f1fe] text-[#1d5fbf]"),
  mensajes: con("mensajes", MessageCircle, "bg-[#e3f9ee] text-[#0b7a46]"),
  pagos: con("pagos", CreditCard, "bg-[#e3f9ee] text-[#0b7a46]"),
  boletas: con("boletas", FileText, "bg-[#f3f1fb] text-[#5f5a85]"),
};
