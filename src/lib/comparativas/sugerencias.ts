import { coincide } from "@/lib/presupuestos/busqueda";
import { buscadorParecidas } from "@/lib/presupuestos/parecidas";
import { claveTexto } from "@/lib/presupuestos/texto";

export interface PrecioMemoria {
  id: string;
  nombre: string;
  unidad: string | null;
  rubro: string | null;
  precio: number;
  proveedor: string | null;
  ganador: boolean;
  obra_id: string | null;
  obra: string | null;
  fecha: string;
}

/** Tarea de la lista madre con su precio para comparar (ver `precioParaComparar`). Null: no tiene. */
export interface TareaConPrecio { id: string; nombre: string; unidad: string; rubro: string; precio: number | null; origen: string }
export interface MaterialConPrecio { id: string; nombre: string; unidad: string; precio: number }

/**
 * Precio unitario de una tarea de la lista madre para "Precios Licen", sin IVA como todos los que guarda la app.
 * Se compara solo la mano de obra. La excepción son las tareas que solo proveen un material ("Provisión de
 * termotanque"): ahí va el precio del material. Si falta la mano de obra no se reemplaza por el material.
 */
export function precioParaComparar(t: { nombre: string; precio_material: number; precio_mano_obra: number }): Pick<TareaConPrecio, "precio" | "origen"> {
  if (t.precio_mano_obra > 0) return { precio: t.precio_mano_obra, origen: "Lista madre · mano de obra" };
  // "Provisión y colocación de…" lleva trabajo: no es solo un material
  if (/^provisi[oó]n(es)? del? /i.test(t.nombre.trim()))
    return t.precio_material > 0 ? { precio: t.precio_material, origen: "Lista madre · material" } : { precio: null, origen: "Falta el precio en la lista madre" };
  return { precio: null, origen: "Falta la mano de obra en la lista madre" };
}

/** Precio que se puede poner en "Precios Licen", con de dónde sale. */
export interface SugerenciaPrecio {
  clave: string;
  fuente: "Lista madre" | "Preciario de materiales" | "Comparativas anteriores";
  nombre: string;
  unidad: string;
  rubro: string | null;
  /** Null: la tarea existe en la lista madre, pero le falta el precio. */
  precio: number | null;
  /** Lo que queda guardado al lado del precio. */
  origen: string;
  tarea_id: string | null;
  material_id: string | null;
}

const POR_FUENTE = 5;
const SIN_PRECIO = 2;
const fechaLocal = (f: string) => f.split("-").reverse().join("/");

/** Busca en una lista: primero lo que tiene todas las palabras escritas, después lo parecido. */
function buscador<T extends { id: string; nombre: string; rubro?: string | null }>(lista: T[]) {
  const parecidas = buscadorParecidas(lista.map((x) => ({ id: x.id, nombre: x.nombre, rubro: x.rubro ?? "" })));
  const porId = new Map(lista.map((x) => [x.id, x]));
  return (texto: string, rubro: string | null, cuantas: number) => {
    const t = claveTexto(texto);
    const exactas = lista
      .filter((x) => coincide(x.nombre, t))
      .sort((a, b) => Number(claveTexto(b.nombre).startsWith(t)) - Number(claveTexto(a.nombre).startsWith(t)))
      .slice(0, cuantas);
    const vistas = new Set(exactas.map((x) => x.id));
    const resto = exactas.length < cuantas ? parecidas(texto, rubro, cuantas * 2).filter((id) => !vistas.has(id)).map((id) => porId.get(id)!) : [];
    return [...exactas, ...resto].slice(0, cuantas);
  };
}

/** Sugerencias de precio para una tarea: lista madre, preciario de materiales y comparativas anteriores. */
export function buscadorPrecios(madre: TareaConPrecio[], materiales: MaterialConPrecio[], memoria: PrecioMemoria[], obraId: string | null) {
  const enMadre = buscador(madre.filter((t) => t.precio != null));
  // Las que no tienen precio van aparte, para que no les saquen lugar a las que sí
  const enMadreSinPrecio = buscador(madre.filter((t) => t.precio == null));
  const enMateriales = buscador(materiales);
  // Primero las de la misma obra; dentro de cada grupo ya vienen de la más reciente a la más vieja
  const enMemoria = buscador([...memoria.filter((m) => m.obra_id === obraId), ...memoria.filter((m) => m.obra_id !== obraId)]);

  return (texto: string, rubro: string | null): SugerenciaPrecio[] => {
    if (claveTexto(texto).length < 3) return [];
    return [
      ...[...enMadre(texto, rubro, POR_FUENTE), ...enMadreSinPrecio(texto, rubro, SIN_PRECIO)].map((t): SugerenciaPrecio => ({
        clave: `t${t.id}`, fuente: "Lista madre", nombre: t.nombre, unidad: t.unidad, rubro: t.rubro, precio: t.precio,
        origen: t.origen, tarea_id: t.id, material_id: null,
      })),
      ...enMateriales(texto, null, POR_FUENTE).map((m): SugerenciaPrecio => ({
        clave: `m${m.id}`, fuente: "Preciario de materiales", nombre: m.nombre, unidad: m.unidad, rubro: null, precio: Number(m.precio),
        origen: "Preciario de materiales", tarea_id: null, material_id: m.id,
      })),
      ...enMemoria(texto, rubro, POR_FUENTE).map((m): SugerenciaPrecio => ({
        clave: `c${m.id}`, fuente: "Comparativas anteriores", nombre: m.nombre, unidad: m.unidad ?? "", rubro: m.rubro, precio: Number(m.precio),
        origen: `${m.proveedor || "Proveedor"}${m.ganador ? " (ganador)" : ""} · ${m.obra ?? "Sin obra"} · ${fechaLocal(m.fecha)}`,
        tarea_id: null, material_id: null,
      })),
    ];
  };
}
