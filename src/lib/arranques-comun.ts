/** Lo de los arranques que no toca la base de datos: tipos. Lo usan pantallas del navegador. */

/** Un arranque: una fila de Socios (la cuenta que se cobra, con su número, su medidor y su boleta). */
export type ArranqueDePersona = {
  id: string;
  numero: string | null;
  tipo: "SOCIO" | "USUARIO";
  direccion: string | null;
  medidor: string | null;
  uso: "RESIDENCIAL" | "COMERCIAL";
  /** El nombre de la ruta en que está, si está en alguna. */
  sector: string | null;
  /** Su punto en el mapa, si se marcó. */
  lat: number | null;
  lng: number | null;
};

/** Una persona (mismo RUT) con sus arranques activos: el titular. */
export type PersonaConArranques = {
  /** `rut:…` o, si no tiene RUT, `id:…` de su única fila. */
  clave: string;
  nombre: string;
  rut: string | null;
  /** Socio o usuario no socio: lo dice su primer arranque. */
  tipo: "SOCIO" | "USUARIO";
  arranques: ArranqueDePersona[];
};

/** El siguiente N.º libre de cada tipo: el mayor número usado + 1. */
export type SiguienteNumero = Record<"SOCIO" | "USUARIO", number>;

export const MOTIVOS_TRASPASO = [
  { valor: "COMPRAVENTA", texto: "Compraventa" },
  { valor: "HERENCIA", texto: "Herencia" },
  { valor: "ARRIENDO", texto: "Arriendo" },
  { valor: "CORRECCION", texto: "Corrección" },
] as const;

/** Los segmentos de la Ley 20.998 según la cantidad de arranques: hasta 300, hasta 600 y más. */
export const SEGMENTOS_SSR = [
  { nombre: "Menor", hasta: 300 },
  { nombre: "Mediano", hasta: 600 },
  { nombre: "Mayor", hasta: Infinity },
] as const;

/** Un punto en el mapa. */
export type Punto = { lat: number; lng: number };

/** Enlace de ruta: abre Google Maps (o la app instalada) sin costo de API. */
export const linkRuta = (p: Punto) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

export type TipoRed = "MATRIZ" | "VALVULA" | "ESTANQUE";
export type ElementoRed = { id: string; tipo: TipoRed; puntos: [number, number][] };
