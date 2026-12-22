import { claveTexto } from "./texto";

/** Comparación por palabras entre las tareas de un informe y las de la lista madre (sin IA). */

const VACIAS = new Set(
  "de del la el los las en y o a con por para un una al sobre segun incluye provision colocacion ejecucion instalacion aplicacion montaje armado".split(" "),
);

/** Palabras con significado, en singular aproximado ("cerámicos" y "cerámico" cuentan igual). */
export function palabras(s: string) {
  return claveTexto(s)
    .split(/[^a-z0-9]+/)
    .filter((p) => p.length > 1 && !VACIAS.has(p))
    .map((p) => (p.length > 4 ? p.replace(/(es|s)$/, "").replace(/[aoe]$/, "") : p));
}

export interface TareaComparable {
  id: string;
  nombre: string;
  rubro: string;
}

/** Devuelve una función que busca las tareas de la madre más parecidas a un texto. */
export function buscadorParecidas(tareas: TareaComparable[]) {
  const indice = tareas.map((t) => ({ id: t.id, nombre: new Set(palabras(t.nombre)), rubro: new Set(palabras(t.rubro)) }));
  const veces = new Map<string, number>();
  for (const t of indice) for (const p of t.nombre) veces.set(p, (veces.get(p) ?? 0) + 1);
  // Las palabras raras ("cielorraso") pesan más que las que se repiten en toda la planilla ("muro")
  const peso = (p: string) => Math.log(1 + (tareas.length + 1) / ((veces.get(p) ?? 0) + 1));
  const suma = (ps: Iterable<string>) => [...ps].reduce((a, p) => a + peso(p), 0);

  return (texto: string, rubro: string | null, cuantas = 3): string[] => {
    const buscadas = new Set(palabras(texto));
    if (!buscadas.size) return [];
    const total = suma(buscadas);
    const delRubro = new Set(palabras(rubro ?? ""));
    return indice
      .map((t) => {
        const comunes = suma([...buscadas].filter((p) => t.nombre.has(p)));
        const parecido = (2 * comunes) / (total + suma(t.nombre) || 1);
        const mismoRubro = [...delRubro].some((p) => t.rubro.has(p));
        return { id: t.id, puntos: parecido ? parecido + (mismoRubro ? 0.1 : 0) : 0 };
      })
      .filter((x) => x.puntos >= 0.25)
      .sort((a, b) => b.puntos - a.puntos)
      .slice(0, cuantas)
      .map((x) => x.id);
  };
}

const UNIDADES_IGUALES: Record<string, string> = {
  "m²": "m2", mt2: "m2", mts2: "m2", "m³": "m3", mt3: "m3", mts3: "m3",
  m: "ml", mt: "ml", mts: "ml", "m.l.": "ml",
  un: "u", "u.": "u", unid: "u", unidad: "u", unidades: "u",
  gl: "gl", global: "gl", "gl.": "gl",
  kgs: "kg", lts: "l", lt: "l", litro: "l", litros: "l",
  hora: "hs", horas: "hs", h: "hs", dias: "dia", bolsas: "bolsa", meses: "mes",
};

/** "M2", "m²" y "mts2" son la misma unidad. */
export function claveUnidad(u: string | null | undefined) {
  // Antes de sacar tildes: NFD no toca "²", y "m²" se resuelve en la tabla
  const t = claveTexto(u ?? "");
  return UNIDADES_IGUALES[t] ?? t;
}

/** La opción de una lista (por ejemplo, de ClickUp) que mejor corresponde a un nombre de rubro. */
export function opcionParecida(nombre: string, opciones: string[]): string | null {
  const n = claveTexto(nombre);
  const exacta = opciones.find((o) => claveTexto(o) === n);
  if (exacta) return exacta;
  const ps = new Set(palabras(nombre));
  const mejor = opciones
    .map((o) => {
      const os = palabras(o);
      const comunes = os.filter((p) => ps.has(p)).length;
      return { o, puntos: comunes ? (2 * comunes) / (os.length + ps.size) : 0 };
    })
    .sort((a, b) => b.puntos - a.puntos)[0];
  return mejor?.puntos ? mejor.o : null;
}

/**
 * La única opción que corresponde a un nombre propio, como el de una obra: igual, o con todas las palabras de uno
 * dentro del otro ("Belgrano 847" → "UTH - BELGRANO 847"). Si hay más de una posible devuelve null: mejor vacío que equivocado.
 */
export function opcionUnica(nombre: string, opciones: string[]): string | null {
  const partes = (s: string) => new Set(claveTexto(s).split(/[^a-z0-9]+/).filter(Boolean));
  const n = partes(nombre);
  if (!n.size) return null;
  const todas = opciones.map((o) => ({ o, p: partes(o) })).filter((x) => x.p.size);
  const incluye = (a: Set<string>, b: Set<string>) => [...b].every((x) => a.has(x));
  for (const candidatas of [
    todas.filter((x) => x.p.size === n.size && incluye(x.p, n)),
    todas.filter((x) => incluye(x.p, n)),
    todas.filter((x) => incluye(n, x.p)),
  ])
    if (candidatas.length) return candidatas.length === 1 ? candidatas[0].o : null;
  return null;
}
