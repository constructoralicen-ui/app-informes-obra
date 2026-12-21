"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import type { Item } from "@/lib/presupuestos/calculo";

const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Crea un presupuesto (con obra existente, obra nueva o sin nombre) y abre el armado. */
export async function crearPresupuesto(formData: FormData) {
  const { supabase, user } = await requerirUsuario();
  const obra = txt(formData, "obra"); // id de obra, "nueva" o ""
  const datos = {
    autor_id: user.id,
    titulo: txt(formData, "titulo") || null,
    obra_id: obra && obra !== "nueva" && !obra.startsWith("nombre:") ? obra : null,
    obra_nombre: obra === "nueva" ? txt(formData, "obra_nombre") || null : obra.startsWith("nombre:") ? obra.slice(7) : null,
  };
  const { data, error } = await supabase.from("pres_presupuestos").insert(datos).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/presupuestos/${data.id}`);
}

export interface DatosPresupuesto {
  titulo: string;
  obra_id: string | null;
  obra_nombre: string | null;
  iva: number;
  notas: string;
  items: Item[];
}

/** Guarda el presupuesto completo (los ítems se reemplazan por los que vienen de la pantalla). */
export async function guardarPresupuesto(id: string, d: DatosPresupuesto): Promise<{ ok: boolean; mensaje?: string; guardado?: string }> {
  const { supabase } = await requerirUsuario();
  const { error } = await supabase
    .from("pres_presupuestos")
    .update({
      titulo: d.titulo.trim() || null,
      obra_id: d.obra_id,
      obra_nombre: d.obra_id ? null : d.obra_nombre?.trim() || null,
      iva: Math.max(0, Math.min(1, Number(d.iva) || 0)),
      notas: d.notas.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { ok: false, mensaje: error.message };

  const filas = d.items.map((i, n) => ({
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
  const { error: e1 } = await supabase.from("pres_items").delete().eq("presupuesto_id", id);
  if (e1) return { ok: false, mensaje: e1.message };
  if (filas.length) {
    const { error: e2 } = await supabase.from("pres_items").insert(filas);
    if (e2) return { ok: false, mensaje: e2.message };
  }
  return { ok: true, guardado: new Date().toISOString() };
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
  redirect(`/presupuestos/${nuevo.id}`);
}

/** Tarea que no está en la planilla madre: queda pendiente para que el administrador la apruebe. */
export async function proponerTarea(d: {
  presupuestoId: string;
  origen: string;
  rubro_id: string | null;
  nombre: string;
  unidad: string;
  ubicacion: string;
  precio_material: number | null;
  precio_mano_obra: number | null;
}): Promise<{ ok: true; id: string } | { ok: false; mensaje: string }> {
  const { supabase, user } = await requerirUsuario();
  if (!d.nombre.trim() || !d.unidad.trim()) return { ok: false, mensaje: "Completá el nombre y la unidad de la tarea." };
  const { data, error } = await supabase
    .from("pres_tareas_nuevas")
    .insert({
      autor_id: user.id,
      origen: d.origen,
      rubro_id: d.rubro_id,
      nombre: d.nombre.trim(),
      unidad: d.unidad.trim().toUpperCase(),
      ubicaciones: d.ubicacion.trim() || null,
      precio_material: d.precio_material,
      precio_mano_obra: d.precio_mano_obra,
    })
    .select("id")
    .single();
  if (error) return { ok: false, mensaje: error.message };
  return { ok: true, id: data.id };
}
