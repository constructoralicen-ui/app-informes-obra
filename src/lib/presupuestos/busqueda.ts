import { claveTexto } from "./texto";

/** Compara por palabras sueltas, en cualquier orden y sin tildes: "hueco 18" encuentra "Ladrillo hueco 18x18x33". */
export function coincide(texto: string, buscado: string) {
  const t = claveTexto(texto);
  return claveTexto(buscado).split(" ").every((p) => t.includes(p));
}

const VACIAS = new Set(["de", "del", "para", "con", "por", "los", "las", "una", "tipo", "bolsa", "cartucho", "interior", "exterior"]);
const palabras = (s: string) =>
  new Set(
    claveTexto(s)
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 2 && !/^\d+$/.test(p) && !VACIAS.has(p))
      .map((p) => p.replace(/(es|s)$/, "")),
  );

/** Parecido entre dos nombres, de 0 (nada) a 1 (las mismas palabras). */
export function parecido(a: string, b: string) {
  const pa = palabras(a);
  const pb = palabras(b);
  if (!pa.size || !pb.size) return 0;
  const comunes = [...pa].filter((p) => pb.has(p)).length;
  return comunes / Math.max(pa.size, pb.size);
}

/** Cuánto del nombre del material aparece en el de la tarea, de 0 a 1. */
export function mencion(material: string, tarea: string) {
  const pm = palabras(material);
  const pt = palabras(tarea);
  return pm.size ? [...pm].filter((p) => pt.has(p)).length / pm.size : 0;
}

/** Número escrito con coma o punto decimal. Vacío = null; si no es un número, NaN. */
export function leerNumero(s: string): number | null {
  let t = s.replace(/[$\s%]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  return Number(t);
}
