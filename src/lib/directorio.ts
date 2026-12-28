import type { CampoFicha, Ficha } from "@/lib/fichas";
import { crearBuscador } from "@/lib/presupuestos/buscador";
import { opcionParecida } from "@/lib/presupuestos/parecidas";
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

export interface OpcionProveedor { nombre: string; grupo: string; /** Rubros, cuando no se ven en el grupo. */ detalle?: string }

/** Cuántos de los que no son contratistas se muestran: el directorio puede tener miles. */
const OTROS = 20;

/**
 * Proveedores para elegir en una comparativa. Sin nada escrito, todos los contratistas por rubro, con el de la
 * comparativa primero; con texto, los que se parecen por nombre o rubro y después los `conocidos` que no son contratistas.
 */
export function buscadorProveedores(contratistas: string[], directorio: ProveedorConRubro[], conocidos: string[]) {
  const enDirectorio = buscadorDirectorio(directorio);
  const aBuscar = (nombre: string, rubros: string[]) => ({ nombre, rubros, rubro: rubros.join(" ") });
  const propios = contratistas.map((nombre) => aBuscar(nombre, enDirectorio(nombre)?.rubros ?? []));
  const claves = new Set(contratistas.map(claveTexto));
  const rubrosDe = new Map(directorio.map((d) => [claveTexto(d.nombre), d.rubros]));
  const otros = conocidos.filter((n) => !claves.has(claveTexto(n))).map((nombre) => aBuscar(nombre, rubrosDe.get(claveTexto(nombre)) ?? []));
  const [enPropios, enOtros] = [crearBuscador(propios), crearBuscador(otros)];

  const grupos = new Map<string, { rubro: string; nombres: string[] }>();
  for (const { nombre, rubros } of propios)
    for (const rubro of rubros.length ? rubros : [""]) {
      const grupo = grupos.get(claveTexto(rubro));
      if (grupo) grupo.nombres.push(nombre);
      else grupos.set(claveTexto(rubro), { rubro, nombres: [nombre] });
    }
  const porRubro = [...grupos.values()].sort((a, b) => Number(!a.rubro) - Number(!b.rubro) || a.rubro.localeCompare(b.rubro, "es"));
  const conRubro = porRubro.filter((g) => g.rubro).map((g) => g.rubro);

  return (texto: string, rubro: string): OpcionProveedor[] => {
    const t = claveTexto(texto);
    if (!t) {
      const preferido = rubro ? opcionParecida(rubro, conRubro) : null;
      return [...porRubro]
        .sort((a, b) => Number(b.rubro === preferido) - Number(a.rubro === preferido))
        .flatMap((g) => g.nombres.map((nombre) => ({ nombre, grupo: g.rubro || (conRubro.length ? "Sin rubro" : "Contratistas") })));
    }
    // Con una sola letra, los que tienen alguna palabra que empieza así
    const empieza = (x: { nombre: string }) => palabras(x.nombre).some((p) => p.startsWith(t));
    const opcion = (grupo: string) => (x: (typeof propios)[number]): OpcionProveedor => ({ nombre: x.nombre, grupo, detalle: x.rubros.join(", ") });
    return [
      ...(t.length === 1 ? propios.filter(empieza) : enPropios(texto, rubro)).map(opcion("Contratistas")),
      ...(t.length === 1 ? otros.filter(empieza) : enOtros(texto, rubro)).slice(0, OTROS).map(opcion("Otros proveedores")),
    ];
  };
}

export const tieneValor = (f: Ficha | undefined, campo: CampoFicha) => !!f && textosDe(campo, f.valores[campo.id]).some(Boolean);
