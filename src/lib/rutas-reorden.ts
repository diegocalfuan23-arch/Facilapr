import { ordenConFijo, redDeCaminos } from "@/lib/caminos";
import { ordenarPorCercania } from "@/lib/rutas-comun";

type Pos = { lat: number; lng: number };

/**
 * Cuando alguien mueve una parada (`movida`, su lugar en la lista), esa parada y la primera se quedan donde están y todo
 * lo demás, antes y después, se reacomoda para acortar el recorrido por los caminos del sector; sin caminos, en línea
 * recta. Las que no tienen ubicación quedan al final. Devuelve la misma lista si no hay nada que mejorar.
 */
export async function reordenarAlrededor(ids: string[], movida: number, posDe: (id: string) => Pos | undefined): Promise<string[]> {
  const ubicadas = ids.filter((id) => posDe(id));
  const sinUbicar = ids.filter((id) => !posDe(id));
  const fijo = ids.slice(0, movida + 1).filter((id) => posDe(id)).length - 1;
  if (ubicadas.length < 3 || fijo < 0 || !posDe(ids[movida])) return ids;

  const puntos = ubicadas.map((id) => ({ id, ...posDe(id)! }));
  let orden: string[];
  try {
    const red = await redDeCaminos(puntos);
    orden = ordenConFijo(red, puntos, fijo).map((i) => puntos[i].id);
  } catch {
    // Sin caminos: en línea recta, solo lo que sigue a la parada movida.
    orden = [...ubicadas.slice(0, fijo + 1), ...ordenarPorCercania(ubicadas.slice(fijo), puntos).slice(1)];
  }
  const nuevo = [...orden, ...sinUbicar];
  return nuevo.length === ids.length ? nuevo : ids;
}
