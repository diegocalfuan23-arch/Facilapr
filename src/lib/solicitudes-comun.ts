/** Lo de los accesos de los socios que también usa el navegador: tipos, sin base de datos. */

export type EstadoAcceso = "pendiente" | "aprobada" | "rechazada" | "enviada" | "descartada";

/** Por qué un socio dice que no puede entrar, y cómo lo lee la directiva. */
export type MotivoAcceso = "clave" | "rut" | "otro";
export const MOTIVOS_ACCESO: Record<MotivoAcceso, string> = { clave: "Olvidó su clave", rut: "No lo reconoce", otro: "Otro problema" };

/** Dónde está anotado: pedido de acceso, clave nueva, o pedido de alguien fuera del padrón o sin cuenta. */
export type OrigenAcceso = "solicitud" | "clave" | "pedido";

/** Alguien que pidió acceso a su cuenta en línea, o que no puede entrar y pidió ayuda. */
export type AccesoFila = {
  id: string;
  origen: OrigenAcceso;
  tipo: "acceso" | "clave";
  estado: EstadoAcceso;
  /** Null si el RUT no está en el padrón. */
  socio: { id: string; nombre: string; medidor: string | null; direccion: string | null; telefono: string | null; conCuenta: boolean } | null;
  rut: string | null;
  motivo: string | null;
  /** Quién de la directiva la resolvió, si quedó anotado. */
  por: string | null;
  createdAt: Date;
  updatedAt: Date;
};
