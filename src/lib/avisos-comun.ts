/** Lo que comparten el servidor y las pantallas de las notificaciones (no toca la base de datos). */

export const CATEGORIAS = ["incidentes", "accesos", "ordenes", "lecturas", "mensajes", "pagos", "boletas"] as const;
export type Categoria = (typeof CATEGORIAS)[number];

export const NOMBRE_CATEGORIA: Record<Categoria, string> = {
  incidentes: "Incidentes",
  accesos: "Accesos",
  ordenes: "Órdenes",
  lecturas: "Lecturas",
  mensajes: "Mensajes",
  pagos: "Pagos",
  boletas: "Boletas",
};

export type Aviso = {
  id: string;
  cat: Categoria;
  titulo: string;
  sub: string;
  /** Cuándo llegó lo último (ms). Si después llega algo más, vuelve a ser nuevo. */
  cuando: number;
  leida: boolean;
  /** Qué dice el botón. */
  accion: string;
  /** Null si quien mira no puede abrir esa pantalla. */
  href: string | null;
  /** Va arriba de todo mientras no se lea. */
  urgente?: boolean;
  /** Algo que ya pasó (un pago…). Lo demás espera una acción y se va solo al resolverlo. */
  evento?: boolean;
};

export type Canal = "panel" | "correo";
export type PreferenciasAvisos = {
  tipos: Record<Categoria, Record<Canal, boolean>>;
  resumen: boolean;
  resumenHora: string;
  silencio: boolean;
  desde: string;
  hasta: string;
  sonido: boolean;
};

/** Los correos parten apagados: nadie recibe uno sin haberlo pedido. */
export const PREFERENCIAS_INICIALES: PreferenciasAvisos = {
  tipos: Object.fromEntries(CATEGORIAS.map((c) => [c, { panel: true, correo: false }])) as PreferenciasAvisos["tipos"],
  resumen: false,
  resumenHora: "08:00",
  silencio: false,
  desde: "22:00",
  hasta: "07:00",
  sonido: true,
};

const horas = (desde: number, hasta: number) => Array.from({ length: hasta - desde + 1 }, (_, i) => `${String(desde + i).padStart(2, "0")}:00`);
export const HORAS = horas(0, 23);
/** El reloj que manda los correos no corre de noche: el resumen solo se ofrece en estas horas. */
export const HORAS_RESUMEN = horas(8, 21);

const HORA_CHILE = new Intl.DateTimeFormat("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago" });
const DIA_CHILE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" });
const FECHA_CHILE = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" });

/** HH:MM en Chile. */
export const horaChile = (ms: number) => HORA_CHILE.format(ms);
/** AAAA-MM-DD en Chile. */
export const diaChile = (ms: number) => DIA_CHILE.format(ms);

export function enSilencio(p: PreferenciasAvisos, ahora = Date.now()) {
  if (!p.silencio || p.desde === p.hasta) return false;
  const h = horaChile(ahora);
  return p.desde < p.hasta ? h >= p.desde && h < p.hasta : h >= p.desde || h < p.hasta;
}

export type Dia = "hoy" | "ayer" | "semana" | "antes";
export function diaDe(ms: number, ahora = Date.now()): Dia {
  const dias = Math.round((Date.parse(diaChile(ahora)) - Date.parse(diaChile(ms))) / 86_400_000);
  return dias <= 0 ? "hoy" : dias === 1 ? "ayer" : dias < 7 ? "semana" : "antes";
}

/** «20:18» si fue hoy o ayer; «12 dic, 02:29» si fue antes. */
export function horaDe(ms: number) {
  const dia = diaDe(ms);
  return dia === "hoy" || dia === "ayer" ? horaChile(ms) : `${FECHA_CHILE.format(ms).replace(".", "")}, ${horaChile(ms)}`;
}

export const urgentes = (xs: Aviso[]) => xs.filter((a) => a.urgente && !a.leida);
