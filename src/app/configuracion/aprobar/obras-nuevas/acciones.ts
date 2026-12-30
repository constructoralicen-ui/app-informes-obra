"use server";

import { revalidatePath } from "next/cache";
import type { Resultado } from "@/app/acciones";
import { requerirAdmin } from "@/lib/auth";
import { normalizar } from "@/lib/clickup";
import { actualizarObrasNuevas, cargarObrasNuevas, marcarIgnorada, recordarNombreClickUp } from "@/lib/obrasNuevas";

const refrescar = () => {
  revalidatePath("/configuracion", "layout");
  revalidatePath("/obras");
  revalidatePath("/");
};

/** Suma una obra de ClickUp: crea la obra con su lista o, con `obraId`, vincula la lista a una obra que ya estaba y le pone ese nombre. */
export async function sumarObra(d: { lista: string | null; nombre: string; obraId: string | null }): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  const { data: obras, error } = await supabase.from("obras").select("id, nombre, clickup_list_id");
  if (error) return { ok: false, mensaje: `No se pudo guardar: ${error.message}` };
  if (d.lista && !/^\d+$/.test(d.lista)) return { ok: false, mensaje: "La lista de ClickUp no es válida." };
  const conLista = d.lista && obras.find((o) => o.clickup_list_id === d.lista);
  if (conLista) return { ok: false, mensaje: `Esa lista ya es de la obra ${conLista.nombre}.` };

  const nombre = d.nombre.trim();
  if (!nombre) return { ok: false, mensaje: "La obra necesita un nombre." };
  const igual = obras.find((o) => o.id !== d.obraId && normalizar(o.nombre) === normalizar(nombre));
  if (igual) return { ok: false, mensaje: `Ya hay una obra que se llama ${igual.nombre}. ${d.lista && !d.obraId && !igual.clickup_list_id ? "Elegila en la lista de obras para vincularla." : "Cambiá el nombre."}` };

  if (d.obraId) {
    if (!d.lista) return { ok: false, mensaje: "Falta la lista de ClickUp." };
    const antes = obras.find((o) => o.id === d.obraId)?.nombre;
    if (!antes) return { ok: false, mensaje: "Esa obra ya no existe." };
    if (antes !== nombre) {
      try {
        await recordarNombreClickUp(supabase, antes, nombre);
      } catch (e) {
        return { ok: false, mensaje: `No se pudo vincular: ${e instanceof Error ? e.message : "error"}` };
      }
    }
    const { data, error: e } = await supabase.from("obras").update({ nombre, clickup_list_id: d.lista }).eq("id", d.obraId).is("clickup_list_id", null).select("id");
    if (e || !data.length) return { ok: false, mensaje: `No se pudo vincular: ${e?.message ?? "esa obra ya tiene otra lista"}` };
    refrescar();
    return { ok: true, mensaje: `${antes} quedó vinculada con su lista de ClickUp${antes === nombre ? "" : ` y ahora se llama ${nombre}`}.` };
  }

  const { error: e } = await supabase.from("obras").insert({ nombre, clickup_list_id: d.lista });
  if (e) return { ok: false, mensaje: `No se pudo crear: ${e.message}` };
  refrescar();
  return { ok: true, mensaje: `Obra ${nombre} creada${d.lista ? " y vinculada con ClickUp" : ""}. Para que la vean los demás usuarios, dales acceso en Usuarios y permisos.` };
}

/** Saca una propuesta de la lista (no es una obra), o la vuelve a mostrar. */
export async function ignorarObra(clave: string, ignorar: boolean): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  try {
    await marcarIgnorada(supabase, clave, ignorar);
  } catch (e) {
    return { ok: false, mensaje: `No se pudo guardar: ${e instanceof Error ? e.message : "error"}` };
  }
  refrescar();
  return { ok: true, mensaje: ignorar ? "Listo, no se vuelve a proponer." : "Listo, vuelve a estar entre las nuevas." };
}

export async function buscarObrasNuevas(): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  try {
    await actualizarObrasNuevas();
    const { leido, nuevas } = await cargarObrasNuevas(supabase);
    refrescar();
    if (leido.error) return { ok: false, mensaje: `No se pudo leer ClickUp: ${leido.error}` };
    return { ok: true, mensaje: nuevas.length ? `Hay ${nuevas.length} para revisar.` : "No hay obras nuevas en ClickUp." };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo buscar: ${e instanceof Error ? e.message : "error"}` };
  }
}
