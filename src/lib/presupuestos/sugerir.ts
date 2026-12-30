import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { costoClaude, registrarConsumo } from "@/lib/consumo";
import { MODELO_CLAUDE } from "@/lib/ia";

const SugerenciasSchema = z.object({
  tareas: z.array(
    z.object({
      tarea: z.number().describe("Número de la tarea del informe"),
      opciones: z.array(z.number()).describe("Hasta 3 números de la lista madre, de la más parecida a la menos; vacío si ninguna corresponde"),
      confianza: z.enum(["alta", "media", "baja"]),
    }),
  ),
});

export type Confianza = "alta" | "media" | "baja";
export type Sugerencia = { opciones: string[]; confianza: Confianza };

const REGLAS = `Sos presupuestista de obra en Argentina. Te paso las tareas de un informe de visita y tenés que encontrar, para cada una, qué tareas de la LISTA MADRE de precios corresponden.

- Elegí por el trabajo que se hace (acción, elemento, material y rubro), no por palabras sueltas. "Revestimiento cerámico en piso" no es "revestimiento cerámico en pared".
- Devolvé hasta 3 opciones por tarea, de la más parecida a la menos. No completes con opciones que no tengan que ver.
- Si el informe no aclara un detalle (medida, espesor, marca), poné primero la opción más común.
- Tené en cuenta la unidad si el informe la dice.
- "confianza": alta si es el mismo trabajo; media si es muy parecido pero cambia un detalle; baja si solo se aproxima.
- Si en la lista no hay ninguna tarea para ese trabajo, dejá "opciones" vacío y confianza baja.
- Respondé todas las tareas del informe, usando sus números.`;

/** Pide a la IA las tareas de la lista madre que corresponden a cada tarea del informe (id de tarea → sugerencia). */
export async function sugerirConIA(
  informeId: string | null,
  tareas: { id: string; titulo: string; rubro: string | null; unidad: string | null }[],
  madre: { id: string; nombre: string; unidad: string; rubro: string; subtitulo: string | null }[],
  modelo = MODELO_CLAUDE,
): Promise<Record<string, Sugerencia>> {
  if (!tareas.length || !madre.length) return {};
  const client = new Anthropic({ maxRetries: 3 });

  const lineas: string[] = [];
  let encabezado = "";
  madre.forEach((t, i) => {
    const e = `## ${t.rubro}${t.subtitulo ? ` / ${t.subtitulo}` : ""}`;
    if (e !== encabezado) lineas.push((encabezado = e));
    lineas.push(`${i + 1}. ${t.nombre} [${t.unidad}]`);
  });

  const msg = await client.beta.messages
    .stream({
      model: modelo,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(SugerenciasSchema) },
      // La lista madre cambia poco: queda en caché para los informes que se presupuestan seguidos
      system: [{ type: "text", text: `${REGLAS}\n\nLISTA MADRE:\n${lineas.join("\n")}`, cache_control: { type: "ephemeral" } }],
      messages: [
        {
          role: "user",
          content: `Tareas del informe:\n${tareas
            .map((t, i) => `${i + 1}. ${t.titulo}${t.rubro ? ` (rubro: ${t.rubro})` : ""}${t.unidad ? ` [${t.unidad}]` : ""}`)
            .join("\n")}`,
        },
      ],
    })
    .finalMessage();
  await registrarConsumo({
    proveedor: "claude",
    modelo: msg.model,
    informe_id: informeId,
    tokens_entrada: msg.usage.input_tokens + (msg.usage.cache_creation_input_tokens ?? 0) + (msg.usage.cache_read_input_tokens ?? 0),
    tokens_salida: msg.usage.output_tokens,
    costo_usd: costoClaude(msg.model, msg.usage),
  });
  if (msg.stop_reason !== "end_turn") throw new Error(`La IA no completó las sugerencias (${msg.stop_reason})`);

  const texto = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const r = SugerenciasSchema.parse(JSON.parse(texto));
  const salida: Record<string, Sugerencia> = {};
  for (const s of r.tareas) {
    const tarea = tareas[s.tarea - 1];
    if (!tarea) continue;
    const opciones = [...new Set(s.opciones.map((n) => madre[n - 1]?.id).filter((x): x is string => !!x))].slice(0, 3);
    salida[tarea.id] = { opciones, confianza: s.confianza };
  }
  return salida;
}
