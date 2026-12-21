import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { costoClaude, registrarConsumo } from "@/lib/consumo";

const MODELO_CLAUDE = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";

const SugerenciasSchema = z.object({
  tareas: z.array(
    z.object({
      numero: z.number().describe("Número de la tarea en la lista"),
      consumo: z.number().describe("Cantidad de material, en la unidad del material, por cada unidad de la tarea; sin desperdicio"),
      desperdicio: z.number().describe("Desperdicio habitual en %, ej. 5"),
    }),
  ),
});

const SISTEMA = `Sos un computista de obras en Argentina. Recibís la lista de tareas de una planilla de presupuestos (numeradas, con su unidad) y un material.
Indicá en qué tareas se usa ese material y cuánto lleva cada unidad de la tarea.
- Elegí solo tareas donde el material se usa de verdad y habitualmente; hasta 12, de la más clara a la menos clara. Si ninguna corresponde, devolvé la lista vacía.
- Las tareas de solo mano de obra, demolición o retiro no llevan material.
- El consumo es una estimación técnica habitual, expresada en la unidad del material por unidad de la tarea.`;

export interface TareaCandidata { id: string; nombre: string; unidad: string; rubro: string }
export interface Sugerencia { tarea_id: string; consumo: number; desperdicio: number }

/** Tareas de la planilla madre donde se usaría un material, con un consumo estimado para revisar. */
export async function sugerirTareas(material: { nombre: string; unidad: string }, tareas: TareaCandidata[]): Promise<Sugerencia[]> {
  const client = new Anthropic({ maxRetries: 3 });
  const lista = tareas.map((t, i) => `${i + 1}. [${t.rubro}] ${t.nombre} (${t.unidad})`).join("\n");
  const msg = await client.beta.messages
    .stream({
      model: MODELO_CLAUDE,
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(SugerenciasSchema) },
      system: SISTEMA,
      messages: [
        {
          role: "user",
          content: [
            // La lista es siempre la misma: queda en caché para el próximo material
            { type: "text", text: `Tareas:\n${lista}`, cache_control: { type: "ephemeral" } },
            { type: "text", text: `Material: ${material.nombre} (unidad: ${material.unidad})` },
          ],
        },
      ],
    })
    .finalMessage();
  await registrarConsumo({
    proveedor: "claude",
    modelo: msg.model,
    tokens_entrada: msg.usage.input_tokens + (msg.usage.cache_creation_input_tokens ?? 0) + (msg.usage.cache_read_input_tokens ?? 0),
    tokens_salida: msg.usage.output_tokens,
    costo_usd: costoClaude(msg.model, msg.usage),
  });
  if (msg.stop_reason === "refusal" || msg.stop_reason === "max_tokens") throw new Error("La IA no pudo armar la sugerencia. Probá de nuevo.");
  const texto = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const vistas = new Set<string>();
  return SugerenciasSchema.parse(JSON.parse(texto)).tareas.flatMap((s) => {
    const t = tareas[s.numero - 1];
    if (!t || vistas.has(t.id) || !(s.consumo > 0)) return [];
    vistas.add(t.id);
    return [{ tarea_id: t.id, consumo: s.consumo, desperdicio: Math.min(100, Math.max(0, s.desperdicio)) }];
  });
}
