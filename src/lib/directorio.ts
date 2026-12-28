import type { CampoFicha, Ficha } from "@/lib/fichas";
import { crearBuscador, errores } from "@/lib/presupuestos/buscador";
import { opcionParecida } from "@/lib/presupuestos/parecidas";
import { claveTexto } from "@/lib/presupuestos/texto";

/** Un proveedor del directorio, con los rubros que tiene cargados. */
export interface ProveedorConRubro { id: string; nombre: string; rubros: string[] }

/** Lo que se guarda en la app de los contratistas, por `claveTexto` del nombre. */
export interface DatosContratistas {
  /** Id de su proveedor en el directorio. */
  vinculos: Record<string, string>;
  /** Rubros elegidos a mano. Valen si el directorio no dice el rubro. */
  asignados: Record<string, string[]>;
}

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
  return campos.find((c) => claveTexto(c.nombre) === buscado) ?? campos.find((c) => claveTexto(c.nombre).startsWith(buscado)) ?? campos.find((c) => claveTexto(c.nombre).includes(buscado));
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

/** El proveedor de cada contratista: el vinculado a mano o, si no hay, el que tiene el mismo nombre. */
export function buscadorVinculado<T extends { id: string; nombre: string }>(directorio: T[], vinculos: DatosContratistas["vinculos"]) {
  const porId = new Map(directorio.map((x) => [x.id, x]));
  const porNombre = buscadorDirectorio(directorio);
  return (contratista: string): T | undefined => porId.get(vinculos[claveTexto(contratista)] ?? "") ?? porNombre(contratista);
}

/** Palabras que no distinguen a una empresa de otra. */
const COMUNES = new Set(["srl", "sa", "sas", "hnos", "hermanos", "e", "y", "de", "del", "la", "el", "los", "las", "hijos"]);
/** Misma palabra, salvo una letra ("Gonzales" y "González"). */
const casiIgual = (a: string, b: string) => a === b || (Math.min(a.length, b.length) > 4 && Math.abs(a.length - b.length) <= 1 && Math.max(errores(a, b), errores(b, a)) <= 1);

/**
 * El proveedor que puede ser un contratista, para proponerlo: lo confirma una persona. Vale el nombre más parecido o,
 * si no hay, el único que lo nombra en otro dato (`otros`), como el contacto. Si dos se parecen igual, no propone.
 */
export function buscadorPropuesta<T extends { nombre: string; otros: string }>(directorio: T[]) {
  const propias = (s: string) => [...new Set(palabras(s).filter((p) => !COMUNES.has(p)))];
  const indice = directorio.map((x) => ({ x, partes: propias(x.nombre), otros: new Set(palabras(x.otros)) }));
  return (nombre: string): T | undefined => {
    const buscadas = propias(nombre);
    if (!buscadas.length) return undefined;
    let mejor = { puntos: 0, xs: [] as T[] };
    for (const { x, partes } of indice) {
      if (!partes.length) continue;
      const comunes = buscadas.filter((b) => partes.some((p) => casiIgual(b, p))).length;
      // "Electro Norte" y "Electronorte"
      const puntos = casiIgual(buscadas.join(""), partes.join("")) ? 1 : (2 * comunes) / (buscadas.length + partes.length);
      if (puntos > mejor.puntos) mejor = { puntos, xs: [x] };
      else if (puntos === mejor.puntos) mejor.xs.push(x);
    }
    // Una sola palabra ("Sur") está en muchos nombres
    if (mejor.puntos >= (buscadas.length === 1 ? 0.9 : 0.6)) return mejor.xs.length === 1 ? mejor.xs[0] : undefined;
    if (buscadas.length < 2) return undefined;
    const nombrado = indice.filter(({ otros }) => buscadas.every((b) => otros.has(b)));
    return nombrado.length === 1 ? nombrado[0].x : undefined;
  };
}

export interface OpcionProveedor { nombre: string; grupo: string; /** Rubros, cuando no se ven en el grupo. */ detalle?: string }

/** Cuántos de los que no son contratistas se muestran: el directorio puede tener miles. */
const OTROS = 20;

/**
 * Proveedores para elegir en una comparativa. Sin nada escrito, todos los contratistas por rubro, con el de la
 * comparativa primero; con texto, los que se parecen por nombre o rubro y después los `conocidos` que no son contratistas.
 */
export function buscadorProveedores(contratistas: string[], directorio: ProveedorConRubro[], { vinculos, asignados }: DatosContratistas, conocidos: string[]) {
  const enDirectorio = buscadorVinculado(directorio, vinculos);
  const aBuscar = (nombre: string, rubros: string[]) => ({ nombre, rubros, rubro: rubros.join(" ") });
  const propios = contratistas.map((nombre) => {
    const rubros = enDirectorio(nombre)?.rubros;
    return aBuscar(nombre, rubros?.length ? rubros : (asignados[claveTexto(nombre)] ?? []));
  });
  const claves = new Set(contratistas.map(claveTexto));
  const suyos = new Map(directorio.map((d) => [claveTexto(d.nombre), d.rubros]));
  const otros = conocidos.filter((n) => !claves.has(claveTexto(n))).map((nombre) => aBuscar(nombre, suyos.get(claveTexto(nombre)) ?? []));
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

/** Rubros de un proveedor del directorio. */
export const rubrosDe = (f: Ficha, campo: CampoFicha) => [...new Set(textosDe(campo, f.valores[campo.id]).filter(Boolean))];
