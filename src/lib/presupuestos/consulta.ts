import { crearBuscador } from "./buscador";
import { claveTexto } from "./texto";

/** Una tarea o un material de Consulta de precios. */
export interface Consultable {
  id: string;
  tipo: "Tarea" | "Material";
  nombre: string;
  rubro: string;
  /** Otros datos por los que también se encuentra: código del rubro, subtítulo, proveedor. */
  extra: string;
  unidad: string;
  /** Según lo que se está consultando: mano de obra, material o el total. */
  precio: number | null;
}

/** Todo lo que corresponde a lo escrito, de lo más a lo menos parecido. Lo usan las sugerencias y el resultado, así muestran lo mismo. */
export function buscadorConsulta(lista: Consultable[]) {
  const buscar = crearBuscador(lista.map((x) => ({ nombre: x.nombre, rubro: `${x.rubro} ${x.extra}`, x })));
  return (texto: string): Consultable[] => {
    const t = claveTexto(texto);
    // Con una sola letra, los que tienen alguna palabra que empieza así
    if (t.length === 1) return lista.filter((x) => ` ${claveTexto(x.nombre)}`.includes(` ${t}`));
    return buscar(texto).map((r) => r.x);
  };
}

export interface GrupoConsulta { clave: string; tipo: Consultable["tipo"]; rubro: string; lista: Consultable[] }

/** Por rubro, con las tareas y los materiales aparte. Primero el rubro de lo más parecido. */
export function porRubro(encontrados: Consultable[]): GrupoConsulta[] {
  const grupos = new Map<string, GrupoConsulta>();
  for (const x of encontrados) {
    const clave = `${x.tipo}|${claveTexto(x.rubro)}`;
    const grupo = grupos.get(clave);
    if (grupo) grupo.lista.push(x);
    else grupos.set(clave, { clave, tipo: x.tipo, rubro: x.rubro, lista: [x] });
  }
  return [...grupos.values()];
}
