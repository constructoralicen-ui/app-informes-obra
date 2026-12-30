"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requerirSector, requerirUsuario } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import { puedeEditar } from "@/lib/permisos";
import { esCelular } from "@/lib/dispositivo";
import { programarEnDrive } from "@/lib/drive/guardar";
import { condicionesQueFaltan, textoQueFalta, observacionesParaEditar, origenComparativa, PRECIOS_LICEN, proveedorNuevo, type Proveedor, type TareaComparada } from "@/lib/comparativas/calculo";
import { cargarComparativa, faltaMigracion, type ComparativaDB } from "@/lib/comparativas/datos";
import { camposParaEnviar, enviarComparativa, registrarAltas, type CamposEnvio, type ResultadoEnvio } from "@/lib/comparativas/clickup";
import { leerMadre, quitarSugerenciasGanador, sugerirPreciosGanador, type TareaMadre } from "@/lib/comparativas/preciosMadre";
import { cargarMadre } from "@/lib/presupuestos/datos";
import { pesos } from "@/lib/presupuestos/formato";
import { opcionParecida } from "@/lib/presupuestos/parecidas";
import { sugerirConIA, type Sugerencia } from "@/lib/presupuestos/sugerir";
import { insertarTareasNuevas } from "@/lib/presupuestos/tareasNuevas";
import { claveTexto } from "@/lib/presupuestos/texto";
import { mejorarRedaccion } from "@/lib/redaccion";

const txt = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const errorDe = (e: unknown) => (e instanceof Error ? e.message : "error");
const SIN_PERMISO = "No tenés permiso para editar esta comparativa.";

/** Comparativa que el usuario puede editar, con sus tareas; null si no puede o no existe. */
async function editable(id: string) {
  const ctx = await requerirUsuario();
  if (!puedeEditar(ctx.perfil, "presupuestos")) return null;
  const [{ data: puede }, datos] = await Promise.all([ctx.supabase.rpc("comp_puede_editar", { c: id }), cargarComparativa(ctx.supabase, id)]);
  return puede && datos ? { ...ctx, ...datos } : null;
}

/** Crea una comparativa con tres proveedores para completar y la columna de Precios Licen al final. */
export async function crearComparativa(formData: FormData) {
  const { supabase, user, perfil } = await requerirSector("presupuestos", "edicion");
  if (await esCelular()) throw new Error("Las comparativas se arman desde la web, no desde el celular.");
  const obra = txt(formData, "obra");
  const nombre = txt(formData, "nombre");
  const proveedores = [proveedorNuevo(crypto.randomUUID()), proveedorNuevo(crypto.randomUUID()), proveedorNuevo(crypto.randomUUID()), proveedorNuevo(crypto.randomUUID(), true)];
  // Sin obra no hay permiso de obra que comprobar en la base: alcanza con el del sector, verificado arriba
  const { data, error } = await (obra || perfil.rol === "admin" ? supabase : createAdminClient())
    .from("comp_comparativas")
    .insert({
      autor_id: user.id,
      obra_id: obra || null,
      nombre: /comparativa/i.test(nombre) ? nombre : `Comparativa ${nombre}`.trim(),
      proveedores,
      observaciones: observacionesParaEditar({ observaciones: null, proveedores }),
    })
    .select("id")
    .single();
  if (error) throw new Error(faltaMigracion(error) ? "Falta ejecutar la migración 026 en Supabase." : error.message);
  redirect(`/comparativas/${data.id}`);
}

export interface DatosComparativa {
  nombre: string;
  fecha: string;
  proveedores: Proveedor[];
  ganador_id: string | null;
  observaciones: string;
  tareas: TareaComparada[];
}

const numero = (n: unknown) => (n != null && Number.isFinite(Number(n)) ? Number(n) : null);

export async function guardarComparativa(id: string, d: DatosComparativa): Promise<{ ok: boolean; mensaje?: string; guardado?: string }> {
  const { supabase } = await requerirUsuario();
  const licen = d.proveedores.filter((p) => p.licen);
  const proveedores = [...d.proveedores.filter((p) => !p.licen), ...licen.map((p) => ({ ...p, nombre: PRECIOS_LICEN }))].map((p) => ({
    ...p,
    iva: Math.max(0, Math.min(1, numero(p.iva) ?? 0)),
    costo_final: numero(p.costo_final),
  }));
  const ids = new Set(proveedores.map((p) => p.id));
  const { tareas, ...datos } = d;
  const { error } = await supabase.rpc("comp_guardar", {
    p_id: id,
    p_datos: { ...datos, proveedores, ganador_id: proveedores.some((p) => p.id === d.ganador_id && !p.licen) ? d.ganador_id : null },
    p_tareas: tareas.map((t) => ({
      ...t,
      cantidad: numero(t.cantidad),
      precios: Object.fromEntries(Object.entries(t.precios).filter(([p, v]) => ids.has(p) && numero(v) != null)),
    })),
  });
  if (error) return { ok: false, mensaje: error.message };
  // La hora de la base es la versión con la que se reconoce si lo recuperado en un dispositivo quedó viejo
  const { data } = await supabase.from("comp_comparativas").select("updated_at").eq("id", id).maybeSingle<{ updated_at: string }>();
  return { ok: true, guardado: data?.updated_at ?? new Date().toISOString() };
}

/** Pone o cambia la obra de una comparativa que todavía no se envió a ClickUp. */
export async function asignarObra(id: string, obraId: string): Promise<{ ok: boolean; mensaje: string }> {
  const ctx = await editable(id);
  if (!ctx) return { ok: false, mensaje: SIN_PERMISO };
  if (ctx.comparativa.clickup_task_id) return { ok: false, mensaje: "La comparativa ya está en ClickUp: no se le puede cambiar la obra." };
  const { data: puede } = await ctx.supabase.rpc("puede_editar", { o: obraId });
  if (!puede) return { ok: false, mensaje: "No tenés permiso para cargar comparativas en esa obra." };
  const { data, error } = await ctx.supabase.from("comp_comparativas").update({ obra_id: obraId }).eq("id", id).is("clickup_task_id", null).select("id");
  if (error || !data?.length) return { ok: false, mensaje: error?.message ?? SIN_PERMISO };
  // En Drive solo están las finalizadas: el PDF pasa a la carpeta de la obra nueva
  if (ctx.comparativa.estado === "finalizada") programarEnDrive("comparativa", id);
  refrescar(ctx.comparativa);
  revalidatePath(`/obras/${obraId}`);
  return { ok: true, mensaje: "Obra guardada." };
}

export async function eliminarComparativa(formData: FormData) {
  const { supabase } = await requerirUsuario();
  const { data, error } = await supabase.from("comp_comparativas").delete().eq("id", txt(formData, "id")).select("obra_id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Solo puede eliminarla quien la creó o el administrador.");
  revalidatePath("/comparativas");
  redirect(data[0].obra_id ? `/obras/${data[0].obra_id}?ver=comparativas` : "/comparativas");
}

type TareaTexto = { id: string; texto: string; rubro: string | null; unidad: string | null };

/** Redacción profesional sugerida para cada tarea (id → texto). No guarda nada: el usuario elige cuáles usar. */
export async function mejorarTareas(tareas: TareaTexto[]): Promise<{ ok: true; textos: Record<string, string> } | { ok: false; mensaje: string }> {
  const { supabase } = await requerirSector("presupuestos", "edicion");
  try {
    return { ok: true, textos: await mejorarRedaccion(supabase, tareas) };
  } catch (e) {
    console.error("Mejorar redacción de comparativa:", e);
    return { ok: false, mensaje: "La IA no pudo revisar la redacción. Probá de nuevo." };
  }
}

/** Tareas de la lista madre que corresponden a cada tarea de la comparativa, según la IA. */
export async function coincidenciasMadre(tareas: TareaTexto[]): Promise<{ ok: true; sugerencias: Record<string, Sugerencia> } | { ok: false; mensaje: string }> {
  const { supabase } = await requerirSector("presupuestos", "edicion");
  try {
    const madre = (await cargarMadre(supabase)).flatMap((r) => r.tareas.map((t) => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, subtitulo: t.subtitulo, rubro: r.nombre })));
    return { ok: true, sugerencias: await sugerirConIA(null, tareas.map((t) => ({ id: t.id, titulo: t.texto, rubro: t.rubro, unidad: t.unidad })), madre) };
  } catch (e) {
    console.error("Coincidencias de comparativa:", e);
    return { ok: false, mensaje: "La IA no pudo comparar las tareas con la lista madre. Probá de nuevo." };
  }
}

export type ResultadoFinalizar = { ok: boolean; mensaje: string; avisos: string[] };

/**
 * Cierra la comparativa con su ganador: manda a Tareas Nuevas las tareas que no están en la lista madre,
 * sugiere cambiar los precios de Licen que se alejan de los del ganador y compara los proveedores con los de ClickUp.
 */
export async function finalizarComparativa(id: string): Promise<ResultadoFinalizar> {
  const falla = (mensaje: string): ResultadoFinalizar => ({ ok: false, mensaje, avisos: [] });
  const ctx = await editable(id);
  if (!ctx) return falla(SIN_PERMISO);
  const { supabase, user, perfil, comparativa: c, tareas } = ctx;
  if (c.estado === "finalizada") return falla("La comparativa ya está finalizada.");
  const ganador = c.proveedores.find((p) => p.id === c.ganador_id && !p.licen);
  if (!ganador) return falla("Elegí el proveedor ganador.");
  if (!tareas.length) return falla("Cargá al menos una tarea.");
  if (tareas.some((t) => !t.nombre.trim())) return falla("Hay tareas sin nombre: completalas o quitalas.");
  if (!tareas.some((t) => t.precios[ganador.id])) return falla("El proveedor ganador no tiene ningún precio cargado.");
  const sinNombre = c.proveedores.findIndex((p) => !p.nombre.trim() && (p.id === ganador.id || tareas.some((t) => t.precios[p.id])));
  if (sinNombre >= 0) return falla(`Ponele nombre al proveedor ${sinNombre + 1}.`);

  const faltan = condicionesQueFaltan(c.proveedores, tareas);
  if (faltan.length) return falla(textoQueFalta(faltan));

  // ---------- Tareas que no están en la lista madre ----------
  let nuevas: typeof tareas;
  let madre: TareaMadre[];
  try {
    const [filasMadre, { data: rubros }] = await Promise.all([
      leerMadre(supabase),
      supabase.from("pres_rubros").select("id, nombre").eq("activo", true),
    ]);
    madre = filasMadre;
    const nombres = new Set(madre.map((t) => claveTexto(t.nombre)));
    nuevas = tareas.filter((t) => !t.tarea_id && !t.material_id && !t.tarea_nueva_id && !nombres.has(claveTexto(t.nombre)));
    if (nuevas.length) {
      const rubroDe = (r: string) => {
        const nombre = r ? opcionParecida(r, (rubros ?? []).map((x) => x.nombre)) : null;
        return rubros?.find((x) => x.nombre === nombre)?.id ?? null;
      };
      const ids = new Map(nuevas.map((t) => [t.id, crypto.randomUUID()]));
      const filas = nuevas.map((t) => ({
        id: ids.get(t.id),
        autor_id: user.id,
        origen: `${origenComparativa(c.nombre)}${c.obras ? ` (${c.obras.nombre})` : ""}${t.precios[ganador.id] ? ` · ${ganador.nombre}: ${pesos(t.precios[ganador.id])} sin IVA` : ""}`,
        rubro_id: rubroDe(t.rubro),
        nombre: t.nombre,
        unidad: t.unidad || null,
        texto_original: t.nombre_original ?? t.nombre,
      }));
      const { error } = await insertarTareasNuevas(supabase, filas);
      if (error) return falla(`No se pudieron registrar las tareas nuevas: ${error.message}`);
      // De a una: así queda anotado y al volver a finalizar no se repiten
      const vinculos = await Promise.all(nuevas.map((t) => supabase.from("comp_tareas").update({ tarea_nueva_id: ids.get(t.id) }).eq("id", t.id)));
      const fallo = vinculos.find((v) => v.error);
      if (fallo) return falla(fallo.error!.message);
    }
  } catch (e) {
    return falla(errorDe(e));
  }

  const { data: cerrada, error } = await supabase
    .from("comp_comparativas")
    .update({ estado: "finalizada", finalizada_at: new Date().toISOString() })
    .eq("id", id)
    .eq("estado", "borrador")
    .select("id");
  if (error || !cerrada?.length) return falla(error?.message ?? "La comparativa ya está finalizada.");

  programarEnDrive("comparativa", id);
  const avisos = nuevas.length ? [`${nuevas.length === 1 ? "1 tarea que no estaba" : `${nuevas.length} tareas que no estaban`} en la lista madre ${nuevas.length === 1 ? "pasó" : "pasaron"} a Tareas Nuevas.`] : [];
  const admin = createAdminClient();
  avisos.push(...(await sugerirPreciosGanador(supabase, admin, c, tareas, madre, { id: user.id, nombre: perfil.nombre || perfil.email })));
  avisos.push(...(await registrarAltas(admin, c, user.id)));
  refrescar(c);
  return { ok: true, mensaje: `Comparativa finalizada. Ganador: ${ganador.nombre}.`, avisos };
}

export async function reabrirComparativa(id: string): Promise<ResultadoFinalizar> {
  const ctx = await editable(id);
  if (!ctx) return { ok: false, mensaje: SIN_PERMISO, avisos: [] };
  const { error } = await ctx.supabase.from("comp_comparativas").update({ estado: "borrador", finalizada_at: null }).eq("id", id);
  if (error) return { ok: false, mensaje: error.message, avisos: [] };
  if (ctx.comparativa.estado === "finalizada") await quitarSugerenciasGanador(ctx.supabase, createAdminClient(), ctx.comparativa, ctx.tareas);
  refrescar(ctx.comparativa);
  return { ok: true, mensaje: "Comparativa abierta para editar.", avisos: [] };
}

/** Presupuesto y Pago, para completarlos en la ventana antes de enviar. */
export async function leerCamposEnvio(id: string): Promise<CamposEnvio | { error: string }> {
  const ctx = await editable(id);
  if (!ctx) return { error: SIN_PERMISO };
  try {
    return await camposParaEnviar(ctx.comparativa);
  } catch (e) {
    return { error: `No se pudieron leer los campos de ClickUp: ${errorDe(e)}` };
  }
}

export async function enviarComparativaAClickUp(id: string, campos: Record<string, string>): Promise<ResultadoEnvio> {
  const ctx = await editable(id);
  if (!ctx) return { ok: false, mensaje: SIN_PERMISO, avisos: [] };
  const h = await headers();
  const origen = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const r = await enviarComparativa(createAdminClient(), ctx.comparativa, ctx.tareas, origen, campos);
  refrescar(ctx.comparativa);
  return r;
}

function refrescar(c: ComparativaDB) {
  revalidatePath(`/comparativas/${c.id}`, "layout");
  revalidatePath("/comparativas");
  if (c.obra_id) revalidatePath(`/obras/${c.obra_id}`);
  revalidatePath("/configuracion", "layout");
}
