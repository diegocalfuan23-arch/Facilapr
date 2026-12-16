import { marcarSocioDeLabor, registrarNoSePudoLabor } from "@/app/panel/lecturas/rutas-actions";

/**
 * Cola local de las marcas de labor hechas sin señal («hecha» o «no se pudo» con su motivo). La marca queda en el
 * teléfono con la hora en que se hizo y se envía sola cuando vuelve la conexión.
 */
export type MarcaLaborEnCola = { laborId: string; paradaId: string; hecha: boolean; motivo?: string; cuando: number };

const CLAVE = "facilapr-labores-offline";

function leer(): MarcaLaborEnCola[] {
  try {
    const datos: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? "[]");
    return Array.isArray(datos) ? (datos as MarcaLaborEnCola[]) : [];
  } catch {
    return [];
  }
}

function escribir(cola: MarcaLaborEnCola[]) {
  try {
    if (cola.length) localStorage.setItem(CLAVE, JSON.stringify(cola));
    else localStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento: la marca se pierde si se cierra la app antes de tener señal */
  }
}

const mismo = (a: MarcaLaborEnCola, b: MarcaLaborEnCola) => a.laborId === b.laborId && a.paradaId === b.paradaId;

/** Guarda una marca en el teléfono. De un mismo socio en una misma labor solo cuenta la última. */
export function encolarMarcaLabor(m: MarcaLaborEnCola) {
  escribir([...leer().filter((x) => !mismo(x, m)), m]);
}

/** Si el teléfono sabe que no tiene conexión, ni se intenta llamar al servidor. */
export const hayConexion = () => typeof navigator === "undefined" || navigator.onLine !== false;

let enviando = false;

/** Manda al servidor las marcas guardadas en el teléfono. Si no hay conexión, quedan para la próxima. */
export async function enviarMarcasDeLaborPendientes(): Promise<number> {
  if (enviando) return 0;
  enviando = true;
  let enviadas = 0;
  try {
    for (const m of leer()) {
      try {
        const r = m.hecha ? await marcarSocioDeLabor(m.laborId, m.paradaId, true, m.cuando) : await registrarNoSePudoLabor(m.laborId, m.paradaId, m.motivo ?? "");
        // Si el servidor la rechazó (por ejemplo, la labor ya se terminó), no tiene sentido reintentarla.
        escribir(leer().filter((x) => !mismo(x, m)));
        if (r.ok) enviadas++;
      } catch {
        break;
      }
    }
  } finally {
    enviando = false;
  }
  return enviadas;
}
