import type { SupabaseClient } from "@supabase/supabase-js";
import type { DatosContratistas } from "@/lib/directorio";

/** Claves de `ajustes`: el proveedor del directorio que es cada contratista, y el rubro de los que no están en el directorio. */
export const CLAVES = { vinculos: "proveedor_de_contratista", asignados: "rubros_contratistas" } as const;

/** Lo que la app sabe de los contratistas. Con el cliente admin: verificar permisos antes. */
export async function leerContratistas(admin: SupabaseClient): Promise<DatosContratistas> {
  const leer = async (clave: string) => {
    const { data, error } = await admin.from("ajustes").select("valor").eq("clave", clave).maybeSingle();
    if (error) throw new Error(error.message);
    return data?.valor ? JSON.parse(data.valor) : {};
  };
  const [vinculos, asignados] = await Promise.all([leer(CLAVES.vinculos), leer(CLAVES.asignados)]);
  return { vinculos, asignados };
}
