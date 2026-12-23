import type { SupabaseClient } from "@supabase/supabase-js";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import type { Proveedor, TareaComparada } from "./calculo";
import type { PrecioMemoria } from "./sugerencias";

export interface ComparativaDB {
  id: string;
  autor_id: string | null;
  obra_id: string | null;
  nombre: string;
  fecha: string;
  proveedores: Proveedor[];
  ganador_id: string | null;
  observaciones: string | null;
  estado: "borrador" | "finalizada";
  clickup_task_id: string | null;
  clickup_url: string | null;
  updated_at: string;
  obras: { nombre: string; clickup_list_id: string | null } | null;
  profiles: { nombre: string | null; email: string } | null;
}

export type TareaDB = TareaComparada & { tarea_nueva_id: string | null; clickup_task_id: string | null };

export async function cargarComparativa(supabase: SupabaseClient, id: string) {
  const [{ data: comparativa }, { data: filas }] = await Promise.all([
    supabase.from("comp_comparativas").select("*, obras(nombre, clickup_list_id), profiles(nombre, email)").eq("id", id).maybeSingle<ComparativaDB>(),
    supabase.from("comp_tareas").select("*").eq("comparativa_id", id).order("orden").returns<(Omit<TareaDB, "unidad" | "rubro" | "subobra"> & Record<"unidad" | "rubro" | "subobra", string | null>)[]>(),
  ]);
  if (!comparativa) return null;
  const tareas: TareaDB[] = (filas ?? []).map((t) => ({
    id: t.id,
    nombre: t.nombre,
    nombre_original: t.nombre_original,
    unidad: t.unidad ?? "",
    cantidad: t.cantidad == null ? null : Number(t.cantidad),
    rubro: t.rubro ?? "",
    subobra: t.subobra ?? "",
    precios: t.precios,
    origen_licen: t.origen_licen,
    tarea_id: t.tarea_id,
    material_id: t.material_id,
    tarea_nueva_id: t.tarea_nueva_id,
    clickup_task_id: t.clickup_task_id,
  }));
  return { comparativa, tareas };
}

/** Precios de proveedores en las demás comparativas, de la más reciente a la más vieja. */
export const cargarMemoria = (supabase: SupabaseClient, excluir: string) =>
  todasLasFilas<PrecioMemoria>((a, b) =>
    supabase.rpc("comp_memoria", { p_excluir: excluir }).order("fecha", { ascending: false }).order("id").range(a, b),
  );

export const cargarMaterialesConPrecio = (supabase: SupabaseClient) =>
  todasLasFilas<{ id: string; nombre: string; unidad: string; precio: number }>((a, b) =>
    supabase.from("pres_materiales").select("id, nombre, unidad, precio").gt("precio", 0).order("nombre").order("id").range(a, b),
  );

/** Falta la tabla: la migración 026 todavía no se ejecutó. */
export const faltaMigracion = (error: { code?: string } | null) => error?.code === "PGRST205" || error?.code === "42P01";
