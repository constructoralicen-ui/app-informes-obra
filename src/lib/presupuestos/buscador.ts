import { claveTexto } from "./texto";

/**
 * Buscador para escribir poco y sin ser exacto: encuentra por partes de palabras, en cualquier orden, en singular o
 * plural, con errores de tipeo y también por el rubro. Devuelve todo lo que corresponde, de lo más a lo menos parecido.
 */

const CONECTORES = new Set("de del la el los las en y o a con por para un una al".split(" "));

/** Palabras que en obra se usan para lo mismo. */
const EQUIVALENTES = [
  ["durlock", "yeso"],
  ["cano", "caneria", "tuberia"],
  ["bacha", "pileta", "lavatorio", "vanitory"],
  ["canilla", "griferia"],
  ["luz", "luminaria", "iluminacion", "lampara"],
  ["enchufe", "toma", "tomacorriente"],
  ["pared", "muro", "tabique", "mamposteria"],
  ["hormigon", "concreto"],
  ["telgopor", "eps", "poliestireno"],
  ["split", "aire"],
  ["placard", "ropero", "vestidor"],
];

/** Iguala lo que suena igual: "porcellanato" y "porcelanato", "revoke" y "revoque", "sócalo" y "zócalo". */
const sonido = (p: string) =>
  // En las cortas la "v" y la "b" se dejan como están: "vano" no es "baño"
  (p.length > 5 ? p.replace(/v/g, "b") : p)
    .replace(/qu(?=[ei])/g, "k")
    .replace(/c(?=[ei])|z/g, "s")
    .replace(/c(?!h)/g, "k")
    .replace(/(^|[^c])h/g, "$1")
    .replace(/([a-z])\1/g, "$1");
const partes = (s: string) => claveTexto(s).split(/[^a-z0-9]+/).filter(Boolean).map(sonido);
/** Sin plural ni género: "cerámicos" y "cerámica" quedan iguales. */
const raiz = (p: string) => (p.length > 4 ? p.replace(/(es|s)$/, "").replace(/[aoe]$/, "") : p);
const FAMILIAS = EQUIVALENTES.map((g) => new Set(g.map((p) => raiz(sonido(p)))));

/** Cambios de letras para pasar de lo escrito al comienzo de la palabra (puede estar a medio escribir). */
export function errores(escrito: string, palabra: string) {
  let anterior: number[] = [];
  let fila = Array.from({ length: palabra.length + 1 }, (_, j) => j);
  for (let i = 1; i <= escrito.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= palabra.length; j++) {
      nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + Number(escrito[i - 1] !== palabra[j - 1]));
      // Dos letras cambiadas de lugar cuentan como un solo error
      if (i > 1 && j > 1 && escrito[i - 1] === palabra[j - 2] && escrito[i - 2] === palabra[j - 1]) nueva[j] = Math.min(nueva[j], anterior[j - 2] + 1);
    }
    anterior = fila;
    fila = nueva;
  }
  return Math.min(...fila);
}

/** Cuánto se parece una palabra escrita a una de la lista, de 0 (nada) a 1 (la misma). */
function parecidoPalabra(b: string, p: string) {
  if (p === b) return 1;
  const [rb, rp] = [raiz(b), raiz(p)];
  if (rb === rp) return 0.95;
  if (p.startsWith(b)) return 0.9;
  if (/\d/.test(b)) return 0; // Un número es ese o es otro
  if (rb.length > 2 && p.startsWith(rb)) return 0.85;
  if (b.length > 2 && p.includes(b)) return 0.7;
  // "pintar" encuentra "pintura"; "demoler", "demolición"
  const verbo = b.length > 5 && /[aei]r$/.test(b) ? b.slice(0, -2) : null;
  if (verbo && p.startsWith(verbo)) return 0.6;
  if (b.length > 6 && p[0] === b[0] && errores(b, p) <= (b.length > 8 ? 2 : 1)) return 0.5;
  if (FAMILIAS.some((f) => f.has(rb) && f.has(rp))) return 0.4;
  return 0;
}

/** Con cuántas se completa el listado cuando solo coincide una parte de lo escrito. */
const PARCIALES = 30;

export function crearBuscador<T extends { nombre: string; rubro?: string | null }>(lista: T[]) {
  const indice = lista.map((x) => ({ x, nombre: partes(x.nombre), rubro: partes(x.rubro ?? "") }));
  const vocabulario = [...new Set(indice.flatMap((d) => [...d.nombre, ...d.rubro]))];

  /** Palabras de la lista que corresponden a una escrita, con su parecido. */
  const corresponden = (b: string) => {
    const r = new Map<string, number>();
    for (const p of vocabulario) {
      const v = parecidoPalabra(b, p);
      if (v) r.set(p, v);
    }
    // En una palabra corta un error de tipeo se confunde con otra palabra: solo se prueba si no hubo nada
    if (!r.size && b.length > 3 && !/\d/.test(b)) for (const p of vocabulario) if (errores(b, p) <= 1) r.set(p, 0.5);
    return r;
  };

  /** Primero lo que tiene todas las palabras escritas y después lo que tiene las más importantes. */
  return (texto: string, rubroPreferido?: string | null): T[] => {
    const buscadas = [...new Set(partes(texto))].filter((p) => !CONECTORES.has(p) && (p.length > 1 || /\d/.test(p)));
    if (!buscadas.length) return [];
    const preferido = partes(rubroPreferido ?? "").join(" ");
    const mapas = buscadas.map(corresponden);
    const valores = indice.map((d) =>
      mapas.map((m) => Math.max(0, ...d.nombre.map((p) => m.get(p) ?? 0), ...d.rubro.map((p) => (m.get(p) ?? 0) / 2))),
    );
    // Las palabras raras ("cielorraso") pesan más que las que se repiten en toda la lista ("provisión")
    const pesos = buscadas.map((_, i) => Math.min(3, Math.log(1 + lista.length / (1 + valores.filter((v) => v[i]).length))));
    const total = pesos.reduce((a, b) => a + b, 0);

    const puntuadas = indice
      .map((d, n) => {
        const v = valores[n];
        return {
          x: d.x,
          completa: v.every(Boolean),
          cubre: pesos.reduce((a, p, i) => a + (v[i] ? p : 0), 0) / total,
          puntos:
            pesos.reduce((a, p, i) => a + p * v[i], 0) / total +
            (preferido && d.rubro.join(" ") === preferido ? 0.1 : 0) -
            d.nombre.length / 500, // a igual parecido, primero la más corta
        };
      })
      .sort((a, b) => b.puntos - a.puntos);
    const completas = puntuadas.filter((p) => p.completa);
    const minimo = completas.length ? 0.5 : 0.35;
    return [...completas, ...puntuadas.filter((p) => !p.completa && p.cubre >= minimo).slice(0, PARCIALES)].map((p) => p.x);
  };
}
