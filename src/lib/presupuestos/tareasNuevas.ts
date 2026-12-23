import type { SupabaseClient } from "@supabase/supabase-js";

/** Fila de pres_tareas_nuevas. Los campos opcionales son de la migración 024. */
export interface TareaNueva {
  id: string;
  created_at: string;
  origen: string | null;
  rubro_id: string | null;
  nombre: string;
  unidad: string | null;
  ubicaciones: string | null;
  precio_material: number | null;
  precio_mano_obra: number | null;
  estado: "pendiente" | "aprobada" | "rechazada";
  observaciones: string | null;
  revisada_at: string | null;
  tarea_id: string | null;
  texto_original?: string | null;
  nombre_sugerido?: string | null;
  sugerido_para?: string | null;
  cargada_por?: string | null;
  autor_nombre?: string | null;
  informe_id?: string | null;
  material_id?: string | null;
  profiles: { nombre: string | null; email: string } | null;
}

const COLUMNAS_024 = ["texto_original", "cargada_por", "informe_id"] as const;

/** Manda tareas a aprobar. Si todavía no se ejecutó la migración 024, las guarda igual sin esos datos. */
export async function insertarTareasNuevas(supabase: SupabaseClient, filas: Record<string, unknown>[]) {
  const r = await supabase.from("pres_tareas_nuevas").insert(filas);
  if (r.error?.code !== "PGRST204") return r;
  return supabase
    .from("pres_tareas_nuevas")
    .insert(filas.map((f) => Object.fromEntries(Object.entries(f).filter(([k]) => !(COLUMNAS_024 as readonly string[]).includes(k)))));
}

/** Desde qué sector llegó, según cómo empieza su origen. */
export function sectorDeOrigen(origen: string | null) {
  if (/^comparativa/i.test(origen ?? "")) return "Comparativas";
  if (/^informe/i.test(origen ?? "")) return "Informes";
  if (/^modificación/i.test(origen ?? "")) return "Tarea modificada";
  return "Presupuestos";
}

/** "Provisión y colocación de cerámico" → "Cerámico": en el preciario va el material solo. */
export function comoMaterial(tarea: string) {
  const m = tarea.replace(/^provisi[oó]n(?:\s+[ey]\s+\S+)?\s+de\s+/i, "");
  return m.charAt(0).toUpperCase() + m.slice(1);
}
