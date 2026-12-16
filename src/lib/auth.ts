import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Perfil } from "@/lib/tipos";

/** Devuelve el usuario y su perfil, o redirige al login. */
export async function requerirUsuario() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: perfil } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single<Perfil>();
  if (!perfil) redirect("/login");
  return { supabase, user, perfil };
}

export async function requerirAdmin() {
  const ctx = await requerirUsuario();
  if (ctx.perfil.rol !== "admin") redirect("/");
  return ctx;
}
