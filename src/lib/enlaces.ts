import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Enlaces rápidos del inicio (formularios y páginas de afuera). Se guardan en la base y no en el código,
 * que es público: con la dirección de un formulario cualquiera puede completarlo.
 */
export interface Enlace {
  nombre: string;
  href: string;
}

export const CLAVE_ENLACES = "enlaces_inicio";

/** Dirección web sin el seguimiento de Google Analytics (_gl), o null si no es una dirección. */
export function limpiarEnlace(texto: string) {
  try {
    const url = new URL(texto.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.searchParams.delete("_gl");
    return url.toString();
  } catch {
    return null;
  }
}

export async function cargarEnlaces(supabase: SupabaseClient): Promise<Enlace[]> {
  const { data } = await supabase.from("ajustes").select("valor").eq("clave", CLAVE_ENLACES).maybeSingle();
  try {
    return JSON.parse(data?.valor ?? "[]") as Enlace[];
  } catch {
    return [];
  }
}
