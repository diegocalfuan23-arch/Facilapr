import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { rutaParadas, rutas, socios } from "@/lib/db/schema";
import { clavePersona } from "@/lib/personas";
import type { PersonaConArranques, SiguienteNumero } from "@/lib/arranques-comun";

export * from "@/lib/arranques-comun";

const comoNumero = (n: string | null) => (n && /^\d+$/.test(n) ? Number(n) : Number.MAX_SAFE_INTEGER);

/**
 * Los titulares del comité con sus arranques activos: cada fila de Socios es un arranque, y las filas con el mismo RUT
 * son de la misma persona. El sector de un arranque es la ruta en que está.
 */
export async function listarPersonasConArranques(aprId: string): Promise<{ personas: PersonaConArranques[]; siguiente: SiguienteNumero }> {
  const [filas, paradas] = await Promise.all([
    db
      .select({ id: socios.id, nombre: socios.nombre, rut: socios.rut, numero: socios.numeroCliente, tipo: socios.tipo, uso: socios.uso, direccion: socios.direccion, medidor: socios.medidor, activo: socios.activo, lat: socios.lat, lng: socios.lng })
      .from(socios)
      .where(eq(socios.aprId, aprId))
      .orderBy(asc(socios.nombre)),
    db
      .select({ socioId: rutaParadas.socioId, ruta: rutas.nombre })
      .from(rutaParadas)
      .innerJoin(rutas, eq(rutaParadas.rutaId, rutas.id))
      .where(and(eq(rutas.aprId, aprId), eq(rutas.archivada, false)))
      .orderBy(asc(rutas.nombre)),
  ]);

  const sectorDe = new Map<string, string>();
  for (const p of paradas) if (!sectorDe.has(p.socioId)) sectorDe.set(p.socioId, p.ruta);

  const porClave = new Map<string, PersonaConArranques>();
  const mayor: SiguienteNumero = { SOCIO: 0, USUARIO: 0 };
  for (const f of filas) {
    if (f.numero && /^\d{1,15}$/.test(f.numero)) mayor[f.tipo] = Math.max(mayor[f.tipo], Number(f.numero));
    if (!f.activo) continue;
    const clave = clavePersona(f);
    const persona = porClave.get(clave) ?? { clave, nombre: f.nombre, rut: f.rut, tipo: f.tipo, arranques: [] };
    persona.arranques.push({ id: f.id, numero: f.numero, tipo: f.tipo, uso: f.uso, direccion: f.direccion, medidor: f.medidor, sector: sectorDe.get(f.id) ?? null, lat: f.lat, lng: f.lng });
    porClave.set(clave, persona);
  }
  const personas = [...porClave.values()];
  for (const p of personas) p.arranques.sort((a, b) => comoNumero(a.numero) - comoNumero(b.numero));
  return { personas, siguiente: { SOCIO: mayor.SOCIO + 1, USUARIO: mayor.USUARIO + 1 } };
}
