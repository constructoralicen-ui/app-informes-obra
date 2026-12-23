import type { Resultado } from "@/lib/ia";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import { buscadorParecidas, palabras } from "@/lib/presupuestos/parecidas";
import { claveTexto } from "@/lib/presupuestos/texto";
import { createAdminClient } from "@/lib/supabase/server";
import type { DudaIA } from "@/lib/tiposSugerencias";

const claveDe = (s: string) => claveTexto(s).replace(/[^a-z0-9ñ]+/g, " ").trim().slice(0, 200);

/** Tareas dichas en obra que no se parecen a ninguna de la planilla madre ni a un material del preciario. No usa IA. */
async function tareasSinParecida(tareas: Resultado["tareas"]): Promise<DudaIA[]> {
  const dichas = tareas.filter((t) => t.texto_original.trim() && palabras(t.titulo).length);
  if (!dichas.length) return [];
  const admin = createAdminClient();
  const [madre, materiales] = await Promise.all([
    todasLasFilas<{ id: string; nombre: string }>((a, b) => admin.from("pres_tareas").select("id, nombre").eq("activa", true).order("id").range(a, b)),
    todasLasFilas<{ id: string; nombre: string }>((a, b) => admin.from("pres_materiales").select("id, nombre").eq("activo", true).order("id").range(a, b)),
  ]);
  if (!madre.length) return [];
  const parecidas = buscadorParecidas([...madre, ...materiales].map((x) => ({ ...x, rubro: "" })));
  return dichas
    .filter((t) => !parecidas(t.titulo, null, 1).length)
    .map((t) => ({
      tipo: "tarea",
      expresion: t.titulo,
      frase: t.texto_original,
      motivo: "No hay ninguna tarea parecida en la planilla madre.",
      propuesta: "",
      rubro: t.rubro,
    }));
}

/**
 * Guarda lo que la IA no supo resolver de un informe, para revisarlo en Configuración > Indicaciones para la IA.
 * Lo que ya se resolvió o descartó no vuelve a aparecer. Nunca lanza un error: el informe vale igual sin esto.
 */
export async function guardarSugerenciasIA(informeId: string, { dudas, tareas }: Pick<Resultado, "dudas" | "tareas">) {
  try {
    const admin = createAdminClient();
    const { data: antes, error: sinTabla } = await admin.from("ia_sugerencias_usos").select("sugerencia_id").eq("informe_id", informeId);
    if (sinTabla) return; // falta la migración 034

    const porClave = new Map<string, DudaIA>();
    for (const d of [...dudas, ...(await tareasSinParecida(tareas))]) {
      const clave = claveDe(d.expresion);
      if (clave && !porClave.has(clave)) porClave.set(clave, d);
    }
    let ids: string[] = [];
    if (porClave.size) {
      const { error } = await admin.from("ia_sugerencias").upsert(
        [...porClave].map(([clave, d]) => ({
          clave,
          tipo: d.tipo,
          expresion: d.expresion.trim(),
          motivo: d.motivo.trim() || null,
          propuesta: d.propuesta.trim() || null,
          rubro: d.rubro.trim() || null,
        })),
        { onConflict: "clave", ignoreDuplicates: true },
      );
      if (error) throw new Error(error.message);
      const { data, error: e2 } = await admin.from("ia_sugerencias").select("id, clave").in("clave", [...porClave.keys()]);
      if (e2) throw new Error(e2.message);
      ids = data.map((s) => s.id);
      const { error: e3 } = await admin.from("ia_sugerencias_usos").upsert(
        data.map((s) => ({ sugerencia_id: s.id, informe_id: informeId, frase: porClave.get(s.clave)?.frase.trim() || null })),
      );
      if (e3) throw new Error(e3.message);
    }

    // Si el informe se volvió a armar, se va lo que ya no aparece
    const viejas = (antes ?? []).map((u) => u.sugerencia_id as string).filter((s) => !ids.includes(s));
    if (viejas.length) {
      await admin.from("ia_sugerencias_usos").delete().eq("informe_id", informeId).in("sugerencia_id", viejas);
      const { data: enOtros } = await admin.from("ia_sugerencias_usos").select("sugerencia_id").in("sugerencia_id", viejas);
      const sueltas = enOtros ? viejas.filter((v) => !enOtros.some((u) => u.sugerencia_id === v)) : [];
      if (sueltas.length) await admin.from("ia_sugerencias").delete().in("id", sueltas).eq("estado", "pendiente");
    }
  } catch (e) {
    console.error("No se pudieron guardar las sugerencias de la IA", e);
  }
}
