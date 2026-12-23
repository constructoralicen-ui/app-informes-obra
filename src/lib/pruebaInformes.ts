import { generarInforme, PRECISIONES_SONNET, type Esfuerzo, type Resultado } from "@/lib/ia";
import { leerInforme, prepararInforme } from "@/lib/procesar";
import { createAdminClient } from "@/lib/supabase/server";

/*
 * Repite un informe ya cargado con opciones más económicas de la IA, para comparar resultado y costo.
 * No toca el informe, sus tareas ni ClickUp: cada resultado queda en un archivo al lado de sus fotos,
 * así se puede volver a mirar sin pagarlo otra vez.
 */

/** Las que tienen `cerrada` ya se probaron: se siguen mostrando donde hay resultado, pero no se vuelven a pagar. */
export const VARIANTES = {
  "sonnet-ajustado": { nombre: "Económico ajustado", detalle: "Sonnet 5.6, nivel medio, instrucciones corregidas", modelo: "claude-sonnet-5-6", esfuerzo: "medium", precisiones: PRECISIONES_SONNET, cerrada: true },
  "opus-medio": { nombre: "Mismo modelo, pensando menos", detalle: "Opus 5.5, nivel medio", modelo: "claude-opus-5-5", esfuerzo: "medium", cerrada: true },
  sonnet: { nombre: "Modelo más económico", detalle: "Sonnet 5.6, nivel medio", modelo: "claude-sonnet-5-6", esfuerzo: "medium", cerrada: true },
} as const satisfies Record<string, { nombre: string; detalle: string; modelo: string; esfuerzo: Esfuerzo; precisiones?: string; cerrada?: boolean }>;
export type Variante = keyof typeof VARIANTES;
export const CLAVES = Object.keys(VARIANTES) as Variante[];

export const ABIERTAS = CLAVES.filter((v) => !("cerrada" in VARIANTES[v]));

export type Prueba = Awaited<ReturnType<typeof generarInforme>>;
export type TareaComparada = Pick<Resultado["tareas"][number], "titulo" | "rubro" | "prioridad" | "ubicacion" | "unidad" | "cantidad" | "subobra" | "encargado" | "fotos">;

const BUCKET = "evidencias";
const ruta = (i: { id: string; obra_id: string }, v: Variante) => `${i.obra_id}/${i.id}/prueba-ia-${v}.json`;

export async function leerPrueba(informe: { id: string; obra_id: string }, v: Variante): Promise<Prueba | null> {
  const { data } = await createAdminClient().storage.from(BUCKET).download(ruta(informe, v));
  return data ? (JSON.parse(await data.text()) as Prueba) : null;
}

/** Corre las variantes que falten de un informe. No verifica permisos: hacerlo antes. Devuelve los errores. */
export async function probarInforme(id: string): Promise<string[]> {
  const informe = await leerInforme(id);
  if (!informe) return ["Informe no encontrado"];
  const hechas = await Promise.all(ABIERTAS.map((v) => leerPrueba(informe, v)));
  const faltan = ABIERTAS.filter((_, i) => !hechas[i]);
  if (!faltan.length) return [];

  const { pedido, encargadoAutor } = await prepararInforme(informe, { transcribir: false });
  const r = await Promise.allSettled(
    faltan.map(async (v) => {
      const { modelo, esfuerzo, precisiones } = VARIANTES[v] as { modelo: string; esfuerzo: Esfuerzo; precisiones?: string };
      // Sin informeId: el gasto se descuenta del saldo, pero no se suma al costo del informe original
      const prueba = await generarInforme(pedido, { forma: { modelo, esfuerzo, precisiones } });
      // Igual que en un informe real: si nadie nombró a un encargado, es quien lo cargó
      for (const t of prueba.resultado.tareas) t.encargado ||= encargadoAutor ?? "";
      const { error } = await createAdminClient()
        .storage.from(BUCKET)
        .upload(ruta(informe, v), JSON.stringify(prueba), { contentType: "application/json", upsert: true });
      if (error) throw new Error(`No se pudo guardar el resultado: ${error.message}`);
    }),
  );
  return r.flatMap((x, i) => (x.status === "rejected" ? [`${VARIANTES[faltan[i]].nombre}: ${x.reason instanceof Error ? x.reason.message : "error"}`] : []));
}
