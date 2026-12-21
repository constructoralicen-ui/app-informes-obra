import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parsearOpciones } from "@/lib/guia";
import type { DatosPedido } from "./pedidoMateriales";
import { claveTexto } from "./texto";

const masRepetido = (xs: (string | null)[]) => {
  const cuenta = new Map<string, number>();
  for (const x of xs) if (x?.trim()) cuenta.set(x.trim(), (cuenta.get(x.trim()) ?? 0) + 1);
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
};

/** Opciones de la guía y nombres de las obras en ClickUp. Se leen una sola vez por página. */
export const ajustesGuia = cache(async (supabase: SupabaseClient) => {
  const { data } = await supabase.from("ajustes").select("clave, valor").in("clave", ["opciones_guia", "mapa_obras"]);
  return data;
});

const encargadosInforme = cache(async (supabase: SupabaseClient, informeId: string) => {
  const { data } = await supabase.from("tareas").select("encargado").eq("informe_id", informeId).eq("incluir", true);
  return (data ?? []).map((t) => t.encargado as string | null);
});

/** Obra y encargado para el pedido de materiales, tal como se llaman en ClickUp (según la guía importada). */
export async function datosPedido(
  supabase: SupabaseClient,
  p: { obra: string | null; informe_id?: string | null; autor: string | null },
): Promise<DatosPedido> {
  const [ajustes, encargados] = await Promise.all([
    ajustesGuia(supabase),
    p.informe_id ? encargadosInforme(supabase, p.informe_id) : [],
  ]);
  const valor = (clave: string) => ajustes?.find((a) => a.clave === clave)?.valor as string | undefined;
  const guia = parsearOpciones(valor("opciones_guia"));
  let obra = p.obra;
  try {
    if (obra) obra = (JSON.parse(valor("mapa_obras") ?? "{}") as Record<string, string>)[obra] ?? obra;
  } catch {}
  // El encargado de la mayoría de las tareas del informe; si no hay, quien armó el presupuesto
  const encargado = masRepetido(encargados) ?? p.autor;
  return {
    obra,
    encargado: encargado && (guia.encargados.find((e) => claveTexto(e.nombre) === claveTexto(encargado))?.nombre ?? encargado),
    rubros: guia.rubros,
  };
}
