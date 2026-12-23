"use server";

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { mensajeOtraPestana, type TipoArchivo } from "@/lib/archivos";
import { archivoDeOtraPestana } from "@/lib/reconocerArchivo";
import { leerPlanillaMadre } from "@/lib/presupuestos/excel";
import { importarPlanilla, type ResumenImportacion } from "@/lib/presupuestos/importar";
import { sacarIva } from "@/lib/presupuestos/iva";
import { detalleAjuste } from "@/lib/presupuestos/ajuste";
import { INDICADORES } from "@/lib/presupuestos/indicadores";
import { unidadInvalida } from "@/lib/presupuestos/rubrosMateriales";
import { errorMigracion024 } from "@/lib/presupuestos/sugerenciasPrecio";
import { mejorarRedaccion } from "@/lib/redaccion";
import type { Resultado } from "./acciones-materiales";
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
  | { ok: false; mensaje: string; corresponde?: TipoArchivo }
  | { ok: true; aplicado: boolean; archivo: string; resumen: ResumenImportacion; preciario: ResumenPreciario | null; sinIva: string | null };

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
    const datos = await archivo.arrayBuffer();
    const otra = await archivoDeOtraPestana(datos, "madre");
    if (otra) return { ok: false, mensaje: mensajeOtraPestana(otra), corresponde: otra };
    const planilla = await leerPlanillaMadre(datos);
    // Si trae la hoja PRECIARIO se carga primero, así los consumos encuentran los materiales con su código y precio
    const hojaPreciario = formData.get("preciario") === "on" ? await leerPreciario(datos, true) : null;
    const avisosIva = new Set<string>();
    if (opciones.actualizarPrecios)
      avisosIva.add(
        ajustarIva(formData, planilla.sinIva, () => planilla.rubros.forEach((r) => r.tareas.forEach((t) => (t.precio_material = sacarIva(t.precio_material))))),
      );
    if (hojaPreciario)
      avisosIva.add(ajustarIva(formData, hojaPreciario.sinIva, () => hojaPreciario.materiales.forEach((m) => (m.precio = sacarIva(m.precio)))));
    const preciario = hojaPreciario && (await importarPreciario(supabase, hojaPreciario, true, aplicar));
    const resumen = await importarPlanilla(supabase, planilla, opciones, aplicar);
    if (aplicar) {
      await supabase.from("pres_importaciones").insert({ autor_id: user.id, archivo: archivo.name, resumen });
      revalidatePath(BASE, "layout");
      revalidatePath("/importar");
    }
    return { ok: true, aplicado: aplicar, archivo: archivo.name, resumen, preciario, sinIva: [...avisosIva].join(" ") || null };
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
  const lugar = { rubro_id: txt(formData, "rubro_id"), unidad: txt(formData, "unidad").toUpperCase() };
  const datos = {
    nombre: txt(formData, "nombre"),
    subtitulo: txt(formData, "subtitulo") || null,
    precio_material: num(formData, "precio_material") ?? 0,
    precio_mano_obra: num(formData, "precio_mano_obra") ?? 0,
    activa: formData.get("activa") !== "false",
    updated_at: new Date().toISOString(),
  };
  if (!datos.nombre || !lugar.unidad || !lugar.rubro_id) throw new Error("La tarea necesita rubro, nombre y unidad");
  if (id) {
    // El rubro y la unidad de una tarea existente se cambian con cambiarRubroUnidad
    const { error } = await supabase.from("pres_tareas").update(datos).eq("id", id);
    if (error) throw new Error(error.message);
  } else {
    const { count } = await supabase.from("pres_tareas").select("id", { count: "exact", head: true }).eq("rubro_id", lugar.rubro_id);
    const { error } = await supabase.from("pres_tareas").insert({ ...datos, ...lugar, orden: count ?? 0 });
    if (error) throw new Error(error.message.includes("duplicate") ? "Ya existe esa tarea en el rubro" : error.message);
  }
  revalidatePath(BASE, "layout");
}

/** Vuelve a tomar el precio de materiales de una tarea del preciario, en lugar del que se cargó a mano. */
export async function usarPrecioDelPreciario(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.from("pres_tareas").update({ material_del_preciario: true }).eq("id", txt(formData, "id"));
  if (error) throw new Error(error.message);
  revalidatePath(BASE, "layout");
}

// ---------- Preciario de materiales ----------
export type ResultadoPreciario =
  | null
  | { ok: false; mensaje: string; corresponde?: TipoArchivo }
  | { ok: true; aplicado: boolean; archivo: string; resumen: ResumenPreciario; sinIva: string | null };

/** Si los precios de materiales del Excel incluyen IVA, se lo saca. Devuelve qué se hizo, para mostrarlo en la vista previa. */
function ajustarIva(formData: FormData, yaSinIva: boolean, sacar: () => void): string {
  if (yaSinIva) return "Precios de materiales: el Excel dice que ya están sin IVA, se guardan como están.";
  if (formData.get("iva") !== "on") return "Precios de materiales: se guardan como están, sin sacarles el IVA.";
  sacar();
  return "Precios de materiales: se les saca el 21 % de IVA.";
}

export async function importarPreciarioExcel(_prev: ResultadoPreciario, formData: FormData): Promise<ResultadoPreciario> {
  const { supabase } = await requerirAdmin();
  const archivo = formData.get("archivo");
  if (!(archivo instanceof File) || !archivo.size) return { ok: false, mensaje: "Elegí el archivo Excel con los precios." };
  const aplicar = formData.get("modo") === "aplicar";
  try {
    const datos = await archivo.arrayBuffer();
    const otra = await archivoDeOtraPestana(datos, "preciario");
    if (otra) return { ok: false, mensaje: mensajeOtraPestana(otra), corresponde: otra };
    const leido = await leerPreciario(datos);
    const sinIva = ajustarIva(formData, leido.sinIva, () => leido.materiales.forEach((m) => (m.precio = sacarIva(m.precio))));
    const resumen = await importarPreciario(supabase, leido, formData.get("nuevos") === "on", aplicar);
    if (aplicar) revalidatePath("/presupuestos", "layout"); // los precios nuevos pasan a las tareas
    return { ok: true, aplicado: aplicar, archivo: archivo.name, resumen, sinIva };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo leer el archivo: ${(e as Error).message}` };
  }
}

// ---------- Tareas nuevas ----------
/** Aprueba una tarea nueva (en la planilla madre o en el preciario de materiales), la rechaza o la reabre. */
export async function resolverTareaNueva(formData: FormData): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  try {
    await resolver(supabase, formData);
  } catch (e) {
    return { ok: false, mensaje: (e as Error).message };
  }
  revalidatePath(BASE, "layout");
  return { ok: true };
}

async function resolver(supabase: SupabaseClient, formData: FormData) {
  const id = txt(formData, "id");
  const accion = txt(formData, "accion");
  const observaciones = txt(formData, "observaciones") || null;
  const revisada_at = new Date().toISOString();
  const guardar = async (datos: Record<string, unknown>) => {
    const { error } = await supabase.from("pres_tareas_nuevas").update(datos).eq("id", id);
    if (error) throw new Error(errorMigracion024(error));
  };

  if (accion === "rechazar") return guardar({ estado: "rechazada", observaciones, revisada_at });
  if (accion === "reabrir") return guardar({ estado: "pendiente", revisada_at: null });
  if (accion !== "aprobar") return;

  const { data: actual } = await supabase.from("pres_tareas_nuevas").select("estado").eq("id", id).maybeSingle();
  if (actual?.estado !== "pendiente") throw new Error("Esta tarea ya fue resuelta. Actualizá la página.");
  const rubro_id = txt(formData, "rubro_id");
  const nombre = txt(formData, "nombre").replace(/\s+/g, " ");
  const unidad = txt(formData, "unidad").toUpperCase();
  const precio_material = num(formData, "precio_material");
  if (!rubro_id || !nombre || !unidad) throw new Error("Para aprobarla elegí el rubro y completá nombre y unidad");
  const resuelta = { estado: "aprobada", observaciones, revisada_at, nombre, unidad, precio_material };

  if (txt(formData, "destino") === "preciario") {
    if (unidadInvalida(unidad)) throw new Error(`"${unidad}" no es una unidad de material`);
    const { data: material, error } = await supabase
      .from("pres_materiales")
      .insert({ nombre, unidad, rubro_id, precio: precio_material })
      .select("id")
      .single();
    if (error) throw new Error(error.code === "23505" ? "Ese material ya existe en el preciario con esa unidad" : error.message);
    return guardar({ ...resuelta, precio_mano_obra: null, material_id: material.id });
  }

  const precio_mano_obra = num(formData, "precio_mano_obra");
  const { count } = await supabase.from("pres_tareas").select("id", { count: "exact", head: true }).eq("rubro_id", rubro_id);
  const { data: tarea, error } = await supabase
    .from("pres_tareas")
    .insert({ rubro_id, nombre, unidad, precio_material: precio_material ?? 0, precio_mano_obra: precio_mano_obra ?? 0, orden: count ?? 0 })
    .select("id")
    .single();
  if (error) throw new Error(error.code === "23505" ? "Esa tarea ya existe en el rubro elegido" : error.message);
  return guardar({ ...resuelta, precio_mano_obra, rubro_id, tarea_id: tarea.id });
}

/** Pide a la IA una mejor redacción para las tareas pendientes y la guarda, así no se vuelve a pedir. */
export async function sugerirRedacciones(ids: string[]): Promise<Resultado<{ textos: Record<string, string> }>> {
  const { supabase } = await requerirAdmin();
  try {
    const [{ data: tareas }, { data: rubros }] = await Promise.all([
      supabase.from("pres_tareas_nuevas").select("id, nombre, unidad, rubro_id").in("id", ids.slice(0, 120)).eq("estado", "pendiente"),
      supabase.from("pres_rubros").select("id, nombre"),
    ]);
    const nombreRubro = new Map(rubros?.map((r) => [r.id, r.nombre as string]));
    const textos = await mejorarRedaccion(
      supabase,
      (tareas ?? []).map((t) => ({ id: t.id, texto: t.nombre, unidad: t.unidad, rubro: nombreRubro.get(t.rubro_id) })),
    );
    await Promise.all(
      (tareas ?? []).filter((t) => textos[t.id]).map((t) =>
        supabase.from("pres_tareas_nuevas").update({ nombre_sugerido: textos[t.id], sugerido_para: t.nombre }).eq("id", t.id),
      ),
    );
    return { ok: true, textos };
  } catch (e) {
    console.error("Redacción de tareas nuevas:", e);
    return { ok: false, mensaje: "La IA no respondió: por ahora no hay redacción sugerida." };
  }
}

// ---------- Precios sugeridos ----------
/** Aprueba (cambia el precio en la planilla madre o el preciario), rechaza o reabre una sugerencia de precio. */
export async function resolverSugerencia(formData: FormData): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  try {
    const { error } = await supabase.rpc("pres_resolver_sugerencia", {
      p_id: txt(formData, "id"),
      p_accion: txt(formData, "accion"),
      p_material: num(formData, "precio_material"),
      p_mano_obra: num(formData, "precio_mano_obra"),
      p_obs: txt(formData, "observaciones"),
    });
    if (error) return { ok: false, mensaje: errorMigracion024(error) };
  } catch (e) {
    return { ok: false, mensaje: (e as Error).message };
  }
  // Los precios se ven en los presupuestos, en la consulta de precios y en los informes
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------- Ajustes ----------
export type ResultadoAjuste = null | { ok: boolean; mensaje: string };

export async function aplicarAjuste(_prev: ResultadoAjuste, formData: FormData): Promise<ResultadoAjuste> {
  const { supabase } = await requerirAdmin();
  try {
    const material = (num(formData, "pct_material") ?? 0) / 100;
    const manoObra = (num(formData, "pct_mano_obra") ?? 0) / 100;
    if (Math.abs(material) > 1 || Math.abs(manoObra) > 1) return { ok: false, mensaje: "El ajuste no puede superar el 100 %." };
    // Sin la 027 el ajuste viejo no toca el preciario y deja la lista madre desfasada
    const { error: falta } = await supabase.from("pres_ajustes").select("materiales_afectados").limit(1);
    if (falta) return { ok: false, mensaje: "Falta ejecutar la migración 027 en Supabase para poder ajustar los precios." };
    const { data: id, error } = await supabase.rpc("pres_aplicar_ajuste", {
      p_material: material,
      p_mano_obra: manoObra,
      p_obs: txt(formData, "observaciones"),
    });
    if (error) return { ok: false, mensaje: error.message };
    revalidatePath("/presupuestos", "layout");
    const { data: a } = await supabase.from("pres_ajustes").select("materiales_afectados, tareas_recalculadas, tareas_afectadas").eq("id", id).maybeSingle();
    return { ok: true, mensaje: `Ajuste aplicado: ${a ? detalleAjuste(a) : "precios actualizados"}.` };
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
