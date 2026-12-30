// Copia en este dispositivo (localStorage) de lo escrito que todavía no se guardó en la base. Se escribe en el momento,
// así queda aunque se cierre la app de golpe o no haya señal. Las fotos y audios van aparte, en borrador.ts.

const PREFIJO = "licen-sin-guardar:";
const DIAS = 30;

export interface Respaldo<T> {
  datos: T;
  /** Versión guardada en la base sobre la que se hicieron los cambios. */
  base: string | null;
  /** Cuándo se escribió (ms). */
  hora: number;
}

export function leerRespaldo<T>(clave: string): Respaldo<T> | null {
  try {
    const r = JSON.parse(localStorage.getItem(PREFIJO + clave) ?? "null") as Respaldo<T> | null;
    if (r && Date.now() - r.hora > DIAS * 86400000) {
      borrarRespaldo(clave);
      return null;
    }
    return r;
  } catch {
    return null;
  }
}

/** Devuelve si se pudo guardar (el navegador puede no tener lugar). */
export function guardarRespaldo<T>(clave: string, datos: T, base: string | null = null): boolean {
  const texto = JSON.stringify({ datos, base, hora: Date.now() } satisfies Respaldo<T>);
  try {
    localStorage.setItem(PREFIJO + clave, texto);
    return true;
  } catch {
    return false;
  }
}

export function borrarRespaldo(clave: string) {
  try {
    localStorage.removeItem(PREFIJO + clave);
  } catch {}
}

/** Texto igual para dos datos que solo difieren en lo que la base acomoda al guardar: orden, espacios y vacíos. */
export function huella(x: unknown): string {
  const ordenar = (v: unknown): unknown => {
    if (typeof v === "string") return v.trim();
    if (Array.isArray(v)) {
      const id = (o: unknown) => String((o as { key?: string; id?: string } | null)?.key ?? (o as { id?: string } | null)?.id ?? "");
      return v.map(ordenar).sort((a, b) => id(a).localeCompare(id(b)));
    }
    if (v && typeof v === "object")
      return Object.fromEntries(
        Object.entries(v).map(([k, y]) => [k, ordenar(y)] as const).filter(([, y]) => y != null && y !== "").sort(([a], [b]) => (a < b ? -1 : 1)),
      );
    return v;
  };
  return JSON.stringify(ordenar(x));
}
