/** Lo de los arranques que no toca la base de datos: tipos. Lo usan pantallas del navegador. */

/** Un arranque: una fila de Socios (la cuenta que se cobra, con su número y su medidor). */
export type ArranqueDePersona = {
  id: string;
  numero: string | null;
  tipo: "SOCIO" | "USUARIO";
  direccion: string | null;
  activo: boolean;
  /** Su punto en el mapa, si se marcó. */
  lat: number | null;
  lng: number | null;
};

/** Una persona (mismo RUT) con todos sus arranques. */
export type PersonaConArranques = {
  /** `rut:…` o, si no tiene RUT, `id:…` de su única fila. */
  clave: string;
  nombre: string;
  rut: string | null;
  telefono: string | null;
  arranques: ArranqueDePersona[];
};

/** El siguiente N.º libre de cada tipo: el mayor número usado + 1. */
export type SiguienteNumero = Record<"SOCIO" | "USUARIO", number>;

/** Un punto en el mapa. */
export type Punto = { lat: number; lng: number };

/** Enlace de ruta: abre Google Maps (o la app instalada) sin costo de API. */
export const linkRuta = (p: Punto) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
