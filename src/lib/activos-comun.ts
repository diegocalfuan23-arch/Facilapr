/** Lo de Activos fijos que también usa el navegador: tipos, textos y el cálculo de depreciación. */

export type EstadoActivo = "OPERATIVO" | "EN_REPARACION" | "FUERA" | "BAJA";

export const TEXTO_ESTADO_ACTIVO: Record<EstadoActivo, string> = {
  OPERATIVO: "Operativo",
  EN_REPARACION: "En reparación",
  FUERA: "Fuera de servicio",
  BAJA: "Dado de baja",
};

export const CATEGORIAS_ACTIVO = [
  { valor: "BOMBA", texto: "Bomba o motor", vida: 10 },
  { valor: "ESTANQUE", texto: "Estanque o acumulador", vida: 30 },
  { valor: "CAPTACION", texto: "Captación (pozo, vertiente)", vida: 20 },
  { valor: "RED", texto: "Red de distribución", vida: 30 },
  { valor: "TERRENO", texto: "Terreno", vida: 0 },
  { valor: "EDIFICIO", texto: "Edificio o caseta", vida: 40 },
  { valor: "VEHICULO", texto: "Vehículo", vida: 7 },
  { valor: "EQUIPO", texto: "Equipo o herramienta", vida: 5 },
  { valor: "MEDIDORES", texto: "Medidores", vida: 10 },
  { valor: "OTRO", texto: "Otro", vida: 5 },
  { valor: "CLORACION", texto: "Cloración", vida: 10 },
  { valor: "SEDE", texto: "Sede u oficina", vida: 40 },
  { valor: "BODEGA", texto: "Bodega", vida: 20 },
  { valor: "VALVULA", texto: "Válvula o grifo", vida: 15 },
  { valor: "COMPUTACION", texto: "Computación", vida: 6 },
] as const;

/** Lo que no se mueve y va en el mapa; el resto son equipos, que se guardan en una instalación. */
export const CATEGORIAS_INSTALACION = ["ESTANQUE", "CAPTACION", "EDIFICIO", "CLORACION", "SEDE", "BODEGA", "VALVULA", "RED", "TERRENO"];

/** Un egreso de la Caja que se puede vincular a la compra de un bien. */
export type EgresoActivo = { id: string; fecha: string; concepto: string; monto: number; activoId: string | null };
export type PersonaActivo = { nombre: string; rol: string };

export const textoCategoriaActivo = (valor: string) => CATEGORIAS_ACTIVO.find((c) => c.valor === valor)?.texto ?? "Otro";

/** Un archivo adjunto a un bien: la lista trae solo sus datos; el contenido se pide aparte al abrirlo. */
export type DocumentoActivo = { id: string; nombre: string; tipo: string; tamano: number };

/** Lo que se puede adjuntar: PDF o imagen, de hasta 3 MB, y hasta 10 archivos por bien. */
export const DOC_MAX_BYTES = 3 * 1024 * 1024;
export const DOC_MAX_POR_BIEN = 10;
export const DOC_TIPOS = ["application/pdf", "image/png", "image/jpeg"] as const;

export type ActivoFila = {
  id: string;
  nombre: string;
  codigo: string | null;
  categoria: string;
  ubicacion: string | null;
  fechaAdquisicion: string;
  costo: number;
  vidaUtilAnios: number;
  estado: EstadoActivo;
  responsable: string | null;
  notas: string | null;
  /** true si el costo ya quedó como egreso en la Caja. */
  costoEnCaja: boolean;
  /** AAAA-MM-DD de la próxima mantención, si se definió. */
  proximaMantencion: string | null;
  /** Mientras está en reparación: desde cuándo y por qué (el motivo es opcional). */
  reparacionDesde: string | null;
  reparacionMotivo: string | null;
  /** Los archivos adjuntos (factura de compra, garantía, plano). */
  documentos: DocumentoActivo[];
  lat: number | null;
  lng: number | null;
  guardadoEnId: string | null;
  origen: "COMPRA" | "APORTE";
  proveedor: string | null;
  movimientoId: string | null;
  bajaMotivo: string | null;
  bajaFecha: string | null;
  bajaNota: string | null;
  bajaVenta: number | null;
  bajaLibro: number | null;
};

/** El concepto con que la compra de un bien queda en Caja: así se reconoce que viene de Activos fijos. */
export const PREFIJO_CONCEPTO_ACTIVO = "Activo fijo · ";

/**
 * Cuánto vale hoy un activo: depreciación lineal por meses completos desde la compra, hasta agotar
 * su vida útil. Con vida útil 0 (un terreno) no se deprecia. Es una referencia para el comité, no
 * una contabilidad tributaria.
 */
export function valorActual(a: Pick<ActivoFila, "costo" | "vidaUtilAnios" | "fechaAdquisicion">, hoy: string) {
  if (a.vidaUtilAnios <= 0) return { depreciado: 0, valorLibro: a.costo };
  const [ya, ma, da] = a.fechaAdquisicion.split("-").map(Number);
  const [yh, mh, dh] = hoy.split("-").map(Number);
  let meses = (yh - ya) * 12 + (mh - ma) - (dh < da ? 1 : 0);
  meses = Math.max(0, Math.min(meses, a.vidaUtilAnios * 12));
  const depreciado = Math.round((a.costo * meses) / (a.vidaUtilAnios * 12));
  return { depreciado, valorLibro: a.costo - depreciado };
}
