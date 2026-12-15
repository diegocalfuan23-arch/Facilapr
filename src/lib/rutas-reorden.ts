import { ordenPorCaminos, redDeCaminos } from "@/lib/caminos";
import { ordenarPorCercania } from "@/lib/rutas-comun";

type Pos = { lat: number; lng: number };

/**
 * Cuando alguien mueve una parada, lo que ya ordenó a mano (hasta esa parada) se respeta y las que siguen se reacomodan
 * para que cada una sea la más cercana a la anterior, por los caminos del sector; sin caminos, en línea recta. Las
 * que no tienen ubicación quedan al final. Devuelve la misma lista si no hay nada que mejorar.
 */
export async function reordenarDesde(ids: string[], desde: number, posDe: (id: string) => Pos | undefined): Promise<string[]> {
  const fijas = ids.slice(0, desde + 1);
  const resto = ids.slice(desde + 1);
  // El punto de partida es la última parada ya ubicada de las que se respetan.
  const inicio = [...fijas].reverse().find((id) => posDe(id));
  const ubicadas = resto.filter((id) => posDe(id));
  if (!inicio || ubicadas.length < 2) return ids;
  const sinUbicar = resto.filter((id) => !posDe(id));

  const puntos = [inicio, ...ubicadas].map((id) => ({ id, ...posDe(id)! }));
  let orden: string[];
  try {
    const red = await redDeCaminos(puntos);
    orden = ordenPorCaminos(red, puntos).map((i) => puntos[i].id);
  } catch {
    orden = ordenarPorCercania(puntos.map((p) => p.id), puntos);
  }
  const nuevo = [...fijas, ...orden.filter((id) => id !== inicio), ...sinUbicar];
  return nuevo.length === ids.length ? nuevo : ids;
}
