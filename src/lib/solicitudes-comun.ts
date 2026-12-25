/** Lo de los accesos de los socios que también usa el navegador: tipos, sin base de datos. */

export type EstadoAcceso = "pendiente" | "aprobada" | "rechazada" | "enviada" | "descartada";

/** Un socio que pidió acceso a su cuenta en línea, o que no puede entrar y pidió una clave nueva. */
export type AccesoFila = {
  id: string;
  tipo: "acceso" | "clave";
  estado: EstadoAcceso;
  socioId: string;
  nombre: string;
  rut: string | null;
  medidor: string | null;
  direccion: string | null;
  telefono: string | null;
  motivoRechazo: string | null;
  /** Quién de la directiva la resolvió, si quedó anotado. */
  por: string | null;
  createdAt: Date;
  updatedAt: Date;
};
