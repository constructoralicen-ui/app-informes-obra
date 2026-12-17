"use server";

import { revalidatePath } from "next/cache";
import { requerirAdmin, requerirUsuario } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/server";
import type { Prioridad } from "@/lib/tipos";

// ---------- Obras (admin) ----------
export async function guardarObra(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const id = formData.get("id") as string | null;
  const datos = {
    nombre: String(formData.get("nombre") ?? "").trim(),
    direccion: String(formData.get("direccion") ?? "").trim() || null,
    clickup_list_id: String(formData.get("clickup_list_id") ?? "").trim() || null,
    ...(formData.has("indicaciones_ia")
      ? { indicaciones_ia: String(formData.get("indicaciones_ia") ?? "").trim() || null }
      : {}),
    activa: formData.get("activa") !== "false",
  };
  if (!datos.nombre) throw new Error("La obra necesita un nombre");
  const { error } = id
    ? await supabase.from("obras").update(datos).eq("id", id)
    : await supabase.from("obras").insert(datos);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
  revalidatePath("/");
}

export async function guardarIndicacionesGenerales(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const { error } = await supabase
    .from("ajustes")
    .upsert({ clave: "indicaciones_ia", valor: String(formData.get("valor") ?? "").trim() || null });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

// ---------- Usuarios (admin) ----------
export async function crearUsuario(formData: FormData) {
  await requerirAdmin();
  const admin = createAdminClient();
  const email = String(formData.get("email") ?? "").trim();
  const nombre = String(formData.get("nombre") ?? "").trim();
  const clave = String(formData.get("clave") ?? "");
  const { error } = await admin.auth.admin.createUser({
    email,
    password: clave,
    email_confirm: true,
    user_metadata: { nombre },
  });
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function actualizarUsuario(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const id = String(formData.get("id"));
  const { error } = await supabase
    .from("profiles")
    .update({
      nombre: String(formData.get("nombre") ?? "").trim() || null,
      rol: formData.get("rol") === "admin" ? "admin" : "usuario",
      clickup_user_id: String(formData.get("clickup_user_id") ?? "").trim() || null,
    })
    .eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}

export async function asignarMiembro(formData: FormData) {
  const { supabase } = await requerirAdmin();
  const obra_id = String(formData.get("obra_id"));
  const user_id = String(formData.get("user_id"));
  const permiso = String(formData.get("permiso"));
  if (permiso === "ninguno") {
    await supabase.from("obra_miembros").delete().eq("obra_id", obra_id).eq("user_id", user_id);
  } else {
    await supabase
      .from("obra_miembros")
      .upsert({ obra_id, user_id, permiso: permiso === "lector" ? "lector" : "editor" });
  }
  revalidatePath("/admin");
}

// ---------- Tareas ----------
export async function actualizarTarea(
  id: string,
  cambios: Partial<{
    titulo: string;
    descripcion: string;
    rubro: string;
    proveedor: string;
    encargado: string;
    encargado_id: string | null;
    prioridad: Prioridad;
    fecha_limite: string | null;
    ubicacion: string | null;
    unidad: string | null;
    cantidad: number | null;
    subobra: string | null;
    fotos: number[];
    incluir: boolean;
  }>,
) {
  const { supabase } = await requerirUsuario();
  const { error } = await supabase.from("tareas").update(cambios).eq("id", id).is("clickup_task_id", null);
  if (error) throw new Error(error.message);
}

export async function agregarTarea(informeId: string, obraId: string) {
  const { supabase } = await requerirUsuario();
  const { data, error } = await supabase
    .from("tareas")
    .insert({ informe_id: informeId, obra_id: obraId, titulo: "Nueva tarea" })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function borrarTarea(id: string) {
  const { supabase } = await requerirUsuario();
  await supabase.from("tareas").delete().eq("id", id).is("clickup_task_id", null);
}

export async function borrarInforme(id: string, obraId: string) {
  const { supabase } = await requerirUsuario();
  const { data: archivos } = await supabase.from("archivos").select("storage_path").eq("informe_id", id);
  if (archivos?.length) await supabase.storage.from("evidencias").remove(archivos.map((a) => a.storage_path));
  await supabase.from("informes").delete().eq("id", id);
  revalidatePath(`/obras/${obraId}`);
}
