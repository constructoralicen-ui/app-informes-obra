import { listadoMateriales, type ConsumoMaterial, type Item, type LineaMaterial } from "./calculo";
import { opcionParecida } from "./parecidas";

/** Formulario de ClickUp para pedir materiales. */
const FORMULARIO = "https://forms.clickup.com/90132356183/f/2ky4x72q-14093/BPBC4U0S9H1WYMF9VT";

/**
 * Título de cada pregunta en el formulario. ClickUp precarga una pregunta solo si el título coincide
 * exactamente (mayúsculas y tildes incluidas) y, en las listas desplegables, si el valor es una de sus opciones.
 */
const PREGUNTAS = {
  titulo: "Descripcion",
  obra: "Obra",
  rubro: "Rubro",
  encargado: "Encargado",
  listado: "Descripcion del Pedido",
} as const;

/** Con un enlace más largo el navegador o ClickUp pueden cortarlo: ahí el listado se pega a mano. */
const LARGO_MAXIMO = 6000;

/** Lo que no depende de las tareas del presupuesto, con los nombres que usa ClickUp. */
export interface DatosPedido {
  obra: string | null;
  encargado: string | null;
  /** Opciones de RUBRO en ClickUp (de la guía importada). */
  rubros: string[];
}

/** Enlace al formulario con el listado, la obra, el encargado y el rubro que más materiales tiene. */
export function enlacePedido(d: DatosPedido, titulo: string, items: Item[], consumos: ConsumoMaterial[]) {
  const rubro = rubroConMasMateriales(items, consumos);
  const valores = {
    titulo: titulo.trim().replace(/^Presupuesto\b/, "Materiales") || "Pedido de materiales",
    obra: d.obra,
    rubro: rubro && (opcionParecida(rubro, d.rubros) ?? rubro),
    encargado: d.encargado,
    listado: textoMateriales(listadoMateriales(items, consumos)).replace(/\n/g, "\r\n"),
  };
  const armar = (claves: (keyof typeof PREGUNTAS)[]) =>
    `${FORMULARIO}?${claves
      .filter((k) => valores[k])
      .map((k) => `${encodeURIComponent(PREGUNTAS[k])}=${encodeURIComponent(valores[k]!)}`)
      .join("&")}`;
  const completo = armar(["titulo", "obra", "rubro", "encargado", "listado"]);
  return completo.length <= LARGO_MAXIMO ? completo : armar(["titulo", "obra", "rubro", "encargado"]);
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
