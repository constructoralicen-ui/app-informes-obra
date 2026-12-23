"use server";

import { revalidatePath } from "next/cache";
import { requerirAdmin } from "@/lib/auth";
import { insertarTareasNuevas } from "@/lib/presupuestos/tareasNuevas";
import { renglonIndicacion } from "@/lib/tiposSugerencias";

type Resultado = { ok: boolean; mensaje: string };
type Supabase = Awaited<ReturnType<typeof requerirAdmin>>["supabase"];

/** Marca la sugerencia como resuelta y hace lo que corresponda. Si eso falla, vuelve a quedar pendiente. */
async function resolver(supabase: Supabase, id: string, estado: "incorporada" | "descartada", respuesta: string, hacer?: () => Promise<string | null>): Promise<Resultado | null> {
  const { data, error } = await supabase
    .from("ia_sugerencias")
    .update({ estado, respuesta, resuelta_at: new Date().toISOString() })
    .eq("id", id)
    .eq("estado", "pendiente")
    .select("id");
  if (error) return { ok: false, mensaje: `No se pudo guardar: ${error.message}` };
  if (!data.length) return { ok: false, mensaje: "Esta sugerencia ya estaba resuelta. Actualizá la página." };
  const problema = await hacer?.();
  if (problema) {
    await supabase.from("ia_sugerencias").update({ estado: "pendiente", respuesta: null, resuelta_at: null }).eq("id", id);
    return { ok: false, mensaje: `No se pudo guardar: ${problema}` };
  }
  revalidatePath("/configuracion", "layout");
  return null;
}

/** Agrega a las indicaciones generales qué quiere decir la expresión: se usa desde el próximo informe. */
export async function ensenarIA(id: string, d: Parameters<typeof renglonIndicacion>[0]): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  const renglon = renglonIndicacion(d);
  if (!renglon) return { ok: false, mensaje: "Escribí qué significa, o elegí un rubro, una tarea o un material." };
  const error = await resolver(supabase, id, "incorporada", `Agregado a las indicaciones: ${renglon.slice(2)}`, async () => {
    const { data, error } = await supabase.from("ajustes").select("valor").eq("clave", "indicaciones_ia").maybeSingle();
    if (error) return error.message;
    const valor = [data?.valor?.trimEnd(), renglon].filter(Boolean).join("\n");
    return (await supabase.from("ajustes").upsert({ clave: "indicaciones_ia", valor })).error?.message ?? null;
  });
  return error ?? { ok: true, mensaje: `Se agregó a las indicaciones: ${renglon.slice(2)}` };
}

/** La manda a Tareas nuevas, donde se aprueba con precio hacia la planilla madre o el preciario. */
export async function incorporarComoNueva(id: string, d: { nombre: string; rubro_id: string; unidad: string }): Promise<Resultado> {
  const { supabase, user } = await requerirAdmin();
  const nombre = d.nombre.replace(/\s+/g, " ").trim();
  if (!nombre) return { ok: false, mensaje: "Escribí el nombre." };
  const { data: uso } = await supabase.from("ia_sugerencias_usos").select("informe_id, frase, informes(profiles(nombre, email))").eq("sugerencia_id", id).order("created_at").limit(1).maybeSingle();
  const autor = (uso?.informes as unknown as { profiles: { nombre: string | null; email: string } | null } | null)?.profiles;
  const error = await resolver(supabase, id, "incorporada", `Enviada a Tareas nuevas: ${nombre}`, async () => {
    const r = await insertarTareasNuevas(supabase, [
      {
        autor_id: user.id,
        origen: "Informe: sugerencia de la IA",
        nombre,
        rubro_id: d.rubro_id || null,
        unidad: d.unidad.trim() || null,
        texto_original: uso?.frase ?? null,
        cargada_por: autor?.nombre ?? autor?.email ?? null, // quien cargó el informe
        informe_id: uso?.informe_id ?? null,
      },
    ]);
    return r.error?.message ?? null;
  });
  return error ?? { ok: true, mensaje: `"${nombre}" quedó en Por aprobar > Tareas nuevas, para cargarle el precio.` };
}

export async function descartarSugerenciaIA(id: string): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  return (await resolver(supabase, id, "descartada", "Descartada")) ?? { ok: true, mensaje: "Descartada: no se vuelve a sugerir." };
}

export async function reabrirSugerenciaIA(id: string): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase.from("ia_sugerencias").update({ estado: "pendiente", respuesta: null, resuelta_at: null }).eq("id", id);
  if (error) return { ok: false, mensaje: `No se pudo guardar: ${error.message}` };
  revalidatePath("/configuracion", "layout");
  return { ok: true, mensaje: "Volvió a la lista. Lo que ya se había agregado no se borró." };
}
