import { listadoMateriales, type ConsumoMaterial, type Item, type LineaMaterial } from "./calculo";
import { opcionParecida } from "./parecidas";

/** Formulario de ClickUp para pedir materiales. */
const FORMULARIO = "https://forms.clickup.com/90132356183/f/2ky4x72q-14093/BPBC4U0S9H1WYMF9VT";

/**
 * Título de cada pregunta en el formulario. ClickUp precarga una pregunta solo si el título coincide
 * exactamente (mayúsculas y tildes incluidas) y, en las listas desplegables, si el valor es una de sus opciones.
 */
const PREGUNTAS = { obra: "OBRA", rubro: "RUBRO", encargado: "ENCARGADO" } as const;

/** Lo que no depende de las tareas del presupuesto, con los nombres que usa ClickUp. */
export interface DatosPedido {
  obra: string | null;
  encargado: string | null;
  /** Opciones de RUBRO en ClickUp (de la guía importada). */
  rubros: string[];
}

/** Enlace al formulario con obra, encargado y el rubro que más materiales tiene. */
export function enlacePedido(d: DatosPedido, items: Item[], consumos: ConsumoMaterial[]) {
  const rubro = rubroConMasMateriales(items, consumos);
  const valores = { obra: d.obra, rubro: rubro && (opcionParecida(rubro, d.rubros) ?? rubro), encargado: d.encargado };
  const partes = (Object.keys(PREGUNTAS) as (keyof typeof PREGUNTAS)[])
    .filter((k) => valores[k])
    .map((k) => `${encodeURIComponent(PREGUNTAS[k])}=${encodeURIComponent(valores[k]!)}`);
  return partes.length ? `${FORMULARIO}?${partes.join("&")}` : FORMULARIO;
}

/** El listado como texto, para pegar en el pedido. */
export const textoMateriales = (lineas: LineaMaterial[]) =>
  lineas.map((l) => `- ${l.material}: ${l.comprar.toLocaleString("es-AR", { maximumFractionDigits: 2 })} ${l.unidad}`).join("\n");

/** Rubro del presupuesto que más materiales distintos aporta al listado. */
export function rubroConMasMateriales(items: Item[], consumos: ConsumoMaterial[]): string | null {
  const porRubro = new Map<string, Item[]>();
  for (const i of items) if (i.rubro_nombre) porRubro.set(i.rubro_nombre, [...(porRubro.get(i.rubro_nombre) ?? []), i]);
  let mejor: { rubro: string; n: number } | null = null;
  for (const [rubro, lista] of porRubro) {
    const n = listadoMateriales(lista, consumos).length;
    if (n && (!mejor || n > mejor.n)) mejor = { rubro, n };
  }
  return mejor?.rubro ?? null;
}
