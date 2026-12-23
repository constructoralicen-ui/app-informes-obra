"use server";

import { revalidatePath } from "next/cache";
import { requerirAdmin } from "@/lib/auth";
import { probarInforme } from "@/lib/pruebaInformes";

export type EstadoPrueba = { errores: string[] } | null;

/** Repite los informes elegidos con las opciones más económicas. Gasta saldo de Claude. */
export async function correrPrueba(_: EstadoPrueba, formData: FormData): Promise<EstadoPrueba> {
  const { supabase } = await requerirAdmin();
  const ids = formData.getAll("informe").map(String);
  const { data } = await supabase.from("informes").select("id").in("id", ids).eq("estado", "listo");
  const r = await Promise.all((data ?? []).map((i) => probarInforme(i.id).catch((e) => [e instanceof Error ? e.message : "error"])));
  revalidatePath("/configuracion/prueba-informes");
  return { errores: [...new Set(r.flat())] };
}
