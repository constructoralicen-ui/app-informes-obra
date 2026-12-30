import type { SupabaseClient } from "@supabase/supabase-js";
import { claveUnidad } from "./parecidas";
import { insertarTareasNuevas } from "./tareasNuevas";
import { claveTexto } from "./texto";

/** Tareas confirmadas en pantalla (de un informe o de un archivo importado) que pasan a ser ítems de un presupuesto. */
export interface FilaConfirmada {
  /** Tarea del informe de la que sale; null si se agregó al confirmar o viene de un archivo. */
  tarea_informe_id: string | null;
  /** Tarea de la lista madre elegida; null si es una tarea nueva. */
  madre_id: string | null;
  nombre: string;
  unidad: string;
  cantidad: number | null;
  ubicacion: string;
  /** Solo para tareas nuevas o modificadas. */
  rubro_id: string | null;
  precio_material: number | null;
  precio_mano_obra: number | null;
  /** Usa los precios de esta fila aunque la tarea esté en la lista madre. */
  precio_propio?: boolean;
}

interface MadreDB {
  id: string;
  rubro_id: string;
  nombre: string;
  unidad: string;
  precio_material: number;
  precio_mano_obra: number;
  orden: number;
}

const precio = (n: number | null) => (n != null && Number.isFinite(n) && n >= 0 ? n : null);

/** Las filas prolijas, o el mensaje de lo que falta. */
export function revisarFilas(filas: FilaConfirmada[]): FilaConfirmada[] | string {
  const r = filas.map((f) => ({
    ...f,
    nombre: f.nombre.trim(),
    unidad: f.unidad.trim().toUpperCase(),
    ubicacion: f.ubicacion.trim(),
    cantidad: precio(f.cantidad),
  }));
  if (!r.length) return "Elegí al menos una tarea.";
  if (r.some((f) => !f.nombre || !f.unidad)) return "Todas las tareas necesitan texto y unidad.";
  return r;
}

/** Cruza las filas con la lista madre. Una tarea de la madre con otro texto u otra unidad es una tarea nueva para aprobar. */
export async function armarFilas(supabase: SupabaseClient, filas: FilaConfirmada[]) {
  const ids = [...new Set(filas.map((f) => f.madre_id).filter((x): x is string => !!x))];
  // De a 100: los ids van en la dirección del pedido, que tiene un largo máximo
  const grupos = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, (i + 1) * 100));
  const [{ data: rubros, error }, ...partes] = await Promise.all([
    supabase.from("pres_rubros").select("id, codigo, nombre, orden"),
    ...grupos.map((g) =>
      supabase.from("pres_tareas").select("id, rubro_id, nombre, unidad, precio_material, precio_mano_obra, orden").in("id", g).returns<MadreDB[]>(),
    ),
  ]);
  const fallo = error ?? partes.find((p) => p.error)?.error;
  if (fallo) throw new Error(fallo.message);
  const madre = new Map(partes.flatMap((p) => p.data ?? []).map((m) => [m.id, m]));
  return filas.map((f) => {
    const m = (f.madre_id && madre.get(f.madre_id)) || null;
    const mismaUnidad = !!m && claveUnidad(m.unidad) === claveUnidad(f.unidad);
    const esNueva = !m || !mismaUnidad || claveTexto(m.nombre) !== claveTexto(f.nombre);
    return { f, m, mismaUnidad, esNueva, rubro: rubros?.find((r) => r.id === (m?.rubro_id ?? f.rubro_id)) ?? null };
  });
}
export type FilaArmada = Awaited<ReturnType<typeof armarFilas>>[number];

/**
 * Guarda los ítems en un presupuesto recién creado y manda a aprobar las tareas nuevas, con los datos de `propuesta`.
 * Con `juntar`, la misma tarea nueva en varias ubicaciones se propone una sola vez. Devuelve el error, si hubo.
 */
export async function guardarFilas(
  supabase: SupabaseClient,
  presupuestoId: string,
  armadas: FilaArmada[],
  propuesta: (a: FilaArmada) => Record<string, unknown>,
  juntar = false,
): Promise<string | null> {
  const propuestas = new Map<string, { id: string; filas: FilaArmada[] }>();
  // El id se genera acá para poder vincular cada ítem con su propuesta
  const idPropuesta = new Map<FilaArmada, string>();
  armadas.forEach((a, n) => {
    if (!a.esNueva) return;
    const clave = juntar ? [a.rubro?.id, claveTexto(a.f.nombre), claveUnidad(a.f.unidad)].join("|") : String(n);
    const p = propuestas.get(clave) ?? { id: crypto.randomUUID(), filas: [] };
    p.filas.push(a);
    propuestas.set(clave, p);
    idPropuesta.set(a, p.id);
  });
  if (propuestas.size) {
    const { error } = await insertarTareasNuevas(
      supabase,
      [...propuestas.values()].map(({ id, filas }) => ({
        ...propuesta(filas[0]),
        id,
        rubro_id: filas[0].rubro?.id ?? null,
        nombre: filas[0].f.nombre,
        unidad: filas[0].f.unidad,
        ubicaciones: [...new Set(filas.map((a) => a.f.ubicacion).filter(Boolean))].join(", ") || null,
        precio_material: precio(filas[0].f.precio_material),
        precio_mano_obra: precio(filas[0].f.precio_mano_obra),
      })),
    );
    if (error) return error.message;
  }
  const { error } = await supabase.from("pres_items").insert(
    armadas.map((a) => {
      const propios = a.esNueva || a.f.precio_propio;
      return {
        presupuesto_id: presupuestoId,
        // Si solo cambió el texto se mantiene el vínculo con la madre: de ahí salen los materiales
        tarea_id: a.mismaUnidad ? a.m!.id : null,
        tarea_nueva_id: idPropuesta.get(a) ?? null,
        rubro_id: a.rubro?.id ?? null,
        rubro_codigo: a.rubro?.codigo ?? "XX",
        rubro_nombre: a.rubro?.nombre ?? "TAREAS NUEVAS",
        rubro_orden: a.rubro?.orden ?? 9999,
        nombre: a.esNueva ? a.f.nombre : a.m!.nombre,
        unidad: a.esNueva ? a.f.unidad : a.m!.unidad,
        precio_material: propios ? (precio(a.f.precio_material) ?? 0) : a.m!.precio_material,
        precio_mano_obra: propios ? (precio(a.f.precio_mano_obra) ?? 0) : a.m!.precio_mano_obra,
        ubicacion: a.f.ubicacion || null,
        cantidad: a.f.cantidad,
        orden: a.m?.orden ?? 9999,
      };
    }),
  );
  return error?.message ?? null;
}
