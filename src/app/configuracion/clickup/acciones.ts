"use server";

import { revalidatePath } from "next/cache";
import type { Resultado } from "@/app/acciones";
import { requerirAdmin } from "@/lib/auth";
import { buscarCampo, idDeLista, obtenerCampos, nombreLista } from "@/lib/clickup";
import { CLAVE_LISTA_DUDAS, LISTA_POR_DEFECTO, datosDeLista } from "@/lib/dudas";

/** Elige la lista de ClickUp para las dudas de los partes. Vacío vuelve a la lista por defecto. */
export async function guardarListaDudas(_previo: Resultado | null, formData: FormData): Promise<Resultado> {
  const { supabase } = await requerirAdmin();
  const pegado = String(formData.get("lista") ?? "").trim();
  const lista = pegado ? idDeLista(pegado) : null;
  if (pegado && !lista) return { ok: false, mensaje: "No se guardó: pegá el enlace de la lista de ClickUp o su número." };
  let mensaje = `Guardado: las dudas van a ${LISTA_POR_DEFECTO}.`;
  if (lista) {
    try {
      if ((await nombreLista(lista)) === null)
        return { ok: false, mensaje: `No se guardó: ClickUp no encuentra la lista ${lista}, o la app no tiene acceso a ella.` };
      const [{ nombre, trabado }, campos] = await Promise.all([datosDeLista(lista), obtenerCampos(lista)]);
      const faltan = [!trabado && "el estado Trabado", !buscarCampo(campos, "encargado") && "el campo Encargado"].filter(Boolean);
      mensaje = `Guardado: las dudas van a la lista "${nombre}".${faltan.length ? ` Ojo: a esa lista le falta ${faltan.join(" y ")}; las dudas entran igual, sin ese dato.` : ""}`;
    } catch {
      mensaje = `Guardado, pero ClickUp no respondió y no se pudo comprobar la lista ${lista}.`;
    }
  }
  const { error } = await supabase.from("ajustes").upsert({ clave: CLAVE_LISTA_DUDAS, valor: lista });
  if (error) return { ok: false, mensaje: error.message };
  revalidatePath("/configuracion/clickup");
  return { ok: true, mensaje };
}
