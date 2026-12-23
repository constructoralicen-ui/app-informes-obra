"use server";

import { revalidatePath } from "next/cache";
import { requerirUsuario } from "@/lib/auth";
import { coincide } from "@/lib/presupuestos/busqueda";
import { buscadorParecidas } from "@/lib/presupuestos/parecidas";
import {
  errorMigracion024,
  type ItemCatalogo,
  type SectorSugerencia,
  type SugerenciaPendiente,
  type TipoSugerencia,
} from "@/lib/presupuestos/sugerenciasPrecio";

type Resultado<T = unknown> = ({ ok: true } & T) | { ok: false; mensaje: string };

/** Tareas de la planilla madre y materiales para elegir. `parecidos`: ordena por parecido en vez de buscar las palabras exactas. */
export async function buscarParaSugerir(texto: string, parecidos = false): Promise<Resultado<{ items: ItemCatalogo[]; hayMas: boolean }>> {
  const { supabase } = await requerirUsuario();
  if (!texto.trim()) return { ok: true, items: [], hayMas: false };
  const { data, error } = await supabase.rpc("pres_catalogo_sugerir");
  if (error) return { ok: false, mensaje: errorMigracion024(error) };
  const catalogo = data as ItemCatalogo[];
  if (parecidos) {
    const buscar = buscadorParecidas(catalogo);
    const porId = new Map(catalogo.map((i) => [i.id, i]));
    return { ok: true, items: buscar(texto, null, 6).map((id) => porId.get(id)!), hayMas: false };
  }
  const items = catalogo.filter((i) => coincide(`${i.nombre} ${i.rubro}`, texto));
  return { ok: true, items: items.slice(0, 30), hayMas: items.length > 30 };
}

/** El precio vigente y, si el usuario ya sugirió otro que sigue pendiente, cuál. */
export async function datosParaSugerir(tipo: TipoSugerencia, id: string): Promise<Resultado<{ item: ItemCatalogo; pendiente: SugerenciaPendiente | null }>> {
  const { supabase, user } = await requerirUsuario();
  const [{ data, error }, { data: pendiente }] = await Promise.all([
    supabase.rpc("pres_catalogo_sugerir", { p_tipo: tipo, p_id: id }),
    supabase
      .from("pres_sugerencias_precio")
      .select("precio_material, precio_mano_obra, motivo")
      .eq(tipo === "tarea" ? "tarea_id" : "material_id", id)
      .eq("autor_id", user.id)
      .eq("estado", "pendiente")
      .limit(1)
      .maybeSingle<SugerenciaPendiente>(),
  ]);
  if (error) return { ok: false, mensaje: errorMigracion024(error) };
  const item = (data as ItemCatalogo[])[0];
  return item ? { ok: true, item, pendiente } : { ok: false, mensaje: "No encontré esa tarea o material." };
}

/** Manda la sugerencia a Configuración > Precios sugeridos. No cambia ningún precio hasta que se aprueba. Los precios van sin IVA. */
export async function sugerirPrecio(d: {
  tipo: TipoSugerencia;
  id: string;
  material: number | null;
  mano_obra: number | null;
  motivo: string;
  sector: SectorSugerencia;
  origen: string;
}): Promise<Resultado> {
  const { supabase } = await requerirUsuario();
  if ([d.material, d.mano_obra].some((n) => n != null && (!Number.isFinite(n) || n < 0))) return { ok: false, mensaje: "El precio no es un número válido." };
  const { error } = await supabase.rpc("pres_sugerir_precio", {
    p_tipo: d.tipo,
    p_id: d.id,
    p_material: d.material,
    p_mano_obra: d.mano_obra,
    p_motivo: d.motivo,
    p_sector: d.sector,
    p_origen: d.origen,
  });
  if (error) return { ok: false, mensaje: errorMigracion024(error) };
  revalidatePath("/configuracion", "layout");
  return { ok: true };
}
