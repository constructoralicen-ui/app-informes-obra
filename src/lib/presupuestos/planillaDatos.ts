import type { SupabaseClient } from "@supabase/supabase-js";
import { todasLasFilas } from "./datos";
import { cargarPreciario, type FilaPreciario } from "./hojaPreciario";

export interface TareaPlanilla {
  id: string;
  rubro_id: string;
  subtitulo: string | null;
  nombre: string;
  unidad: string;
  precio_material: number;
  precio_mano_obra: number;
  activa: boolean;
  /** Migración 027: el precio de materiales se calcula con el preciario. */
  material_del_preciario?: boolean;
}

export interface ConsumoPlanilla {
  tarea_id: string;
  consumo: number;
  desperdicio: number;
  observaciones: string | null;
  pres_materiales: { nombre: string; unidad: string; precio: number | null } | null;
}

export interface DatosPlanilla {
  /** Rubros activos, en el orden de la planilla, con sus tareas activas. */
  rubros: { codigo: string; nombre: string; tareas: TareaPlanilla[] }[];
  /** Consumos de esas tareas, en el orden de la planilla. */
  consumos: { rubro: string; tarea: TareaPlanilla; consumo: ConsumoPlanilla }[];
  materiales: FilaPreciario[];
}

/** Todo lo que lleva la planilla madre que se descarga: rubros, tareas, materiales por tarea y preciario. */
export async function cargarPlanilla(supabase: SupabaseClient): Promise<DatosPlanilla> {
  const [rubros, tareas, consumos, materiales] = await Promise.all([
    todasLasFilas<{ id: string; codigo: string; nombre: string }>((a, b) =>
      supabase.from("pres_rubros").select("id, codigo, nombre").eq("activo", true).order("orden").order("id").range(a, b),
    ),
    todasLasFilas<TareaPlanilla>((a, b) => supabase.from("pres_tareas").select("*").eq("activa", true).order("orden").order("id").range(a, b)),
    todasLasFilas<ConsumoPlanilla>((a, b) =>
      supabase
        .from("pres_consumos")
        .select("tarea_id, consumo, desperdicio, observaciones, pres_materiales(nombre, unidad, precio)")
        .order("orden")
        .order("id")
        .range(a, b),
    ),
    cargarPreciario(supabase),
  ]);
  const conTareas = rubros.map((r) => ({ codigo: r.codigo, nombre: r.nombre, tareas: tareas.filter((t) => t.rubro_id === r.id) }));
  const porTarea = new Map<string, ConsumoPlanilla[]>();
  for (const c of consumos) porTarea.set(c.tarea_id, [...(porTarea.get(c.tarea_id) ?? []), c]);
  return {
    rubros: conTareas,
    consumos: conTareas.flatMap((r) => r.tareas.flatMap((tarea) => (porTarea.get(tarea.id) ?? []).map((consumo) => ({ rubro: r.codigo, tarea, consumo })))),
    materiales,
  };
}

/** Las dos versiones en que se descarga. */
export const DESCARGAS_PLANILLA = [
  { href: "/api/presupuestos/madre/excel", texto: "Excel simplificado" },
  { href: "/api/presupuestos/madre/excel-macros", texto: "Excel con macros" },
];
