import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { socios } from "@/lib/db/schema";
import { clavePersona } from "@/lib/personas";
import type { PersonaConArranques, SiguienteNumero } from "@/lib/arranques-comun";

export * from "@/lib/arranques-comun";

const comoNumero = (n: string | null) => (n && /^\d+$/.test(n) ? Number(n) : Number.MAX_SAFE_INTEGER);

/** Las personas del comité con sus arranques: cada fila de Socios es un arranque, y las filas con el mismo RUT son de la misma persona. */
export async function listarPersonasConArranques(aprId: string): Promise<{ personas: PersonaConArranques[]; siguiente: SiguienteNumero }> {
  const filas = await db
    .select({ id: socios.id, nombre: socios.nombre, rut: socios.rut, telefono: socios.telefono, numero: socios.numeroCliente, tipo: socios.tipo, direccion: socios.direccion, activo: socios.activo, lat: socios.lat, lng: socios.lng })
    .from(socios)
    .where(eq(socios.aprId, aprId))
    .orderBy(asc(socios.nombre));

  const porClave = new Map<string, PersonaConArranques>();
  const mayor: SiguienteNumero = { SOCIO: 0, USUARIO: 0 };
  for (const f of filas) {
    if (f.numero && /^\d{1,15}$/.test(f.numero)) mayor[f.tipo] = Math.max(mayor[f.tipo], Number(f.numero));
    const clave = clavePersona(f);
    const persona = porClave.get(clave) ?? { clave, nombre: f.nombre, rut: f.rut, telefono: f.telefono, arranques: [] };
    if (!persona.telefono && f.telefono) persona.telefono = f.telefono;
    persona.arranques.push({ id: f.id, numero: f.numero, tipo: f.tipo, direccion: f.direccion, activo: f.activo, lat: f.lat, lng: f.lng });
    porClave.set(clave, persona);
  }
  const personas = [...porClave.values()];
  for (const p of personas) p.arranques.sort((a, b) => Number(b.activo) - Number(a.activo) || comoNumero(a.numero) - comoNumero(b.numero));
  return { personas, siguiente: { SOCIO: mayor.SOCIO + 1, USUARIO: mayor.USUARIO + 1 } };
}
