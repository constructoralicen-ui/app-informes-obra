/** "06 - Mampostería" → ["06", "Mampostería"]. Sin número: ["", nombre]. */
export function partirRubro(rubro: string): readonly [string, string] {
  const m = rubro.match(/^\s*(\d+)\s*[-–]\s*(.*)$/);
  return m ? [m[1], m[2]] : ["", rubro];
}

/** Agrupa tareas por rubro, en el mismo orden que el PDF ("Otros" al final). */
export function agruparPorRubro<T extends { rubro: string | null }>(tareas: T[]): [string, T[]][] {
  const grupos = new Map<string, T[]>();
  for (const t of tareas) {
    const r = t.rubro?.trim() || "Otros";
    grupos.set(r, [...(grupos.get(r) ?? []), t]);
  }
  return [...grupos.entries()].sort(([a], [b]) =>
    a === "Otros" ? 1 : b === "Otros" ? -1 : a.localeCompare(b, "es", { numeric: true }),
  );
}
