"use server";

import { requerirUsuario } from "@/lib/auth";
import { FUENTES } from "@/lib/drive/documentos";
import { enlacesDe } from "@/lib/drive/guardar";
import type { ResultadoEnlaces, TipoDocumento } from "@/lib/drive/tipos";

/** Enlaces de Drive de un documento. Si le faltan cambios, primero lo guarda. */
export async function enlacesDrive(tipo: TipoDocumento, id: string): Promise<ResultadoEnlaces> {
  const { supabase } = await requerirUsuario();
  const fuente = Object.hasOwn(FUENTES, tipo) ? FUENTES[tipo] : undefined;
  if (!fuente) return { ok: false, mensaje: "Ese documento no se guarda en Drive." };
  // Con los permisos del usuario: si no puede ver el documento, tampoco su enlace
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, mensaje: "No encontré el documento." };
  const { data } = await supabase.from(fuente.tabla).select("id").or(`id.eq.${id}${fuente.porTanda ? `,tanda_id.eq.${id}` : ""}`).limit(1);
  if (!data?.length) return { ok: false, mensaje: "No encontré el documento." };
  try {
    return { ok: true, ...(await enlacesDe(tipo, id)) };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : "No se pudo guardar en Drive." };
  }
}
