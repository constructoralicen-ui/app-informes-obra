import { claveTexto } from "@/lib/presupuestos/texto";

/** De qué obra son las subobras según cómo empieza su nombre (relaciones que pasó Licen el 29/12/2026). Manda sobre la guía Excel. */
const POR_PREFIJO: { subobra: RegExp; obra: RegExp }[] = [
  { subobra: /^ht_/, obra: /predio hotel/ },
  { subobra: /^hts(pa)?_/, obra: /^smr spa/ }, // en ClickUp figuran como HTSPA_
  { subobra: /^cs_/, obra: /clinica caseros/ },
  { subobra: /^pqm_/, obra: /quimicos merlo/ },
  { subobra: /^mdl_/, obra: /mar?ques del lago/ },
  { subobra: /^mdq_/, obra: /mar?ques del? mar\b/ },
  { subobra: /^gc_/, obra: /^smr gc\b/ },
  { subobra: /^pd_/, obra: /^smr pd\b/ },
  { subobra: /^pm_/, obra: /muni malvinas/ },
  { subobra: /^csm_/, obra: /club san marcos/ },
  { subobra: /^pol_/, obra: /^som polideportivo/ },
];

const limpiar = (s: string) => claveTexto(s).replace(/[^a-z0-9]+/g, " ").trim();
const prefijo = (s: string) => claveTexto(s).match(/^([a-z0-9]+)_/)?.[1];

/**
 * Separa las subobras de una obra (`propias`) de las que no se sabe de qué obra son (`otras`).
 * `nombresObra`: cómo se llama en la app y en ClickUp. Una subobra nueva que la guía no conoce va con las que
 * empiezan igual, si son todas de una misma obra.
 */
export function subobrasDe(lista: { nombre: string; obra: string | null }[], nombresObra: (string | null | undefined)[]) {
  const estas = nombresObra.filter((x): x is string => !!x).map(limpiar);
  const obrasDelPrefijo = new Map<string, Set<string>>();
  for (const s of lista) {
    const p = prefijo(s.nombre);
    if (p && s.obra) obrasDelPrefijo.set(p, (obrasDelPrefijo.get(p) ?? new Set()).add(limpiar(s.obra)));
  }
  const propias = new Set<string>();
  const otras = new Set<string>();
  for (const s of lista) {
    const fija = POR_PREFIJO.find((r) => r.subobra.test(claveTexto(s.nombre)));
    const iguales = obrasDelPrefijo.get(prefijo(s.nombre) ?? "");
    const obra = s.obra ? limpiar(s.obra) : iguales?.size === 1 ? [...iguales][0] : null;
    if (fija ? estas.some((o) => fija.obra.test(o)) : obra && estas.includes(obra)) propias.add(s.nombre);
    else if (!fija && !obra) otras.add(s.nombre);
  }
  return { propias: [...propias], otras: [...otras] };
}

/** SubObra elegida al cargar: por número de recuadro ("1", "2"...), "general" o "todas" (la obra se eligió después). */
export type SubobrasElegidas = Record<string, string>;
