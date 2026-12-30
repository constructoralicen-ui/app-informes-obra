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
import { armarFilas, guardarFilas, revisarFilas, type FilaConfirmada } from "@/lib/presupuestos/confirmar";
import type { Tarea } from "@/lib/tipos";

export type ResultadoConfirmar = { ok: true; id: string; avisos: string[] } | { ok: false; mensaje: string };

const errorDe = (e: unknown) => (e instanceof Error ? e.message : "error");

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

  const revisadas = revisarFilas(d.filas);
  if (typeof revisadas === "string") return { ok: false, mensaje: revisadas };
  const [armado, { data: tareas }] = await Promise.all([
    armarFilas(supabase, revisadas).catch((e) => errorDe(e)),
    supabase.from("tareas").select("*").eq("informe_id", informeId).returns<Tarea[]>(),
  ]);
  if (typeof armado === "string") return { ok: false, mensaje: armado };
  const armadas = armado;

  const { data: nuevo, error } = await supabase
    .from("pres_presupuestos")
    .insert({ autor_id: user.id, obra_id: informe.obra_id, informe_id: informeId, tipo: d.tipo, titulo: d.titulo.trim() || null })
    .select("id")
    .single();
  if (error) {
    const falta = error.code === "PGRST204" || error.code === "42703";
    return { ok: false, mensaje: falta ? "Falta ejecutar la migración 016 en Supabase." : error.message };
  }
  const obra = (informe.obras as unknown as { nombre: string } | null)?.nombre ?? "";
  const cargo = informe.profiles as unknown as { nombre: string | null; email: string } | null;
  const fallo = await guardarFilas(supabase, nuevo.id, armadas, (a) => ({
    informe_id: informeId,
    // Las del informe las cargó quien lo hizo en obra; las agregadas acá, quien confirma (lo completa la base)
    cargada_por: a.f.tarea_informe_id ? (cargo?.nombre ?? cargo?.email ?? null) : null,
    texto_original: tareas?.find((t) => t.id === a.f.tarea_informe_id)?.texto_original ?? null,
    autor_id: user.id,
    origen: `Informe: ${informe.titulo ?? "sin título"}${obra ? ` (${obra})` : ""}${a.m ? ` · modifica "${a.m.nombre}"` : ""}`,
  }));
  if (fallo) {
    await supabase.from("pres_presupuestos").delete().eq("id", nuevo.id);
    return { ok: false, mensaje: fallo };
  }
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
