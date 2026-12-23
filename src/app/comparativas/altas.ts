"use server";

import { revalidatePath } from "next/cache";
import { requerirAdmin, requerirBackPresupuestos } from "@/lib/auth";
import { crearFicha, idDeLista, nombreLista, normalizar } from "@/lib/clickup";
import { CLAVE_DIRECTORIO, estaEn, listaDirectorio, nombresEnClickUp, type TipoAlta } from "@/lib/comparativas/clickup";
import { opcionUnica } from "@/lib/presupuestos/parecidas";
import { createAdminClient } from "@/lib/supabase/server";

export type Resultado = { ok: boolean; mensaje: string };

const errorDe = (e: unknown) => (e instanceof Error ? e.message : "error");
const refrescar = () => revalidatePath("/configuracion", "layout");

/** Vincula la lista de ClickUp que es el directorio de proveedores (enlace o número). Vacío la desvincula. */
export async function guardarDirectorio(_prev: Resultado | null, formData: FormData): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  const pegado = String(formData.get("lista") ?? "").trim();
  const lista = pegado ? idDeLista(pegado) : null;
  if (pegado && !lista) return { ok: false, mensaje: "No se guardó: pegá el enlace de la lista de ClickUp o su número." };
  let mensaje = "Directorio desvinculado.";
  if (lista) {
    try {
      const nombre = await nombreLista(lista);
      if (nombre === null) return { ok: false, mensaje: `No se guardó: ClickUp no encuentra la lista ${lista}, o la app no tiene acceso a ella.` };
      mensaje = `Directorio vinculado: lista "${nombre}".`;
    } catch {
      mensaje = `Guardado, pero ClickUp no respondió y no se pudo comprobar la lista ${lista}.`;
    }
  }
  const { error } = await supabase.from("ajustes").upsert({ clave: CLAVE_DIRECTORIO, valor: lista });
  if (error) return { ok: false, mensaje: error.message };
  revalidatePath("/configuracion/clickup");
  refrescar();
  return { ok: true, mensaje };
}

/** Vuelve a comparar los pendientes con ClickUp: los que ya están allá se dan por agregados. */
export async function compararPendientes(tipo: TipoAlta): Promise<Resultado> {
  const { supabase } = await requerirBackPresupuestos();
  const { data, error } = await supabase
    .from("comp_altas_clickup")
    .select("id, nombre, obras(clickup_list_id)")
    .eq("tipo", tipo)
    .eq("estado", "pendiente")
    .returns<{ id: string; nombre: string; obras: { clickup_list_id: string | null } | null }[]>();
  if (error) return { ok: false, mensaje: error.message };

  // Los proveedores se comparan todos con el directorio; los contratistas, con el desplegable de su obra
  const porLista = new Map<string | null, typeof data>();
  for (const a of data) {
    const lista = tipo === "contratista" ? (a.obras?.clickup_list_id ?? null) : null;
    porLista.set(lista, [...(porLista.get(lista) ?? []), a]);
  }
  const admin = createAdminClient();
  const agregados: string[] = [];
  const problemas = new Set<string>();
  for (const [lista, altas] of porLista) {
    try {
      const nombres = await nombresEnClickUp(admin, tipo, lista);
      for (const a of altas) {
        const esta = estaEn(a.nombre, nombres);
        const { error: e } = await supabase
          .from("comp_altas_clickup")
          .update(esta ? { estado: "agregado", comparado: true, resuelta_at: new Date().toISOString() } : { comparado: true, parecido: opcionUnica(a.nombre, nombres) })
          .eq("id", a.id);
        if (e) throw new Error(e.message);
        if (esta) agregados.push(a.nombre);
      }
    } catch (e) {
      problemas.add(errorDe(e));
    }
  }
  refrescar();
  if (problemas.size) return { ok: false, mensaje: `No se pudo comparar: ${[...problemas].join("; ")}.` };
  const quedan = data.length - agregados.length;
  return {
    ok: true,
    mensaje: `${agregados.length ? `Ya ${agregados.length === 1 ? "está" : "están"} en ClickUp: ${agregados.join(", ")}.` : "Ninguno está todavía en ClickUp."}${agregados.length && quedan ? ` ${quedan === 1 ? "Falta 1" : `Faltan ${quedan}`}.` : ""}`,
  };
}

export async function descartarAlta(id: string): Promise<Resultado> {
  const { supabase } = await requerirBackPresupuestos();
  const { error } = await supabase.from("comp_altas_clickup").update({ estado: "descartado", resuelta_at: new Date().toISOString() }).eq("id", id);
  if (error) return { ok: false, mensaje: error.message };
  refrescar();
  return { ok: true, mensaje: "Descartado." };
}

/** Sube un proveedor nuevo al directorio de ClickUp con los datos cargados (id del campo → texto). */
export async function subirProveedor(id: string, nombre: string, valores: Record<string, string>): Promise<Resultado> {
  const { supabase } = await requerirBackPresupuestos();
  const limpio = nombre.trim();
  if (!normalizar(limpio)) return { ok: false, mensaje: "El proveedor necesita un nombre." };
  const lista = await listaDirectorio(supabase);
  if (!lista) return { ok: false, mensaje: "Falta vincular el directorio de proveedores en Configuración > ClickUp." };
  // Se marca antes de crear: dos clics (o dos personas) no lo suben dos veces
  const { data: tomada, error } = await supabase
    .from("comp_altas_clickup")
    .update({ estado: "agregado", resuelta_at: new Date().toISOString() })
    .eq("id", id)
    .eq("estado", "pendiente")
    .select("id");
  if (error) return { ok: false, mensaje: error.message };
  if (!tomada.length) return { ok: false, mensaje: "Ese proveedor ya se resolvió. Recargá la página." };
  try {
    const t = await crearFicha(lista, limpio, valores);
    await supabase.from("comp_altas_clickup").update({ nombre: limpio, clickup_url: t.url }).eq("id", id);
    refrescar();
    return {
      ok: true,
      mensaje: `${limpio} ya está en el directorio de ClickUp.${t.sinCargar.length ? ` No se pudieron cargar estos datos (revisá el formato o la opción): ${t.sinCargar.join(", ")}.` : ""}`,
    };
  } catch (e) {
    await supabase.from("comp_altas_clickup").update({ estado: "pendiente", resuelta_at: null }).eq("id", id);
    return { ok: false, mensaje: `No se pudo subir a ClickUp: ${errorDe(e)}` };
  }
}
