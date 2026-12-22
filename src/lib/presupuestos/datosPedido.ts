import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parsearOpciones } from "@/lib/guia";
import { opcionesFormulario } from "./formularioPedido";
import { opcionUnica } from "./parecidas";
import { PREGUNTAS, type DatosPedido } from "./pedidoMateriales";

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

/** Obra y encargado para el pedido de materiales, con el nombre exacto que tienen en el formulario de ClickUp. */
export async function datosPedido(
  supabase: SupabaseClient,
  p: { obra: string | null; informe_id?: string | null; autor: string | null },
): Promise<DatosPedido> {
  const [ajustes, encargados, formulario] = await Promise.all([
    ajustesGuia(supabase),
    p.informe_id ? encargadosInforme(supabase, p.informe_id) : [],
    opcionesFormulario(),
  ]);
  const valor = (clave: string) => ajustes?.find((a) => a.clave === clave)?.valor as string | undefined;
  const guia = parsearOpciones(valor("opciones_guia"));
  let enClickUp: string | undefined;
  try {
    enClickUp = p.obra ? (JSON.parse(valor("mapa_obras") ?? "{}") as Record<string, string>)[p.obra] : undefined;
  } catch {}

  /** Opción exacta del formulario para el primero de los nombres que la tenga. */
  const elegir = (pregunta: string, nombres: (string | null | undefined)[], guardadas: string[] = []) => {
    const opciones = formulario?.get(pregunta) ?? guardadas;
    const dados = nombres.filter((x): x is string => !!x);
    for (const n of dados) {
      const o = opcionUnica(n, opciones);
      if (o) return o;
    }
    // Sin el formulario a mano se manda el nombre como está: si coincide, ClickUp lo toma
    return formulario ? null : (dados[0] ?? null);
  };
  const obra = elegir(PREGUNTAS.obra, [enClickUp, p.obra]);
  return {
    obra,
    // El encargado de la mayoría de las tareas del informe; si no hay, quien armó el presupuesto
    encargado: elegir(PREGUNTAS.encargado, [masRepetido(encargados), p.autor], guia.encargados.map((e) => e.nombre)),
    rubros: formulario?.get(PREGUNTAS.rubro) ?? guia.rubros,
    aviso: p.obra && !obra ? `Elegí la obra en el formulario: "${p.obra}" no coincide con una sola de sus opciones.` : null,
  };
}
