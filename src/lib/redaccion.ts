import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod/v4";
import { costoClaude, registrarConsumo } from "@/lib/consumo";
import { MODELO_CLAUDE } from "@/lib/ia";

const RedaccionSchema = z.object({
  tareas: z.array(z.object({ numero: z.number().describe("Número de la tarea en la lista"), texto: z.string().describe("Texto corregido, o el mismo si ya está bien") })),
});

/** Los criterios con los que Licen revisa su planilla madre (skill "revision-tareas"). */
const REGLAS = `Sos especialista en cómputo y presupuesto de obra en Argentina. Recibís tareas escritas por gente de obra o transcriptas de un audio y proponés cómo escribirlas en una planilla de presupuestos.

ORTOGRAFÍA Y VOCABULARIO
- Corregí tildes, errores de tipeo, letras de más o de menos y espacios dobles.
- Pasá el lenguaje hablado a términos técnicos de obra, en un texto corto y claro.
- Solo la primera letra va en mayúscula, salvo siglas, marcas y nombres propios (PVC, WPC, Mapei).
- Respetá medidas, espesores, marcas y modelos tal como están. No agregues datos que no figuren.
- No cambies términos técnicos o regionales correctos (durlock, tarquini, quimtex, buña, cantonera, bacha, mochila).
- No pongas la cantidad ni la ubicación si no estaban.

CÓMO EMPIEZA CADA TAREA
- Lleva material y se coloca en obra (mampostería, revoques, contrapisos, pisos, revestimientos, cielorrasos, durlock, aislaciones, herrería, aberturas, vidrios, mesadas, bocas eléctricas, cañerías, zinguerías, chapas): "Provisión y colocación de…"
- Solo se compra (artefactos sanitarios, griferías, termotanques, equipamiento, electrodomésticos, higiene y seguridad, materiales sueltos): "Provisión de…"
- Pinturas y productos que se aplican: "Provisión y aplicación de…"
- Instalaciones con equipos (calefacción, aire acondicionado, extractores, bombas, grupo electrógeno): "Provisión e instalación de…"
- Elementos que se arman (estructuras de hormigón, obrador, tableros, parrillas, canteros, estructura de techo): "Provisión y armado de…"
- Trabajos que se ejecutan como obra con material (recuadros de vanos, acometidas, pozos hormigonados): "Provisión y ejecución de…"
- Equipos que se montan (ascensores): "Provisión y montaje de…"
- Solo mano de obra o servicio (demoliciones, retiros, replanteo, trámites, alquileres, fletes, volquetes, limpieza, honorarios, "Colocación de…" de algo provisto en otra tarea): sin prefijo.
- Después del prefijo, el resto va en minúscula. Unificá variantes: "Prov y colo de", "Provisión y/o instalación".
- Si no está claro si incluye el material, no agregues prefijo.

EJEMPLOS
"Mamposteria" → "Provisión y colocación de mampostería"
"Inodoros, tapa y mochila" → "Provisión de inodoros, tapa y mochila"
"Demolicion de techos" → "Demolición de techos"

Respondé todas las tareas con su número. Si una ya está bien escrita, devolvé el mismo texto.`;

/**
 * Propone una redacción profesional para cada tarea, con el glosario de la guía de lenguaje de obra.
 * Devuelve id → texto; las que ya estaban bien vuelven iguales. No guarda nada.
 */
export async function mejorarRedaccion(
  supabase: SupabaseClient,
  tareas: { id: string; texto: string; rubro?: string | null; unidad?: string | null }[],
): Promise<Record<string, string>> {
  if (!tareas.length) return {};
  const { data: ajustes } = await supabase.from("ajustes").select("clave, valor").in("clave", ["indicaciones_ia", "indicaciones_glosario"]);
  const indicaciones = (ajustes ?? []).map((a) => a.valor).filter(Boolean).join("\n\n");
  const client = new Anthropic({ maxRetries: 3 });
  const salida: Record<string, string> = {};

  // De a tandas, para que la respuesta no quede cortada
  for (let desde = 0; desde < tareas.length; desde += 60) {
    const tanda = tareas.slice(desde, desde + 60);
    const msg = await client.beta.messages
      .stream({
        model: MODELO_CLAUDE,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "low", format: betaZodOutputFormat(RedaccionSchema) },
        system: REGLAS + (indicaciones ? `\n\nINDICACIONES Y GLOSARIO DE LA EMPRESA (mandan sobre lo anterior):\n${indicaciones}` : ""),
        messages: [
          {
            role: "user",
            content: `Tareas:\n${tanda
              .map((t, i) => `${i + 1}. ${t.texto.replace(/\s+/g, " ")}${t.rubro ? ` (rubro: ${t.rubro})` : ""}${t.unidad ? ` [${t.unidad}]` : ""}`)
              .join("\n")}`,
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
    if (msg.stop_reason !== "end_turn") throw new Error(`La IA no completó la redacción (${msg.stop_reason})`);
    const texto = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    for (const r of RedaccionSchema.parse(JSON.parse(texto)).tareas) {
      const t = tanda[r.numero - 1];
      const limpio = r.texto.replace(/\s+/g, " ").trim();
      if (t && limpio) salida[t.id] = limpio;
    }
  }
  return salida;
}
