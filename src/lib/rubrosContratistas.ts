import type { SupabaseClient } from "@supabase/supabase-js";
import type { RubrosAsignados } from "@/lib/directorio";

/** Clave de `ajustes` con el rubro que se le puso en la app a los contratistas que no lo tienen en el directorio. */
export const CLAVE_RUBROS = "rubros_contratistas";

/** Rubros puestos en la app. Con el cliente admin: verificar permisos antes. */
export async function leerRubrosAsignados(admin: SupabaseClient): Promise<RubrosAsignados> {
  const { data, error } = await admin.from("ajustes").select("valor").eq("clave", CLAVE_RUBROS).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.valor ? (JSON.parse(data.valor) as RubrosAsignados) : {};
}
