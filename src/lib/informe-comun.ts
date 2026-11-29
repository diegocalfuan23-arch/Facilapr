/**
 * Lo que el comité anota para su informe y no sale de otros módulos: los datos del operador y la directiva, las
 * interrupciones, las presiones, los reclamos, la calidad del agua y el fondo de reserva. Sin base de datos: lo usan el
 * servidor, la pantalla y el PDF.
 */

export type Campo = {
  id: string;
  etiqueta: string;
  tipo: "texto" | "decimal" | "entero" | "opcion" | "fecha";
  opciones?: readonly string[];
  opcional?: boolean;
};

export const FICHA: readonly Campo[] = [
  { id: "registroSsr", etiqueta: "N° Registro de Operadores SSR", tipo: "texto" },
  { id: "segmento", etiqueta: "Segmento", tipo: "opcion", opciones: ["Menor", "Mediano", "Mayor"] },
  { id: "servicios", etiqueta: "Servicios prestados", tipo: "opcion", opciones: ["Agua potable", "Agua potable y saneamiento"] },
  { id: "representante", etiqueta: "Representante legal", tipo: "texto" },
  { id: "poblacion", etiqueta: "Habitantes abastecidos", tipo: "entero" },
  { id: "captacion", etiqueta: "Fuente de captación", tipo: "texto" },
  { id: "derechos", etiqueta: "Derechos de aprovechamiento", tipo: "texto" },
  { id: "regulacion", etiqueta: "Regulación · red", tipo: "texto" },
  { id: "presidente", etiqueta: "Presidente(a)", tipo: "texto" },
  { id: "tesorero", etiqueta: "Tesorero(a)", tipo: "texto" },
  { id: "secretario", etiqueta: "Secretario(a)", tipo: "texto" },
];

export type Ficha = Partial<Record<string, string>>;

export type Seccion = "INTERRUPCION" | "PRESION" | "RECLAMO" | "HECHO" | "FONDO";

export const SECCIONES: Record<Seccion, { nombre: string; campos: readonly Campo[] }> = {
  INTERRUPCION: {
    nombre: "Interrupción",
    campos: [
      { id: "causa", etiqueta: "Causa", tipo: "texto" },
      { id: "tipo", etiqueta: "Tipo", tipo: "opcion", opciones: ["No programada", "Programada y avisada"] },
      { id: "horas", etiqueta: "Horas sin agua", tipo: "decimal" },
      { id: "arranques", etiqueta: "Arranques afectados", tipo: "entero" },
    ],
  },
  PRESION: {
    nombre: "Presión",
    campos: [
      { id: "punto", etiqueta: "Punto de control", tipo: "texto" },
      { id: "tipo", etiqueta: "Tipo", tipo: "opcion", opciones: ["Mínima", "Máxima"] },
      { id: "lectura", etiqueta: "Lectura (mca)", tipo: "decimal" },
      { id: "minimo", etiqueta: "Mínimo admisible", tipo: "decimal" },
      { id: "maximo", etiqueta: "Máximo admisible", tipo: "decimal" },
    ],
  },
  RECLAMO: {
    nombre: "Reclamo",
    campos: [
      { id: "motivo", etiqueta: "Motivo", tipo: "opcion", opciones: ["Facturación y cobro", "Calidad del agua", "Baja presión", "Corte o reposición", "Otro"] },
      { id: "canal", etiqueta: "Canal", tipo: "opcion", opciones: ["WhatsApp", "Presencial", "Teléfono", "Correo", "Otro"] },
      { id: "respuesta", etiqueta: "Respondido el", tipo: "fecha", opcional: true },
      { id: "derivado", etiqueta: "Derivado a la SISS", tipo: "opcion", opciones: ["No", "Sí"] },
    ],
  },
  HECHO: {
    nombre: "Calidad o hecho",
    campos: [
      { id: "descripcion", etiqueta: "Hecho o control", tipo: "texto" },
      { id: "informadoA", etiqueta: "Informado a", tipo: "texto" },
      { id: "estado", etiqueta: "Estado", tipo: "opcion", opciones: ["Dentro de plazo", "Al día", "Pendiente", "Fuera de plazo"] },
    ],
  },
  FONDO: { nombre: "Fondo de reserva", campos: [{ id: "monto", etiqueta: "Monto", tipo: "entero" }] },
};

export const esSeccion = (s: string): s is Seccion => Object.hasOwn(SECCIONES, s);

export type Datos = Record<string, string | number>;
export type Registro = { id: string; seccion: Seccion; /** «AAAA-MM-DD». */ fecha: string; datos: Datos };
export type Informe = {
  ficha: Ficha;
  /** Los del período, del más antiguo al más nuevo. Sin los fondos. */
  registros: Registro[];
  /** El último fondo de reserva anotado hasta el cierre del período. */
  fondo: number | null;
};

export const esFecha = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

/** Revisa lo escrito contra sus campos. Un campo vacío solo vale si es opcional; con `todoOpcional`, ninguno es obligatorio. */
export function revisar(campos: readonly Campo[], valores: Record<string, unknown>, { todoOpcional = false } = {}) {
  const datos: Datos = {};
  for (const c of campos) {
    const crudo = String(valores?.[c.id] ?? "").trim();
    if (!crudo) {
      if (todoOpcional || c.opcional) continue;
      return { ok: false as const, error: `Falta: ${c.etiqueta}.` };
    }
    const mal = { ok: false as const, error: `Revisa: ${c.etiqueta}.` };
    if (c.tipo === "entero") {
      // Se acepta escrito con puntos de miles: «1.250».
      const limpio = crudo.replace(/[.\s$]/g, "");
      if (!/^\d{1,10}$/.test(limpio) || Number(limpio) > 2_000_000_000) return mal;
      datos[c.id] = Number(limpio);
    } else if (c.tipo === "decimal") {
      const limpio = crudo.replace(",", ".");
      if (!/^\d{1,6}(\.\d{1,2})?$/.test(limpio)) return mal;
      datos[c.id] = Number(limpio);
    } else if (c.tipo === "opcion") {
      if (!c.opciones!.includes(crudo)) return mal;
      datos[c.id] = crudo;
    } else if (c.tipo === "fecha") {
      if (!esFecha(crudo)) return mal;
      datos[c.id] = crudo;
    } else datos[c.id] = crudo.slice(0, 80);
  }
  return { ok: true as const, datos };
}

/** `horasDelPeriodo`: las que ya pasaron. La continuidad es la parte con agua, sin ponderar por arranques. */
export function resumenInterrupciones(registros: Registro[], horasDelPeriodo: number) {
  const lista = registros.filter((r) => r.seccion === "INTERRUPCION");
  const horas = lista.reduce((s, r) => s + Number(r.datos.horas), 0);
  return {
    lista,
    horas,
    programadas: lista.filter((r) => r.datos.tipo === "Programada y avisada").length,
    continuidad: lista.length && horasDelPeriodo > 0 ? Math.max(0, 100 - (horas / horasDelPeriodo) * 100) : null,
  };
}

const dias = (desde: string, hasta: string) => (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000;

export function resumenReclamos(registros: Registro[]) {
  const lista = registros.filter((r) => r.seccion === "RECLAMO");
  const contar = (campo: string) => {
    const mapa = new Map<string, number>();
    for (const r of lista) mapa.set(String(r.datos[campo]), (mapa.get(String(r.datos[campo])) ?? 0) + 1);
    return [...mapa].sort((a, b) => b[1] - a[1]);
  };
  const respondidos = lista.filter((r) => r.datos.respuesta);
  return {
    total: lista.length,
    porMotivo: contar("motivo"),
    respondidos: respondidos.length,
    diasPromedio: respondidos.length ? respondidos.reduce((s, r) => s + dias(r.fecha, String(r.datos.respuesta)), 0) / respondidos.length : null,
    derivados: lista.filter((r) => r.datos.derivado === "Sí").length,
    canal: contar("canal")[0]?.[0] ?? null,
  };
}

export const presionCumple = (d: Datos) => Number(d.lectura) >= Number(d.minimo) && Number(d.lectura) <= Number(d.maximo);
