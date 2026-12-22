import type { SupabaseClient } from "@supabase/supabase-js";
import type { ConsumoMaterial, Item } from "./calculo";

/**
 * Lee todas las filas en páginas de 1000 (límite de Supabase). Si hay más de una página, pide las
 * siguientes de a varias a la vez. La consulta tiene que tener un orden sin empates (terminar en id).
 */
export async function todasLasFilas<T>(
  consulta: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let pagina = 0, juntas = 1; ; pagina += juntas, juntas = 4) {
    const respuestas = await Promise.all(
      Array.from({ length: juntas }, (_, i) => consulta((pagina + i) * 1000, (pagina + i) * 1000 + 999)),
    );
    for (const { data, error } of respuestas) {
      if (error) throw new Error(error.message);
      out.push(...((data ?? []) as T[]));
      if (!data || data.length < 1000) return out;
    }
  }
}

export interface TareaActiva {
  id: string;
  rubro_id: string;
  subtitulo: string | null;
  nombre: string;
  unidad: string;
  precio_material: number;
  precio_mano_obra: number;
  orden: number;
}

/** Rubros activos con sus tareas activas, en el orden de la planilla madre. */
export async function cargarMadre(supabase: SupabaseClient) {
  const [{ data: rubros }, tareas] = await Promise.all([
    supabase.from("pres_rubros").select("id, codigo, nombre, orden").eq("activo", true).order("orden"),
    todasLasFilas<TareaActiva>((a, b) =>
      supabase
        .from("pres_tareas")
        .select("id, rubro_id, subtitulo, nombre, unidad, precio_material, precio_mano_obra, orden")
        .eq("activa", true)
        .order("orden")
        .order("id")
        .range(a, b),
    ),
  ]);
  return (rubros ?? [])
    .map((r) => ({
      ...r,
      tareas: tareas
        .filter((t) => t.rubro_id === r.id)
        .map((t) => ({ ...t, precio_material: Number(t.precio_material), precio_mano_obra: Number(t.precio_mano_obra) })),
    }))
    .filter((r) => r.tareas.length);
}

export async function cargarConsumos(supabase: SupabaseClient, tareas?: string[]): Promise<ConsumoMaterial[]> {
  const [filas, { data: unidades }] = await Promise.all([
    todasLasFilas<{ tarea_id: string; material_id: string; consumo: number; desperdicio: number; pres_tareas: { unidad: string }; pres_materiales: { nombre: string; unidad: string; precio: number | null } | null }>(
      (a, b) => {
        let q = supabase.from("pres_consumos").select("tarea_id, material_id, consumo, desperdicio, pres_tareas(unidad), pres_materiales(nombre, unidad, precio)");
        if (tareas) q = q.in("tarea_id", tareas.length ? tareas : ["00000000-0000-0000-0000-000000000000"]);
        return q.order("orden").order("id").range(a, b);
      },
    ),
    // Son pocas: solo las tareas a las que se les cambió la unidad desde la app (sin la migración 023, ninguna)
    supabase.from("pres_tareas_unidades").select("tarea_id, unidad, factor"),
  ]);
  const anteriores = new Map<string, { unidad: string; factor: number }[]>();
  for (const u of unidades ?? []) anteriores.set(u.tarea_id, [...(anteriores.get(u.tarea_id) ?? []), { unidad: u.unidad, factor: Number(u.factor) }]);
  return filas.map((f) => ({
    tarea_id: f.tarea_id,
    unidad_tarea: f.pres_tareas.unidad,
    unidades_anteriores: anteriores.get(f.tarea_id),
    material_id: f.material_id,
    material: f.pres_materiales?.nombre ?? "",
    unidad: f.pres_materiales?.unidad ?? "U",
    consumo: Number(f.consumo),
    desperdicio: Number(f.desperdicio),
    precio: f.pres_materiales?.precio == null ? null : Number(f.pres_materiales.precio),
  }));
}

/** Fila de pres_items tal como viene de la base. */
export type FilaItem = Omit<Item, "key" | "ubicacion"> & { id: string; ubicacion: string | null };

export const itemDeFila = (f: FilaItem): Item => ({
  key: f.id,
  tarea_id: f.tarea_id,
  tarea_nueva_id: f.tarea_nueva_id,
  rubro_id: f.rubro_id,
  rubro_codigo: f.rubro_codigo,
  rubro_nombre: f.rubro_nombre,
  rubro_orden: f.rubro_orden,
  nombre: f.nombre,
  unidad: f.unidad,
  precio_material: Number(f.precio_material),
  precio_mano_obra: Number(f.precio_mano_obra),
  ubicacion: f.ubicacion ?? "",
  cantidad: f.cantidad == null ? null : Number(f.cantidad),
  orden: f.orden,
});

export interface PresupuestoDB {
  id: string;
  autor_id: string | null;
  titulo: string | null;
  obra_id: string | null;
  obra_nombre: string | null;
  /** Desde la migración 016: informe del que salió y si es solo un listado de materiales. */
  informe_id?: string | null;
  tipo?: "presupuesto" | "materiales";
  iva: number;
  notas: string | null;
  created_at: string;
  updated_at: string;
  obras: { nombre: string } | null;
  profiles: { nombre: string | null; email: string } | null;
}

export async function cargarPresupuesto(supabase: SupabaseClient, id: string) {
  const [{ data: p }, { data: filas }] = await Promise.all([
    supabase.from("pres_presupuestos").select("*, obras(nombre), profiles(nombre, email)").eq("id", id).maybeSingle<PresupuestoDB>(),
    supabase.from("pres_items").select("*").eq("presupuesto_id", id).order("rubro_orden").order("orden"),
  ]);
  if (!p) return null;
  const items = ((filas ?? []) as FilaItem[]).map(itemDeFila);
  return { presupuesto: { ...p, iva: Number(p.iva) }, items };
}
