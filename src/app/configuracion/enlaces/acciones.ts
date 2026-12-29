"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requerirAdmin } from "@/lib/auth";
import { CLAVE_ENLACES, limpiarEnlace, type Enlace } from "@/lib/enlaces";

/** Guarda la lista completa. Un renglón sin dirección no se guarda. */
export async function guardarEnlaces(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const nombres = formData.getAll("nombre").map(String);
  const enlaces: Enlace[] = [];
  for (const [n, texto] of formData.getAll("href").map(String).entries()) {
    if (!texto.trim()) continue;
    const href = limpiarEnlace(texto);
    if (!href) throw new Error(`"${texto}" no es una dirección web.`);
    enlaces.push({ nombre: nombres[n]?.trim() || new URL(href).hostname, href });
  }
  const { error } = await supabase.from("ajustes").upsert({ clave: CLAVE_ENLACES, valor: JSON.stringify(enlaces) });
  if (error) throw new Error(error.message);
  revalidatePath("/");
  redirect("/configuracion/enlaces?guardado=1");
}
