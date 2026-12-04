/**
 * Un socio (persona) puede tener varios arranques, y cada arranque tiene un solo titular. En la base cada fila
 * de Socio es un arranque; la persona se reconoce por el RUT, igual que en el portal. Sin RUT, la fila cuenta
 * como una persona aparte. El plan y el padrón cuentan personas.
 */
export const clavePersona = (s: { id: string; rut: string | null }) => (s.rut ? `rut:${s.rut}` : `id:${s.id}`);

export function contarPersonas(filas: { id: string; rut: string | null }[]) {
  return new Set(filas.map(clavePersona)).size;
}

/** Cuántos arranques tiene cada persona, por clave. */
export function arranquesPorPersona(filas: { id: string; rut: string | null }[]) {
  const n = new Map<string, number>();
  for (const f of filas) n.set(clavePersona(f), (n.get(clavePersona(f)) ?? 0) + 1);
  return n;
}
