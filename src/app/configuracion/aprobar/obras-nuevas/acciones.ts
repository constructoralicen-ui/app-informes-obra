"use server";

import { revalidatePath } from "next/cache";
import type { Resultado } from "@/app/acciones";
import { requerirAdmin } from "@/lib/auth";
import { normalizar } from "@/lib/clickup";
import { actualizarObrasNuevas, cargarObrasNuevas, marcarIgnorada, anotarOpciones } from "@/lib/obrasNuevas";

const refrescar = () => {
  revalidatePath("/configuracion", "layout");
  revalidatePath("/obras");
  revalidatePath("/");
};

/** Suma una obra de ClickUp: crea la obra con su lista o, con `obraId`, vincula la lista a una obra que ya estaba y le pone ese nombre. */
export async function sumarObra(d: { lista: string | null; nombre: string; obraId: string | null; opcion: string | null }): Promise<Resultado> {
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
    try {
      await anotarOpciones(supabase, [{ anterior: antes, nombre, opcion: d.opcion }]);
    } catch (e) {
      return { ok: false, mensaje: `No se pudo vincular: ${e instanceof Error ? e.message : "error"}` };
    }
    const { data, error: e } = await supabase.from("obras").update({ nombre, clickup_list_id: d.lista }).eq("id", d.obraId).is("clickup_list_id", null).select("id");
    if (e || !data.length) return { ok: false, mensaje: `No se pudo vincular: ${e?.message ?? "esa obra ya tiene otra lista"}` };
    refrescar();
    return { ok: true, mensaje: `${antes} quedó vinculada con su lista de ClickUp${antes === nombre ? "" : ` y ahora se llama ${nombre}`}.` };
  }

  if (d.opcion) {
    try {
      await anotarOpciones(supabase, [{ nombre, opcion: d.opcion }]);
    } catch (e) {
      return { ok: false, mensaje: `No se pudo crear: ${e instanceof Error ? e.message : "error"}` };
    }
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
    const { leido, nuevas, porConfirmar } = await cargarObrasNuevas(supabase);
    refrescar();
    if (leido.error) return { ok: false, mensaje: `No se pudo leer ClickUp: ${leido.error}` };
    return { ok: true, mensaje: nuevas.length + porConfirmar.length ? `Hay ${nuevas.length + porConfirmar.length} para revisar.` : "No hay nada nuevo en ClickUp." };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo buscar: ${e instanceof Error ? e.message : "error"}` };
  }
}

/** Les pone a las obras ya vinculadas el nombre de su lista de ClickUp, dejando anotada su opción del desplegable Obra. */
export async function tomarNombres(): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  try {
    const { obras } = await cargarObrasNuevas(supabase);
    const nombres = new Map(obras.map((o) => [o.id, normalizar(o.nombre)]));
    const repetidos: string[] = [];
    const cambios = obras.flatMap((o) => {
      if (!o.nombreLista || o.nombreLista === o.nombre) return [];
      const nuevo = normalizar(o.nombreLista);
      if ([...nombres].some(([id, n]) => id !== o.id && n === nuevo)) {
        repetidos.push(o.nombreLista);
        return [];
      }
      nombres.set(o.id, nuevo);
      return [{ id: o.id, anterior: o.nombre, nombre: o.nombreLista, opcion: o.opcion }];
    });
    if (cambios.length) await anotarOpciones(supabase, cambios);
    const hechos = await Promise.all(cambios.map((c) => supabase.from("obras").update({ nombre: c.nombre }).eq("id", c.id)));
    refrescar();
    const fallas = hechos.filter((h) => h.error).length;
    const partes = [
      cambios.length - fallas === 1 ? "1 obra tomó el nombre de su lista." : `${cambios.length - fallas} obras tomaron el nombre de su lista.`,
      fallas && `${fallas} no se pudieron cambiar: probá de nuevo.`,
      repetidos.length && `Ya hay otra obra que se llama ${repetidos.join(", ")}.`,
    ];
    return { ok: !fallas && !repetidos.length, mensaje: partes.filter(Boolean).join(" ") };
  } catch (e) {
    return { ok: false, mensaje: `No se pudo guardar: ${e instanceof Error ? e.message : "error"}` };
  }
}
