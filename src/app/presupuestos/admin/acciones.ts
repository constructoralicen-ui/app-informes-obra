"use server";

import { revalidatePath } from "next/cache";
import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { leerPlanillaMadre } from "@/lib/presupuestos/excel";
import { importarPlanilla, type ResumenImportacion } from "@/lib/presupuestos/importar";
import { INDICADORES } from "@/lib/presupuestos/indicadores";
import { importarPreciario, leerPreciario, type ResumenPreciario } from "@/lib/presupuestos/preciario";

const BASE = "/presupuestos/admin";

const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
/** Número escrito a la argentina o con punto: "1.234,5", "1234.5", "1234". Vacío = null. */
function num(f: FormData, k: string): number | null {
  let s = txt(f, k).replace(/[$\s%]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  if (!Number.isFinite(n)) throw new Error(`"${txt(f, k)}" no es un número válido`);
  return n;
}

// ---------- Importar Excel madre ----------
export type ResultadoImportacion =
  | null
  | { ok: false; mensaje: string }
  | { ok: true; aplicado: boolean; archivo: string; resumen: ResumenImportacion };

export async function importarMadre(_prev: ResultadoImportacion, formData: FormData): Promise<ResultadoImportacion> {
  const { supabase, user } = await requerirAdmin();
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || !archivo.size) return { ok: false, mensaje: "Elegí el archivo Excel de la planilla madre." };
  const aplicar = formData.get("modo") === "aplicar";
  const opciones = {
    actualizarPrecios: formData.get("precios") === "on",
    reemplazarConsumos: formData.get("consumos") === "on",
  };
  try {
    const planilla = await leerPlanillaMadre(await archivo.arrayBuffer());
    const resumen = await importarPlanilla(supabase, planilla, opciones, aplicar);
    if (aplicar) {
      await supabase.from("pres_importaciones").insert({ autor_id: user.id, archivo: archivo.name, resumen });
      revalidatePath(BASE, "layout");
    }
    return { ok: true, aplicado: aplicar, archivo: archivo.name, resumen };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo leer el archivo: ${(e as Error).message}` };
  }
}

// ---------- Planilla madre: rubros y tareas ----------
export async function guardarRubro(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const id = txt(formData, "id");
  const datos = {
    codigo: txt(formData, "codigo") || "X",
    nombre: txt(formData, "nombre").toUpperCase(),
    ...(formData.has("activo") ? { activo: formData.get("activo") === "true" } : {}),
  };
  if (!datos.nombre) throw new Error("El rubro necesita un nombre");
  if (id) {
    const { error } = await supabase.from("pres_rubros").update(datos).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { count } = await supabase.from("pres_rubros").select("id", { count: "exact", head: true });
    const { error } = await supabase.from("pres_rubros").insert({ ...datos, orden: count ?? 0 });
    if (error) throw new Error(error.message.includes("duplicate") ? "Ya existe un rubro con ese nombre" : error.message);
  }
  revalidatePath(BASE, "layout");
}

export async function guardarTarea(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const id = txt(formData, "id");
  const datos = {
    rubro_id: txt(formData, "rubro_id"),
    nombre: txt(formData, "nombre"),
    unidad: txt(formData, "unidad").toUpperCase(),
    subtitulo: txt(formData, "subtitulo") || null,
    precio_material: num(formData, "precio_material") ?? 0,
    precio_mano_obra: num(formData, "precio_mano_obra") ?? 0,
    activa: formData.get("activa") !== "false",
    updated_at: new Date().toISOString(),
  };
  if (!datos.nombre || !datos.unidad || !datos.rubro_id) throw new Error("La tarea necesita rubro, nombre y unidad");
  if (id) {
    const { error } = await supabase.from("pres_tareas").update(datos).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { count } = await supabase.from("pres_tareas").select("id", { count: "exact", head: true }).eq("rubro_id", datos.rubro_id);
    const { error } = await supabase.from("pres_tareas").insert({ ...datos, orden: count ?? 0 });
    if (error) throw new Error(error.message.includes("duplicate") ? "Ya existe esa tarea en el rubro" : error.message);
  }
  revalidatePath(BASE, "layout");
}

// ---------- Materiales por tarea ----------
export async function guardarConsumo(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const id = txt(formData, "id");
  const tarea_id = txt(formData, "tarea_id");
  let material_id = txt(formData, "material_id");
  const nuevoMaterial = txt(formData, "material_nuevo");
  if (!material_id && nuevoMaterial) {
    const unidad = txt(formData, "unidad_material").toUpperCase() || "U";
    const { data: existe } = await supabase.from("pres_materiales").select("id").ilike("nombre", nuevoMaterial).eq("unidad", unidad).maybeSingle();
    if (existe) material_id = existe.id;
    else {
      const { data, error } = await supabase.from("pres_materiales").insert({ nombre: nuevoMaterial, unidad }).select("id").single();
      if (error) throw new Error(error.message);
      material_id = data.id;
    }
  }
  const consumo = num(formData, "consumo");
  if (!tarea_id || !material_id || consumo == null) throw new Error("Elegí el material y cargá el consumo por unidad");
  const desperdicio = (num(formData, "desperdicio") ?? 0) / 100;
  const datos = { tarea_id, material_id, consumo, desperdicio, observaciones: txt(formData, "observaciones") || null };
  const { error } = id
    ? await supabase.from("pres_consumos").update(datos).eq("id", id)
    : await supabase.from("pres_consumos").insert(datos);
  if (error) throw new Error(error.message.includes("duplicate") ? "Ese material ya está cargado en la tarea" : error.message);
  revalidatePath(`${BASE}/materiales`);
}

export async function eliminarConsumo(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.from("pres_consumos").delete().eq("id", txt(formData, "id"));
  if (error) throw new Error(error.message);
  revalidatePath(`${BASE}/materiales`);
}

// ---------- Preciario de materiales ----------
export async function guardarMaterial(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const id = txt(formData, "id");
  const datos = {
    nombre: txt(formData, "nombre").replace(/\s+/g, " "),
    unidad: txt(formData, "unidad").toUpperCase() || "U",
    codigo: txt(formData, "codigo") || null,
    precio: num(formData, "precio"),
    proveedor: txt(formData, "proveedor") || null,
    updated_at: new Date().toISOString(),
  };
  if (!datos.nombre) throw new Error("El material necesita un nombre");
  const { error } = id
    ? await supabase.from("pres_materiales").update(datos).eq("id", id)
    : await supabase.from("pres_materiales").insert(datos);
  if (error) throw new Error(error.message.includes("duplicate") ? "Ya existe ese material con esa unidad" : error.message);
  revalidatePath(`${BASE}/preciario`);
  revalidatePath(`${BASE}/materiales`);
}

export async function eliminarMaterial(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.from("pres_materiales").delete().eq("id", txt(formData, "id"));
  if (error)
    throw new Error(error.message.includes("foreign key") ? "Ese material se usa en tareas: quitalo primero de Materiales por tarea" : error.message);
  revalidatePath(`${BASE}/preciario`);
}

export type ResultadoPreciario =
  | null
  | { ok: false; mensaje: string }
  | { ok: true; aplicado: boolean; archivo: string; resumen: ResumenPreciario };

export async function importarPreciarioExcel(_prev: ResultadoPreciario, formData: FormData): Promise<ResultadoPreciario> {
  const { supabase } = await requerirAdmin();
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || !archivo.size) return { ok: false, mensaje: "Elegí el archivo Excel con los precios." };
  const aplicar = formData.get("modo") === "aplicar";
  try {
    const leido = await leerPreciario(await archivo.arrayBuffer());
    const resumen = await importarPreciario(supabase, leido, formData.get("nuevos") === "on", aplicar);
    if (aplicar) revalidatePath(`${BASE}/preciario`);
    return { ok: true, aplicado: aplicar, archivo: archivo.name, resumen };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo leer el archivo: ${(e as Error).message}` };
  }
}

// ---------- Tareas nuevas ----------
export async function resolverTareaNueva(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const id = txt(formData, "id");
  const accion = txt(formData, "accion");
  const observaciones = txt(formData, "observaciones") || null;
  const revisada_at = new Date().toISOString();

  if (accion === "rechazar") {
    const { error } = await supabase.from("pres_tareas_nuevas").update({ estado: "rechazada", observaciones, revisada_at }).eq("id", id);
    if (error) throw new Error(error.message);
  } else if (accion === "aprobar") {
    const rubro_id = txt(formData, "rubro_id");
    const nombre = txt(formData, "nombre");
    const unidad = txt(formData, "unidad").toUpperCase();
    if (!rubro_id || !nombre || !unidad) throw new Error("Para aprobarla elegí el rubro y completá nombre y unidad");
    const { count } = await supabase.from("pres_tareas").select("id", { count: "exact", head: true }).eq("rubro_id", rubro_id);
    const { data: tarea, error } = await supabase
      .from("pres_tareas")
      .insert({
        rubro_id,
        nombre,
        unidad,
        precio_material: num(formData, "precio_material") ?? 0,
        precio_mano_obra: num(formData, "precio_mano_obra") ?? 0,
        orden: count ?? 0,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message.includes("duplicate") ? "Esa tarea ya existe en el rubro elegido" : error.message);
    const { error: e2 } = await supabase
      .from("pres_tareas_nuevas")
      .update({
        estado: "aprobada",
        observaciones,
        revisada_at,
        tarea_id: tarea.id,
        rubro_id,
        nombre,
        unidad,
        precio_material: num(formData, "precio_material"),
        precio_mano_obra: num(formData, "precio_mano_obra"),
      })
      .eq("id", id);
    if (e2) throw new Error(e2.message);
  } else if (accion === "reabrir") {
    const { error } = await supabase.from("pres_tareas_nuevas").update({ estado: "pendiente", revisada_at: null }).eq("id", id);
    if (error) throw new Error(error.message);
  }
  revalidatePath(BASE, "layout");
}

// ---------- Ajustes ----------
export type ResultadoAjuste = null | { ok: boolean; mensaje: string };

export async function aplicarAjuste(_prev: ResultadoAjuste, formData: FormData): Promise<ResultadoAjuste> {
  const { supabase } = await requerirAdmin();
  try {
    const material = (num(formData, "pct_material") ?? 0) / 100;
    const manoObra = (num(formData, "pct_mano_obra") ?? 0) / 100;
    if (Math.abs(material) > 1 || Math.abs(manoObra) > 1) return { ok: false, mensaje: "El ajuste no puede superar el 100 %." };
    const { error } = await supabase.rpc("pres_aplicar_ajuste", {
      p_material: material,
      p_mano_obra: manoObra,
      p_obs: txt(formData, "observaciones"),
    });
    if (error) return { ok: false, mensaje: error.message };
    revalidatePath(BASE, "layout");
    return { ok: true, mensaje: "Ajuste aplicado a todos los precios de la planilla madre." };
  } catch (e) {
    return { ok: false, mensaje: (e as Error).message };
  }
}

export async function deshacerAjuste(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.rpc("pres_deshacer_ajuste", { p_id: Number(txt(formData, "id")) });
  if (error) throw new Error(error.message);
  revalidatePath(BASE, "layout");
}

export async function guardarIndicadores(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const mes = txt(formData, "periodo"); // YYYY-MM
  if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error("Elegí el mes");
  const periodo = `${mes}-01`;
  const guardar = [];
  const borrar = [];
  for (const i of INDICADORES) {
    // Si quedó el valor publicado que ya venía en el campo, no se guarda: así toma las rectificaciones.
    const publicado = txt(formData, `publicado_${i.clave}`);
    const valor = publicado && txt(formData, `valor_${i.clave}`) === publicado ? null : num(formData, `valor_${i.clave}`);
    const variacionPct = num(formData, `var_${i.clave}`);
    if (valor == null && variacionPct == null) borrar.push(i.clave);
    else
      guardar.push({
        periodo,
        indicador: i.clave,
        valor,
        variacion: variacionPct == null ? null : variacionPct / 100,
        fuente: i.fuente,
        updated_at: new Date().toISOString(),
      });
  }
  if (guardar.length) {
    const { error } = await supabase.from("pres_indicadores").upsert(guardar, { onConflict: "periodo,indicador" });
    if (error) throw new Error(error.message);
  }
  if (borrar.length) await supabase.from("pres_indicadores").delete().eq("periodo", periodo).in("indicador", borrar);
  revalidatePath(`${BASE}/ajustes`);
}
