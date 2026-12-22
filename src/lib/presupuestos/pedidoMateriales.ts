import { listadoMateriales, type ConsumoMaterial, type Item, type LineaMaterial } from "./calculo";
import { opcionParecida } from "./parecidas";

/** Formulario de ClickUp para pedir materiales. */
const FORMULARIO = "https://forms.clickup.com/90132356183/f/2ky4x72q-14093/BPBC4U0S9H1WYMF9VT";

/**
 * Título de cada pregunta en el formulario. ClickUp precarga una pregunta solo si el título coincide
 * exactamente (mayúsculas y tildes incluidas) y, en las listas desplegables, si el valor es una de sus opciones.
 */
export const PREGUNTAS = {
  titulo: "Descripcion",
  obra: "Obra",
  rubro: "Rubro",
  encargado: "Encargado",
  listado: "Descripcion del Pedido",
} as const;

/** ClickUp rechaza los enlaces de más de unos 8.000 caracteres (error 414). */
const LARGO_MAXIMO = 7500;

/** Lo que no depende de las tareas del presupuesto, con los nombres que usa ClickUp. */
export interface DatosPedido {
  obra: string | null;
  encargado: string | null;
  /** Opciones de Rubro en ClickUp. */
  rubros: string[];
  /** Algo que la persona tiene que completar a mano en el formulario. */
  aviso: string | null;
}

/** Enlace al formulario con el listado, la obra, el encargado y el rubro que más materiales tiene. */
export function enlacePedido(d: DatosPedido, titulo: string, items: Item[], consumos: ConsumoMaterial[]) {
  const rubro = rubroConMasMateriales(items, consumos);
  const lineas = listadoMateriales(items, consumos).map(textoLinea);
  const valores = {
    titulo: titulo.trim().replace(/^Presupuesto\b/, "Materiales") || "Pedido de materiales",
    obra: d.obra,
    rubro: rubro && (d.rubros.length ? opcionParecida(rubro, d.rubros) : rubro),
    encargado: d.encargado,
  };
  const base = `${FORMULARIO}?${(Object.keys(valores) as (keyof typeof valores)[])
    .filter((k) => valores[k])
    .map((k) => `${codificar(PREGUNTAS[k])}=${codificar(valores[k]!)}`)
    .join("&")}`;
  if (!lineas.length) return base;
  // Si con casillas no entra, va como texto, que ocupa la mitad; si tampoco, se pega a mano
  return (
    [conCasillas(lineas), comoTexto(lineas)].map((v) => `${base}&${codificar(PREGUNTAS.listado)}=${codificar(v)}`).find((e) => e.length <= LARGO_MAXIMO) ?? base
  );
}

/**
 * "Descripcion del Pedido" es la descripción de la tarea de ClickUp: ignora el texto común y solo acepta
 * el formato de su editor (Delta de Quill), que además permite casillas para tildar.
 */
const conCasillas = (lineas: string[]) =>
  JSON.stringify({ ops: lineas.flatMap((l) => [{ insert: l }, { insert: "\n", attributes: { list: "unchecked" } }]) });
const comoTexto = (lineas: string[]) => JSON.stringify({ ops: [{ insert: lineas.map((l) => `☐ ${l}\n`).join("") }] });

/** Como encodeURIComponent, pero deja los signos del JSON que son válidos en un enlace, para que entren más materiales. */
const codificar = (s: string) =>
  encodeURIComponent(s)
    .replace(/%(7B|7D|3A|2C|5B|5D|5C)/g, (x) => decodeURIComponent(x))
    .replace(/%20/g, "+");

const textoLinea = (l: LineaMaterial) => `${l.material}: ${l.comprar.toLocaleString("es-AR", { maximumFractionDigits: 2 })} ${l.unidad}`;

/** El listado como texto, para pegar en el pedido. */
export const textoMateriales = (lineas: LineaMaterial[]) => lineas.map((l) => `- ${textoLinea(l)}`).join("\n");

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
