"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { guardarCambios } from "@/app/acciones";
import { puedeEditarInforme, requerirUsuario } from "@/lib/auth";
import { puedeEditar } from "@/lib/permisos";
import { documentoDe } from "@/lib/drive/documentos";
import { programarEnDrive } from "@/lib/drive/guardar";
import { opcionesVigentes } from "@/lib/desplegables";
import { parsearOpciones } from "@/lib/guia";
import { enviarAClickUp } from "@/lib/procesar";
import { claveUnidad, opcionParecida } from "@/lib/presupuestos/parecidas";
import { insertarTareasNuevas } from "@/lib/presupuestos/tareasNuevas";
import { claveTexto } from "@/lib/presupuestos/texto";
import type { Tarea } from "@/lib/tipos";

export interface FilaConfirmada {
  /** Tarea del informe de la que sale; null si se agregó al confirmar. */
  tarea_informe_id: string | null;
  /** Tarea de la lista madre elegida; null si es una tarea nueva. */
  madre_id: string | null;
  nombre: string;
  unidad: string;
  cantidad: number | null;
  ubicacion: string;
  /** Solo para tareas nuevas o modificadas. */
  rubro_id: string | null;
  precio_material: number | null;
  precio_mano_obra: number | null;
}

export type ResultadoConfirmar = { ok: true; id: string; avisos: string[] } | { ok: false; mensaje: string };

interface MadreDB {
  id: string;
  rubro_id: string;
  nombre: string;
  unidad: string;
  precio_material: number;
  precio_mano_obra: number;
  orden: number;
}

const errorDe = (e: unknown) => (e instanceof Error ? e.message : "error");
const precio = (n: number | null) => (n != null && Number.isFinite(n) && n >= 0 ? n : null);

/**
 * Crea el presupuesto (o el listado de materiales) con las tareas confirmadas, propone las tareas nuevas
 * al administrador y lleva los cambios de texto, cantidad y ubicación al informe y a ClickUp.
 */
export async function confirmarPresupuesto(
  informeId: string,
  d: { tipo: "presupuesto" | "materiales"; titulo: string; filas: FilaConfirmada[] },
): Promise<ResultadoConfirmar> {
  const { supabase, user, perfil } = await requerirUsuario();
  const { data: informe } = await supabase
    .from("informes")
    .select("id, titulo, tipo, obra_id, tanda_id, clickup_task_id, obras(nombre, clickup_list_id), profiles(nombre, email)")
    .eq("id", informeId)
    .maybeSingle();
  if (!informe) return { ok: false, mensaje: "No encontré el informe." };
  if (!(await puedeEditarInforme(informe))) return { ok: false, mensaje: "No tenés permiso para editar esta obra." };
  if (!puedeEditar(perfil, "presupuestos")) return { ok: false, mensaje: "No tenés permiso para armar presupuestos." };

  const filas = d.filas.map((f) => ({
    ...f,
    nombre: f.nombre.trim(),
    unidad: f.unidad.trim().toUpperCase(),
    ubicacion: f.ubicacion.trim(),
    cantidad: f.cantidad != null && Number.isFinite(f.cantidad) && f.cantidad >= 0 ? f.cantidad : null,
  }));
  if (!filas.length) return { ok: false, mensaje: "Elegí al menos una tarea." };
  if (filas.some((f) => !f.nombre || !f.unidad)) return { ok: false, mensaje: "Todas las tareas necesitan texto y unidad." };

  const madreIds = [...new Set(filas.map((f) => f.madre_id).filter((x): x is string => !!x))];
  const [{ data: madre, error: eMadre }, { data: rubros }, { data: tareas }] = await Promise.all([
    supabase
      .from("pres_tareas")
      .select("id, rubro_id, nombre, unidad, precio_material, precio_mano_obra, orden")
      .in("id", madreIds.length ? madreIds : ["00000000-0000-0000-0000-000000000000"])
      .returns<MadreDB[]>(),
    supabase.from("pres_rubros").select("id, codigo, nombre, orden"),
    supabase.from("tareas").select("*").eq("informe_id", informeId).returns<Tarea[]>(),
  ]);
  if (eMadre) return { ok: false, mensaje: eMadre.message };

  const { data: nuevo, error } = await supabase
    .from("pres_presupuestos")
    .insert({ autor_id: user.id, obra_id: informe.obra_id, informe_id: informeId, tipo: d.tipo, titulo: d.titulo.trim() || null })
    .select("id")
    .single();
  if (error) {
    const falta = error.code === "PGRST204" || error.code === "42703";
    return { ok: false, mensaje: falta ? "Falta ejecutar la migración 016 en Supabase." : error.message };
  }
  const deshacer = async (mensaje: string): Promise<ResultadoConfirmar> => {
    await supabase.from("pres_presupuestos").delete().eq("id", nuevo.id);
    return { ok: false, mensaje };
  };

  // Una tarea de la madre con otro texto u otra unidad es una tarea nueva para aprobar en Configuración
  const armadas = filas.map((f) => {
    const m = madre?.find((x) => x.id === f.madre_id) ?? null;
    const mismaUnidad = !!m && claveUnidad(m.unidad) === claveUnidad(f.unidad);
    const esNueva = !m || !mismaUnidad || claveTexto(m.nombre) !== claveTexto(f.nombre);
    return { f, m, mismaUnidad, esNueva, rubro: rubros?.find((r) => r.id === (m?.rubro_id ?? f.rubro_id)) ?? null };
  });

  const obra = (informe.obras as unknown as { nombre: string } | null)?.nombre ?? "";
  const propuestas = armadas.filter((a) => a.esNueva);
  // El id se genera acá para poder vincular cada ítem con su propuesta
  const idPropuesta = new Map(propuestas.map((a) => [a, crypto.randomUUID()]));
  if (propuestas.length) {
    const cargo = informe.profiles as unknown as { nombre: string | null; email: string } | null;
    const { error: e } = await insertarTareasNuevas(
      supabase,
      propuestas.map((a) => ({
        id: idPropuesta.get(a),
        informe_id: informeId,
        // Las del informe las cargó quien lo hizo en obra; las agregadas acá, quien confirma (lo completa la base)
        cargada_por: a.f.tarea_informe_id ? (cargo?.nombre ?? cargo?.email ?? null) : null,
        texto_original: tareas?.find((t) => t.id === a.f.tarea_informe_id)?.texto_original ?? null,
        autor_id: user.id,
        origen: `Informe: ${informe.titulo ?? "sin título"}${obra ? ` (${obra})` : ""}${a.m ? ` · modifica "${a.m.nombre}"` : ""}`,
        rubro_id: a.rubro?.id ?? null,
        nombre: a.f.nombre,
        unidad: a.f.unidad,
        ubicaciones: a.f.ubicacion || null,
        precio_material: precio(a.f.precio_material),
        precio_mano_obra: precio(a.f.precio_mano_obra),
      })),
    );
    if (e) return deshacer(e.message);
  }

  const { error: eItems } = await supabase.from("pres_items").insert(
    armadas.map((a) => ({
      presupuesto_id: nuevo.id,
      // Si solo cambió el texto se mantiene el vínculo con la madre: de ahí salen los materiales
      tarea_id: a.mismaUnidad ? a.m!.id : null,
      tarea_nueva_id: idPropuesta.get(a) ?? null,
      rubro_id: a.rubro?.id ?? null,
      rubro_codigo: a.rubro?.codigo ?? "XX",
      rubro_nombre: a.rubro?.nombre ?? "TAREAS NUEVAS",
      rubro_orden: a.rubro?.orden ?? 9999,
      nombre: a.esNueva ? a.f.nombre : a.m!.nombre,
      unidad: a.esNueva ? a.f.unidad : a.m!.unidad,
      precio_material: a.esNueva ? (precio(a.f.precio_material) ?? 0) : a.m!.precio_material,
      precio_mano_obra: a.esNueva ? (precio(a.f.precio_mano_obra) ?? 0) : a.m!.precio_mano_obra,
      ubicacion: a.f.ubicacion || null,
      cantidad: a.f.cantidad,
      orden: a.m?.orden ?? 9999,
    })),
  );
  if (eItems) return deshacer(eItems.message);
  programarEnDrive("presupuesto", nuevo.id);

  // ---------- Informe y ClickUp ----------
  // Desde acá el presupuesto ya está guardado: lo que falle se avisa, no lo deshace
  const avisos: string[] = [];
  const { data: ajuste } = await supabase.from("ajustes").select("valor").eq("clave", "opciones_guia").maybeSingle();
  const guia = await opcionesVigentes(parsearOpciones(ajuste?.valor), (informe.obras as unknown as { clickup_list_id: string | null } | null)?.clickup_list_id);
  const unidadInforme = (u: string) => guia.unidades.find((x) => claveUnidad(x) === claveUnidad(u)) ?? u;

  const cambiadas: Parameters<typeof guardarCambios>[1]["tareas"] = [];
  for (const { f } of armadas) {
    const t = f.tarea_informe_id ? tareas?.find((x) => x.id === f.tarea_informe_id) : null;
    if (!t) continue;
    const cambios: (typeof cambiadas)[number]["cambios"] = {};
    if (f.nombre !== t.titulo) cambios.titulo = f.nombre;
    if (f.ubicacion !== (t.ubicacion ?? "")) cambios.ubicacion = f.ubicacion || null;
    // Sin cantidad confirmada no se pisa lo que decía el informe
    if (f.cantidad != null) {
      if (t.cantidad == null || Number(t.cantidad) !== f.cantidad) cambios.cantidad = f.cantidad;
      if (claveUnidad(t.unidad) !== claveUnidad(f.unidad)) cambios.unidad = unidadInforme(f.unidad);
    }
    if (Object.keys(cambios).length) cambiadas.push({ id: t.id, cambios });
  }
  if (cambiadas.length) {
    try {
      avisos.push(...(await guardarCambios(informeId, { tareas: cambiadas })).avisos);
    } catch (e) {
      avisos.push(`No se pudieron actualizar las tareas del informe: ${errorDe(e)}`);
    }
  }

  const agregadas = armadas.filter((a) => !a.f.tarea_informe_id);
  if (agregadas.length) {
    const { error: e } = await supabase.from("tareas").insert(
      agregadas.map(({ f, rubro }) => ({
        informe_id: informeId,
        obra_id: informe.obra_id,
        titulo: f.nombre,
        rubro: rubro ? (opcionParecida(rubro.nombre, guia.rubros) ?? rubro.nombre) : null,
        ubicacion: f.ubicacion || null,
        cantidad: f.cantidad,
        unidad: unidadInforme(f.unidad),
        encargado: perfil.nombre,
        encargado_id: user.id,
      })),
    );
    if (e) avisos.push(`No se pudieron agregar las tareas nuevas al informe: ${e.message}`);
    else programarEnDrive(...documentoDe(informe));
    if (!e && informe.clickup_task_id) {
      // El informe ya está en ClickUp: las agregadas van también
      const h = await headers();
      const origen = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
      try {
        const r = await enviarAClickUp(informeId, origen);
        avisos.push(...(r.error ? [`ClickUp: ${r.error}`] : []), ...(r.errores ?? []), ...(r.avisos ?? []));
      } catch (e2) {
        avisos.push(`ClickUp: ${errorDe(e2)}`);
      }
    }
  }

  revalidatePath(`/informes/${informeId}`);
  if (informe.obra_id) revalidatePath(`/obras/${informe.obra_id}`);
  revalidatePath("/presupuestos");
  return { ok: true, id: nuevo.id, avisos };
}
