import type { CampoFicha, Ficha } from "@/lib/fichas";
import { claveTexto } from "@/lib/presupuestos/texto";

/** Un proveedor del directorio, con los rubros que tiene cargados. */
export interface ProveedorConRubro { nombre: string; rubros: string[] }

/** El valor de un campo del directorio como se lee en pantalla. */
export function textoDe(c: CampoFicha, valor: string | undefined): string {
  if (!valor) return "";
  const opcion = (id: string) => c.opciones.find((o) => o.id === id)?.nombre ?? "";
  switch (c.tipo) {
    case "drop_down": return opcion(valor);
    case "labels": return valor.split(",").map(opcion).join(", ");
    case "checkbox": return "Sí";
    case "date": return valor.split("-").reverse().join("/");
    case "currency": return Number(valor).toLocaleString("es-AR");
    default: return valor;
  }
}

/** Cada valor de un campo por separado: las etiquetas pueden ser varias. */
export const textosDe = (c: CampoFicha, valor: string | undefined) => (c.tipo === "labels" ? (valor ?? "").split(",") : [valor]).map((v) => textoDe(c, v).trim());

/** Un campo de la lista de ClickUp, buscado por su nombre. */
export function campoDe(campos: CampoFicha[], nombre: string) {
  const buscado = claveTexto(nombre);
  return campos.find((c) => claveTexto(c.nombre).startsWith(buscado)) ?? campos.find((c) => claveTexto(c.nombre).includes(buscado));
}

const palabras = (s: string) => claveTexto(s).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Busca en el directorio a cada contratista, que en ClickUp son listas separadas y se escriben distinto. Vale el mismo
 * nombre o, si hay uno solo posible, el que tiene todas las palabras del otro ("Sismat" y "Sismat SRL").
 */
export function buscadorDirectorio<T extends { nombre: string }>(directorio: T[]) {
  const indice = directorio.map((x) => ({ x, partes: new Set(palabras(x.nombre)) })).filter((d) => d.partes.size);
  const exactos = new Map(indice.map((d) => [[...d.partes].join(" "), d.x]));
  return (nombre: string): T | undefined => {
    const buscadas = new Set(palabras(nombre));
    if (!buscadas.size) return undefined;
    const exacto = exactos.get([...buscadas].join(" "));
    if (exacto) return exacto;
    const parecidos = indice.filter(({ partes }) => {
      const [chico, grande] = partes.size < buscadas.size ? [partes, buscadas] : [buscadas, partes];
      return [...chico].every((p) => grande.has(p));
    });
    return parecidos.length === 1 ? parecidos[0].x : undefined;
  };
}

export interface GrupoContratistas { rubro: string; nombres: string[] }

/** Los contratistas separados por el rubro que tienen en el directorio. Con varios rubros, uno aparece en cada uno. */
export function agruparContratistas(contratistas: string[], directorio: ProveedorConRubro[]) {
  const buscar = buscadorDirectorio(directorio);
  const grupos = new Map<string, GrupoContratistas>();
  const sinRubro: string[] = [];
  for (const nombre of contratistas) {
    const rubros = buscar(nombre)?.rubros ?? [];
    if (!rubros.length) sinRubro.push(nombre);
    for (const rubro of rubros) {
      const grupo = grupos.get(claveTexto(rubro));
      if (grupo) grupo.nombres.push(nombre);
      else grupos.set(claveTexto(rubro), { rubro, nombres: [nombre] });
    }
  }
  return { grupos: [...grupos.values()].sort((a, b) => a.rubro.localeCompare(b.rubro, "es")), sinRubro };
}

export const tieneValor = (f: Ficha | undefined, campo: CampoFicha) => !!f && textosDe(campo, f.valores[campo.id]).some(Boolean);
