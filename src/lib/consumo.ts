import { createAdminClient } from "@/lib/supabase/server";

/** Precios en dólares por millón de tokens (precios públicos, dic. 2026). */
const PRECIOS_CLAUDE: Record<string, { entrada: number; salida: number }> = {
  "claude-opus-5-6": { entrada: 4, salida: 20 },
  "claude-opus-5-5": { entrada: 4, salida: 20 },
  "claude-opus-5": { entrada: 5, salida: 25 },
  "claude-opus-4-8": { entrada: 5, salida: 25 },
  "claude-sonnet-5-6": { entrada: 2, salida: 10 },
  "claude-sonnet-5-5": { entrada: 2, salida: 10 },
  "claude-sonnet-5": { entrada: 2, salida: 10 },
};
/** gpt-4o-transcribe: audio de entrada 6 USD, texto de entrada 2,50 USD y salida 10 USD por millón de tokens. */
const PRECIO_OPENAI = { audio: 6, texto: 2.5, salida: 10, porMinuto: 0.006 };

type UsoClaude = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
};

export function costoClaude(modelo: string, uso: UsoClaude) {
  const clave = Object.keys(PRECIOS_CLAUDE).find((k) => modelo === k || modelo.startsWith(`${k}-`)) ?? "claude-opus-5-5";
  const p = PRECIOS_CLAUDE[clave];
  const entrada =
    uso.input_tokens * p.entrada +
    (uso.cache_creation_input_tokens ?? 0) * p.entrada * 1.25 +
    (uso.cache_read_input_tokens ?? 0) * p.entrada * 0.1;
  return (entrada + uso.output_tokens * p.salida) / 1_000_000;
}

type UsoTranscripcion =
  | { type: "tokens"; input_tokens: number; output_tokens: number; input_token_details?: { audio_tokens?: number; text_tokens?: number } }
  | { type: "duration"; seconds: number };

export function costoTranscripcion(uso: UsoTranscripcion | undefined) {
  if (!uso) return { entrada: 0, salida: 0, costo: 0 };
  if (uso.type === "duration") return { entrada: 0, salida: 0, costo: (uso.seconds / 60) * PRECIO_OPENAI.porMinuto };
  const audio = uso.input_token_details?.audio_tokens ?? uso.input_tokens;
  const texto = uso.input_token_details?.text_tokens ?? 0;
  const costo = (audio * PRECIO_OPENAI.audio + texto * PRECIO_OPENAI.texto + uso.output_tokens * PRECIO_OPENAI.salida) / 1_000_000;
  return { entrada: uso.input_tokens, salida: uso.output_tokens, costo };
}

/** Anota lo que costó una llamada a la IA. Nunca hace fallar el informe si no se puede guardar. */
export async function registrarConsumo(fila: {
  proveedor: "claude" | "openai";
  modelo: string;
  informe_id?: string | null;
  tokens_entrada: number;
  tokens_salida: number;
  costo_usd: number;
}) {
  try {
    const { error } = await createAdminClient().from("consumo_ia").insert({ ...fila, informe_id: fila.informe_id ?? null });
    if (error) console.error("No se pudo anotar el consumo de IA:", error.message);
  } catch (e) {
    console.error("No se pudo anotar el consumo de IA:", e);
  }
}

export type Credito = { saldo: number; desde: string };

export function leerCredito(valor: string | null | undefined): Credito | null {
  if (!valor) return null;
  try {
    const c = JSON.parse(valor) as Credito;
    return Number.isFinite(c.saldo) && c.desde ? c : null;
  } catch {
    return null;
  }
}
