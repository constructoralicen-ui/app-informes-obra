"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requerirUsuario } from "@/lib/auth";
import { programarEnDrive } from "@/lib/drive/guardar";
import { esCelular } from "@/lib/dispositivo";
import type { Item } from "@/lib/presupuestos/calculo";

const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

const ES_UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const SOLO_WEB = "Los presupuestos se arman desde la web, no desde el celular.";

/** Crea un presupuesto (con una obra de la app o sin obra) y abre el armado. */
export async function crearPresupuesto(formData: FormData) {
  const { supabase, user } = await requerirUsuario();
  if (await esCelular()) throw new Error(SOLO_WEB);
  const datos = {
    autor_id: user.id,
    titulo: txt(formData, "titulo") || null,
    obra_id: txt(formData, "obra") || null,
  };
  const { data, error } = await supabase.from("pres_presupuestos").insert(datos).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/presupuestos/${data.id}`);
}

export interface DatosPresupuesto {
  titulo: string;
  obra_id: string | null;
  /** Solo en presupuestos viejos con una obra escrita a mano: true la conserva. */
  conservarObraNombre: boolean;
  iva: number;
  notas: string;
  items: Item[];
}

type Vinculos = Record<"tarea_id" | "tarea_nueva_id" | "rubro_id", string | null>;

/** Las mismas filas, sin los vínculos a tareas o rubros que ya no están en la base. */
async function sinVinculosRotos<F extends Vinculos>(supabase: SupabaseClient, filas: F[]): Promise<F[]> {
  const existentes = async (tabla: string, campo: keyof Vinculos) => {
    const ids = [...new Set(filas.flatMap((f) => f[campo] ?? []))];
    const vistos = new Set<string>();
    for (let n = 0; n < ids.length; n += 100) {
      const { data, error } = await supabase.from(tabla).select("id").in("id", ids.slice(n, n + 100));
      // Si no se pudo consultar, no se quita ninguno
      for (const x of error ? ids : data.map((d) => d.id as string)) vistos.add(x);
    }
    return vistos;
  };
  const [tareas, nuevas, rubros] = await Promise.all([existentes("pres_tareas", "tarea_id"), existentes("pres_tareas_nuevas", "tarea_nueva_id"), existentes("pres_rubros", "rubro_id")]);
  const si = (ids: Set<string>, id: string | null) => (id && ids.has(id) ? id : null);
  return filas.map((f) => ({ ...f, tarea_id: si(tareas, f.tarea_id), tarea_nueva_id: si(nuevas, f.tarea_nueva_id), rubro_id: si(rubros, f.rubro_id) }));
}

/** Guarda el presupuesto completo (los ítems se reemplazan por los que vienen de la pantalla). */
export async function guardarPresupuesto(id: string, d: DatosPresupuesto): Promise<{ ok: boolean; mensaje?: string; guardado?: string }> {
  const { supabase } = await requerirUsuario();
  const guardado = new Date().toISOString();
  const { data: existe, error } = await supabase
    .from("pres_presupuestos")
    .update({
      titulo: d.titulo.trim() || null,
      obra_id: d.obra_id,
      ...(d.conservarObraNombre && !d.obra_id ? {} : { obra_nombre: null }),
      iva: Math.max(0, Math.min(1, Number(d.iva) || 0)),
      notas: d.notas.trim() || null,
      updated_at: guardado,
    })
    .eq("id", id)
    .select("id");
  if (error) return { ok: false, mensaje: error.message };
  if (!existe.length) return { ok: false, mensaje: "el presupuesto ya no existe o no tenés permiso para editarlo" };

  const filas = d.items.map((i, n) => ({
    // Cada ítem conserva su id: así se sabe qué tarea de ClickUp le corresponde
    id: ES_UUID.test(i.key) ? i.key : crypto.randomUUID(),
    presupuesto_id: id,
    tarea_id: i.tarea_id,
    tarea_nueva_id: i.tarea_nueva_id,
    rubro_id: i.rubro_id,
    rubro_codigo: i.rubro_codigo,
    rubro_nombre: i.rubro_nombre,
    rubro_orden: i.rubro_orden,
    nombre: i.nombre,
    unidad: i.unidad,
    precio_material: Number(i.precio_material) || 0,
    precio_mano_obra: Number(i.precio_mano_obra) || 0,
    ubicacion: i.ubicacion?.trim() || null,
    cantidad: i.cantidad == null || Number.isNaN(Number(i.cantidad)) ? null : Number(i.cantidad),
    orden: Number.isFinite(i.orden) ? i.orden : n,
  }));
  // Primero se graba lo nuevo y recién después se borra lo que sobra: si algo falla, no queda vacío
  const { data: previas, error: e1 } = await supabase.from("pres_items").select("id").eq("presupuesto_id", id);
  if (e1) return { ok: false, mensaje: e1.message };
  if (filas.length) {
    let { error: e2 } = await supabase.from("pres_items").upsert(filas);
    // Mientras se armaba, se borró una tarea o un rubro de la planilla madre: esos ítems quedan sin vínculo
    if (e2?.code === "23503") ({ error: e2 } = await supabase.from("pres_items").upsert(await sinVinculosRotos(supabase, filas)));
    if (e2) return { ok: false, mensaje: e2.message };
  }
  const quedan = new Set(filas.map((f) => f.id));
  const sobran = previas.map((x) => x.id as string).filter((x) => !quedan.has(x));
  for (let n = 0; n < sobran.length; n += 100) {
    const { error: e3 } = await supabase.from("pres_items").delete().in("id", sobran.slice(n, n + 100));
    if (e3) return { ok: false, mensaje: e3.message };
  }
  programarEnDrive("presupuesto", id);
  return { ok: true, guardado };
}

export async function eliminarPresupuesto(formData: FormData) {
  const { supabase } = await requerirUsuario();
  const { error } = await supabase.from("pres_presupuestos").delete().eq("id", txt(formData, "id"));
  if (error) throw new Error(error.message);
  revalidatePath("/presupuestos");
  redirect("/presupuestos");
}

export async function duplicarPresupuesto(formData: FormData) {
  const { supabase, user } = await requerirUsuario();
  if (await esCelular()) throw new Error(SOLO_WEB);
  const id = txt(formData, "id");
  const { data: p } = await supabase.from("pres_presupuestos").select("*").eq("id", id).single();
  const { data: items } = await supabase.from("pres_items").select("*").eq("presupuesto_id", id);
  if (!p) throw new Error("No encontré el presupuesto");
  const { data: nuevo, error } = await supabase
    .from("pres_presupuestos")
    .insert({ autor_id: user.id, titulo: `${p.titulo ?? "Sin nombre"} (copia)`, obra_id: p.obra_id, obra_nombre: p.obra_nombre, iva: p.iva, notas: p.notas, ...(p.tipo ? { tipo: p.tipo } : {}) })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  if (items?.length) {
    const { error: e2 } = await supabase
      .from("pres_items")
      .insert(
        items.map((i) => {
          const copia = { ...i, presupuesto_id: nuevo.id };
          delete copia.id;
          return copia;
        }),
      );
    if (e2) throw new Error(e2.message);
  }
  programarEnDrive("presupuesto", nuevo.id);
  redirect(`/presupuestos/${nuevo.id}`);
}

/**
 * Tarea que no está en la planilla madre (nueva, o una de la madre modificada): queda pendiente para que
 * el administrador la apruebe. Con propuestaId corrige esa propuesta en lugar de crear otra, si todavía
 * está pendiente, es del usuario y no la usa otro presupuesto.
 */
export async function proponerTarea(d: {
  presupuestoId: string;
  origen: string;
  rubro_id: string | null;
  nombre: string;
  unidad: string;
  ubicacion: string;
  precio_material: number | null;
  precio_mano_obra: number | null;
  propuestaId?: string | null;
}): Promise<{ ok: true; id: string } | { ok: false; mensaje: string }> {
  const { supabase, user } = await requerirUsuario();
  if (!d.nombre.trim() || !d.unidad.trim()) return { ok: false, mensaje: "Completá el nombre y la unidad de la tarea." };
  const datos = {
    rubro_id: d.rubro_id,
    nombre: d.nombre.trim(),
    unidad: d.unidad.trim().toUpperCase(),
    ubicaciones: d.ubicacion.trim() || null,
    precio_material: d.precio_material,
    precio_mano_obra: d.precio_mano_obra,
  };
  if (d.propuestaId) {
    const { count } = await supabase
      .from("pres_items")
      .select("id", { count: "exact", head: true })
      .eq("tarea_nueva_id", d.propuestaId)
      .neq("presupuesto_id", d.presupuestoId);
    if (!count) {
      const { data: corregida } = await supabase
        .from("pres_tareas_nuevas")
        .update(datos)
        .eq("id", d.propuestaId)
        .eq("autor_id", user.id)
        .eq("estado", "pendiente")
        .select("id")
        .maybeSingle();
      if (corregida) return { ok: true, id: corregida.id };
    }
  }
  const { data, error } = await supabase
    .from("pres_tareas_nuevas")
    .insert({ ...datos, autor_id: user.id, origen: d.origen })
    .select("id")
    .single();
  if (error) return { ok: false, mensaje: error.message };
  return { ok: true, id: data.id };
}
