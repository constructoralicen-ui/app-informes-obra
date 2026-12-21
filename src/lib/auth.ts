import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Perfil } from "@/lib/tipos";

/**
 * Sesión del usuario actual. Se calcula una sola vez por página (el layout y la página la comparten)
 * y verifica la sesión sin ir al servidor de Supabase cuando se puede (getClaims).
 */
export const sesionActual = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) return { supabase, user: null, perfil: null };
  const { data: perfil } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle<Perfil>();
  return { supabase, user: { id }, perfil };
});

/** Devuelve el usuario y su perfil, o redirige al login. */
export async function requerirUsuario() {
  const { supabase, user, perfil } = await sesionActual();
  if (!user || !perfil) redirect("/login");
  return { supabase, user, perfil };
}

export async function requerirAdmin() {
  const ctx = await requerirUsuario();
  if (ctx.perfil.rol !== "admin") redirect("/");
  return ctx;
}

/** El back de presupuestos lo usan el administrador y los usuarios que él habilite. */
export const puedeBackPresupuestos = (perfil: Perfil | null) => perfil?.rol === "admin" || !!perfil?.pres_admin;

export async function requerirBackPresupuestos() {
  const ctx = await requerirUsuario();
  if (!puedeBackPresupuestos(ctx.perfil)) redirect("/presupuestos");
  return ctx;
}
