"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import { unidadInvalida } from "@/lib/presupuestos/rubrosMateriales";
import { sugerirTareas, type Sugerencia } from "@/lib/presupuestos/sugerencias";

/** Los errores vuelven como mensaje para mostrarlos en pantalla (en producción los `throw` no se ven). */
export type Resultado<T = unknown> = ({ ok: true } & T) | { ok: false; mensaje: string };

async function comoAdmin<T extends object>(hacer: (supabase: SupabaseClient) => Promise<T>): Promise<Resultado<T>> {
  const { supabase } = await requerirAdmin();
  try {
    const r = await hacer(supabase);
    // Los materiales se ven en el preciario, en las tareas, en los presupuestos y en la consulta de precios
    revalidatePath("/presupuestos", "layout");
    return { ok: true, ...r };
  } catch (e) {
    return { ok: false, mensaje: (e as Error).message };
  }
}

const limpio = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const numeroValido = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

function unidadMaterial(unidad: string) {
  const u = limpio(unidad).toUpperCase();
  if (!u) throw new Error("Elegí la unidad del material");
  if (unidadInvalida(u)) throw new Error(`"${u}" no es una unidad de material`);
  return u;
}

// ---------- Materiales ----------
export interface DatosMaterial {
  id?: string;
  nombre: string;
  unidad: string;
  precio: number | null;
  proveedor: string | null;
  rubro_id: string | null;
}

const REPETIDO = "Ya existe un material con ese nombre y unidad. Si es el mismo, usá Combinar en el Preciario.";
const errorMaterial = (e: { code?: string; message: string }) =>
  new Error(e.code === "23505" ? REPETIDO : e.code === "PGRST202" ? "Falta ejecutar la migración 023 en Supabase." : e.message);

/** Crea un material o guarda su nombre, precio, proveedor y rubro. La unidad de uno existente se cambia con cambiarRubroUnidad. */
export async function guardarMaterial(d: DatosMaterial): Promise<Resultado<{ id: string }>> {
  return comoAdmin(async (supabase) => {
    const nombre = limpio(d.nombre);
    if (!nombre) throw new Error("El material necesita un nombre");
    if (d.precio != null && !numeroValido(d.precio)) throw new Error("El precio no es un número válido");
    const rubro_id = d.rubro_id || null;
    const datos = { precio: d.precio, proveedor: limpio(d.proveedor) || null, updated_at: new Date().toISOString() };
    if (!d.id) {
      const { data, error } = await supabase.from("pres_materiales").insert({ ...datos, nombre, unidad: unidadMaterial(d.unidad), rubro_id }).select("id").single();
      if (error) throw errorMaterial(error);
      return { id: data.id as string };
    }
    const { data: previo } = await supabase.from("pres_materiales").select("precio").eq("id", d.id).maybeSingle();
    const { error: e1 } = await supabase.rpc("pres_cambiar_material", { p_id: d.id, p_nombre: nombre, p_rubro: rubro_id, p_unidad: null });
    if (e1) throw errorMaterial(e1);
    // Un precio cambiado a mano deja de tener la fecha que traía del Excel
    const cambiaPrecio = !!previo && (previo.precio == null ? null : Number(previo.precio)) !== d.precio;
    const { error } = await supabase.from("pres_materiales").update({ ...datos, ...(cambiaPrecio ? { fecha_precio: null } : {}) }).eq("id", d.id);
    if (error) throw new Error(error.message);
    return { id: d.id };
  });
}

/** Cambia solo el nombre (desde Materiales por tarea). */
export async function renombrarMaterial(id: string, nombre: string): Promise<Resultado> {
  return comoAdmin(async (supabase) => {
    if (!limpio(nombre)) throw new Error("El material necesita un nombre");
    const { error } = await supabase.from("pres_materiales").update({ nombre: limpio(nombre), updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw errorMaterial(error);
    return {};
  });
}

export async function eliminarMaterial(id: string): Promise<Resultado> {
  return comoAdmin(async (supabase) => {
    const { error } = await supabase.rpc("pres_eliminar_material", { p_id: id });
    if (error) throw new Error(error.message);
    return {};
  });
}

export async function combinarMateriales(origen: string, destino: string, factor: number): Promise<Resultado> {
  return comoAdmin(async (supabase) => {
    if (!numeroValido(factor) || factor <= 0) throw new Error("La equivalencia tiene que ser mayor que cero");
    const { error } = await supabase.rpc("pres_combinar_materiales", { p_origen: origen, p_destino: destino, p_factor: factor });
    if (error) throw new Error(error.message);
    return {};
  });
}

export async function asignarRubros(filas: { id: string; rubro_id: string }[]): Promise<Resultado> {
  return comoAdmin(async (supabase) => {
    if (!filas.length) throw new Error("No hay materiales con rubro elegido");
    const { error } = await supabase.rpc("pres_asignar_rubros", { p: filas });
    if (error) throw new Error(error.message);
    return {};
  });
}

export async function crearRubroMaterial(nombre: string, prefijo: string): Promise<Resultado> {
  return comoAdmin(async (supabase) => {
    const datos = { nombre: limpio(nombre), prefijo: limpio(prefijo).toUpperCase(), orden: 50 };
    if (!datos.nombre) throw new Error("El rubro necesita un nombre");
    if (!/^[A-Z0-9]{2,3}$/.test(datos.prefijo)) throw new Error("El código del rubro son 2 o 3 números o letras, por ejemplo 09");
    const { error } = await supabase.from("pres_rubros_materiales").insert(datos);
    if (error) throw new Error(error.message.includes("duplicate") ? "Ya hay un rubro con ese prefijo" : error.message);
    return {};
  });
}

// ---------- Consumos por tarea ----------
export interface DatosConsumo {
  id?: string;
  tarea_id: string;
  material_id: string;
  consumo: number | null;
  desperdicio: number | null; // en %
  observaciones: string | null;
}

export async function guardarConsumo(d: DatosConsumo): Promise<Resultado> {
  return comoAdmin(async (supabase) => {
    if (!d.tarea_id || !d.material_id) throw new Error("Elegí el material");
    if (!numeroValido(d.consumo) || d.consumo <= 0) throw new Error("Cargá el consumo por unidad de la tarea");
    const datos = {
      tarea_id: d.tarea_id,
      material_id: d.material_id,
      consumo: d.consumo,
      desperdicio: (d.desperdicio ?? 0) / 100,
      observaciones: limpio(d.observaciones) || null,
    };
    const { error } = d.id
      ? await supabase.from("pres_consumos").update(datos).eq("id", d.id)
      : await supabase.from("pres_consumos").insert({ ...datos, orden: 9999 });
    if (error) throw new Error(error.message.includes("duplicate") ? "Ese material ya está cargado en la tarea" : error.message);
    return {};
  });
}

export async function eliminarConsumo(id: string): Promise<Resultado> {
  return comoAdmin(async (supabase) => {
    const { error } = await supabase.from("pres_consumos").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return {};
  });
}

/** Agrega un material a varias tareas a la vez. Las que ya lo tienen no se tocan. */
export async function asociarTareas(material_id: string, filas: { tarea_id: string; consumo: number | null; desperdicio: number | null }[]): Promise<Resultado> {
  return comoAdmin(async (supabase) => {
    if (!filas.length) throw new Error("Tildá al menos una tarea");
    if (filas.some((f) => !numeroValido(f.consumo) || f.consumo <= 0)) throw new Error("Cargá el consumo de cada tarea tildada");
    const { error } = await supabase.from("pres_consumos").upsert(
      filas.map((f) => ({ tarea_id: f.tarea_id, material_id, consumo: f.consumo, desperdicio: (f.desperdicio ?? 0) / 100, orden: 9999 })),
      { onConflict: "tarea_id,material_id", ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
    return {};
  });
}

/** Pide a la IA en qué tareas se usa un material y cuánto. No guarda nada. */
export async function sugerirTareasIA(material_id: string): Promise<Resultado<{ sugerencias: Sugerencia[] }>> {
  const { supabase } = await requerirAdmin();
  try {
    const [{ data: material }, { data: rubros }, tareas] = await Promise.all([
      supabase.from("pres_materiales").select("nombre, unidad").eq("id", material_id).maybeSingle(),
      supabase.from("pres_rubros").select("id, nombre").eq("activo", true),
      todasLasFilas<{ id: string; nombre: string; unidad: string; rubro_id: string }>((a, b) =>
        supabase.from("pres_tareas").select("id, nombre, unidad, rubro_id").eq("activa", true).order("id").range(a, b),
      ),
    ]);
    if (!material) throw new Error("No encontré el material");
    const nombreRubro = new Map(rubros?.map((r) => [r.id, r.nombre as string]));
    const candidatas = tareas.flatMap((t) => {
      const rubro = nombreRubro.get(t.rubro_id);
      return rubro ? [{ id: t.id, nombre: t.nombre, unidad: t.unidad, rubro }] : [];
    });
    return { ok: true, sugerencias: await sugerirTareas(material, candidatas) };
  } catch (e) {
    console.error("Sugerencia de tareas:", e);
    return { ok: false, mensaje: "No se pudo pedir la sugerencia a la IA. Podés elegir las tareas con el buscador." };
  }
}
