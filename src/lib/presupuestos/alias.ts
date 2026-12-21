import type { SupabaseClient } from "@supabase/supabase-js";
import { todasLasFilas } from "./datos";
import { claveTexto } from "./texto";

interface Alias { material_id: string; nombre: string; unidad: string; factor: number }

/**
 * Busca un material por un nombre que tuvo antes de editarlo o combinarlo con otro.
 * `factor`: cuántas unidades del material actual equivalen a una de las anteriores.
 */
export async function buscadorDeMateriales(supabase: SupabaseClient) {
  const alias = await todasLasFilas<Alias>((a, b) =>
    supabase.from("pres_materiales_alias").select("material_id, nombre, unidad, factor").order("id").range(a, b),
  );
  const porClave = new Map(alias.map((x) => [`${claveTexto(x.nombre)}|${x.unidad.toUpperCase()}`, { id: x.material_id, factor: Number(x.factor) }]));
  return (nombre: string, unidad: string) => porClave.get(`${claveTexto(nombre)}|${unidad.toUpperCase()}`) ?? null;
}
