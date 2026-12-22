"use server";

import { revalidatePath } from "next/cache";
import { requerirBackPresupuestos } from "@/lib/auth";
import { unidadInvalida } from "@/lib/presupuestos/rubrosMateriales";
import type { Resultado } from "./acciones-materiales";

export type TipoBase = "tarea" | "material";

export interface RubroBase { id: string; codigo: string; nombre: string; orden: number }

/** Una tarea o un material tal como está hoy en la base, con los rubros a los que puede pasar. */
export interface DatosBase {
  nombre: string;
  codigo: string | null;
  unidad: string;
  rubro_id: string | null;
  precios: { nombre: string; valor: number }[];
  /** Tarea: materiales que lleva. Material: tareas que lo usan. */
  usos: number;
  rubros: RubroBase[];
}

export async function datosParaEditar(tipo: TipoBase, id: string): Promise<Resultado<{ datos: DatosBase }>> {
  const { supabase } = await requerirBackPresupuestos();
  const usos = supabase.from("pres_consumos").select("id", { count: "exact", head: true }).eq(tipo === "tarea" ? "tarea_id" : "material_id", id);
  if (tipo === "tarea") {
    const [{ data: t }, { data: rubros }, { count }] = await Promise.all([
      supabase.from("pres_tareas").select("nombre, unidad, rubro_id, precio_material, precio_mano_obra").eq("id", id).maybeSingle(),
      supabase.from("pres_rubros").select("id, codigo, nombre, orden").eq("activo", true).order("orden"),
      usos,
    ]);
    if (!t) return { ok: false, mensaje: "No encontré la tarea en la planilla madre." };
    return {
      ok: true,
      datos: {
        nombre: t.nombre, codigo: null, unidad: t.unidad, rubro_id: t.rubro_id, usos: count ?? 0, rubros: rubros ?? [],
        precios: [{ nombre: "Materiales", valor: Number(t.precio_material) }, { nombre: "Mano de obra", valor: Number(t.precio_mano_obra) }],
      },
    };
  }
  const [{ data: m }, { data: rubros }, { count }] = await Promise.all([
    supabase.from("pres_materiales").select("nombre, codigo, unidad, rubro_id, precio").eq("id", id).maybeSingle(),
    supabase.from("pres_rubros_materiales").select("id, codigo:prefijo, nombre, orden").order("orden").order("nombre"),
    usos,
  ]);
  if (!m) return { ok: false, mensaje: "No encontré el material en el preciario." };
  return {
    ok: true,
    datos: {
      nombre: m.nombre, codigo: m.codigo, unidad: m.unidad, rubro_id: m.rubro_id, usos: count ?? 0, rubros: rubros ?? [],
      precios: m.precio == null ? [] : [{ nombre: "Precio", valor: Number(m.precio) }],
    },
  };
}

/**
 * Cambia en la base el rubro y la unidad de una tarea o un material. `factor`: a cuántas unidades nuevas equivale
 * una de las anteriores; convierte precios y consumos (1 los deja como están).
 */
export async function cambiarRubroUnidad(
  tipo: TipoBase,
  id: string,
  d: { rubro_id: string | null; unidad: string; factor: number },
): Promise<Resultado> {
  const { supabase } = await requerirBackPresupuestos();
  const unidad = d.unidad.replace(/\s+/g, " ").trim().toUpperCase();
  if (!unidad) return { ok: false, mensaje: "Elegí la unidad." };
  if (!Number.isFinite(d.factor) || d.factor <= 0) return { ok: false, mensaje: "La equivalencia tiene que ser mayor que cero." };
  if (tipo === "tarea" && !d.rubro_id) return { ok: false, mensaje: "Elegí el rubro." };
  if (tipo === "material" && unidadInvalida(unidad)) return { ok: false, mensaje: `"${unidad}" no es una unidad de material.` };

  let error;
  if (tipo === "tarea") {
    ({ error } = await supabase.rpc("pres_cambiar_tarea", { p_id: id, p_rubro: d.rubro_id, p_unidad: unidad, p_factor: d.factor }));
  } else {
    const { data: m } = await supabase.from("pres_materiales").select("nombre").eq("id", id).maybeSingle();
    if (!m) return { ok: false, mensaje: "No encontré el material en el preciario." };
    ({ error } = await supabase.rpc("pres_cambiar_material", { p_id: id, p_nombre: m.nombre, p_rubro: d.rubro_id, p_unidad: unidad, p_factor: d.factor }));
  }
  if (error) {
    const mensaje =
      error.code === "PGRST202"
        ? "Falta ejecutar la migración 023 en Supabase."
        : error.code === "23505"
          ? tipo === "tarea"
            ? "En ese rubro ya hay una tarea con el mismo nombre."
            : "Ya existe un material con ese nombre y unidad. Si es el mismo, combinalos desde el Preciario."
          : error.message;
    return { ok: false, mensaje };
  }
  // Tareas y materiales aparecen en los presupuestos, en la consulta de precios y en los informes
  revalidatePath("/", "layout");
  return { ok: true };
}
