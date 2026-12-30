import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import OpenAI, { toFile } from "openai";
import { z } from "zod/v4";
import { costoClaude, costoTranscripcion, registrarConsumo } from "@/lib/consumo";
import { TIPOS_DUDA } from "@/lib/tiposSugerencias";

export const MODELO_CLAUDE = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";
/** El que eligió Licen para gastar menos. */
export const MODELO_ECONOMICO = "claude-sonnet-5-6";
const MODELO_TRANSCRIPCION = process.env.TRANSCRIPTION_MODEL ?? "gpt-4o-transcribe";

/** Transcribe un audio a texto (español). */
export async function transcribirAudio(datos: ArrayBuffer, nombre: string, mime: string, informeId?: string) {
  const openai = new OpenAI({ maxRetries: 5 }); // usa OPENAI_API_KEY
  const archivo = await toFile(Buffer.from(datos), nombre, { type: mime });
  const res = await openai.audio.transcriptions.create({
    file: archivo,
    model: MODELO_TRANSCRIPCION,
    language: "es",
  });
  const c = costoTranscripcion(res.usage);
  await registrarConsumo({
    proveedor: "openai",
    modelo: MODELO_TRANSCRIPCION,
    informe_id: informeId,
    tokens_entrada: c.entrada,
    tokens_salida: c.salida,
    costo_usd: c.costo,
  });
  return res.text;
}

const PrioridadSchema = z.enum(["urgente", "alta", "normal", "baja"]);

export const ResultadoSchema = z.object({
  informe: z.object({
    titulo: z.string(),
    resumen: z.string(),
    avance_general: z.string(),
    hallazgos: z.array(
      z.object({
        rubro: z.string(),
        descripcion: z.string(),
        severidad: z.enum(["info", "atencion", "critico"]),
      }),
    ),
    pendientes_y_riesgos: z.array(z.string()),
    observaciones_fotos: z.array(z.object({ foto: z.number(), descripcion: z.string() })),
    proximos_pasos: z.array(z.string()),
  }),
  tareas: z.array(
    z.object({
      titulo: z.string(),
      texto_original: z.string().describe("La frase del audio o la nota de la que sale la tarea, textual; vacío si solo sale de una foto"),
      rubro: z.string(),
      proveedor: z.string(),
      encargado: z.string(),
      prioridad: PrioridadSchema,
      fecha_limite: z.string().describe("YYYY-MM-DD, o cadena vacía si no se mencionó"),
      ubicacion: z.string().describe("Lugar dentro de la obra, ej. 'Piso 3, depto B, baño'; vacío si no se sabe"),
      unidad: z.string().describe("Unidad de medida de la cantidad (m2, ml, u, gl...); vacío si no aplica"),
      cantidad: z.string().describe("Número, ej. '12' o '3.5'; vacío si no se mencionó"),
      subobra: z.string().describe("Sector, edificio, torre o etapa de la obra; vacío si no se sabe"),
      fotos: z.array(z.number()).describe("Números de las fotos que muestran esta tarea (empezando en 1); vacío si ninguna"),
    }),
  ),
  dudas: z.array(
    z.object({
      tipo: z.enum(TIPOS_DUDA),
      expresion: z.string().describe("La marca, palabra o descripción, lo más corta posible, ej. 'Klaukol fluido'"),
      frase: z.string().describe("La parte textual del audio o la nota donde aparece"),
      motivo: z.string().describe("Qué no se pudo resolver, en una oración corta"),
      propuesta: z.string().describe("Qué creés que es, en pocas palabras; vacío si no tenés idea"),
      rubro: z.string().describe("El rubro más probable; vacío si no se sabe"),
    }),
  ),
});
export type Resultado = z.infer<typeof ResultadoSchema>;

const SISTEMA = `Sos un asistente técnico de dirección de obra en Argentina.
Recibís audios transcriptos y fotos cargados por personal en obra.
Tu trabajo:
1. Redactar un informe de obra claro y profesional, en español rioplatense neutro.
2. Extraer TODAS las tareas concretas que hay que ejecutar para cumplir lo pedido o resolver lo observado.

Reglas para las tareas:
- Una tarea = una acción concreta y verificable. El título tiene que alcanzar por sí solo: no hay descripción aparte.
- REDACCIÓN PROFESIONAL: el título NO copia cómo se habló en el audio. Escribilo como un ítem de pliego o cómputo de obra, con terminología técnica de construcción en Argentina, corto y claro (idealmente menos de 12 palabras).
  Ejemplos: "poner cerámicos" → "Provisión y colocación de revestimiento cerámico en piso"; "tapar las canaletas de la luz" → "Cierre de canaletas de instalación eléctrica"; "arreglar la humedad" → "Tratamiento de humedad en muro"; "pintar" → "Pintura látex interior en muros"; "picar la pared" → "Picado de revoque"; "falta la tapa" → "Provisión e instalación de tapa de cámara".
  No pongas la ubicación ni la cantidad en el título si van en sus campos.
- "texto_original": copiá TEXTUAL la parte del audio o de la nota que pide esta tarea, con las palabras de quien habló, sin corregir ni resumir (solo esa parte, no todo el audio). Si la tarea sale únicamente de una foto, dejalo vacío.
- "rubro": el rubro de obra (ej. Albañilería, Electricidad, Sanitarios, Pintura, Herrería, Estructura, Carpintería, Instalaciones, Limpieza, Seguridad e higiene, Administración). Si no es claro, el más probable.
- "proveedor": empresa o gremio que la ejecuta si se menciona o se deduce; si no, cadena vacía.
- "encargado": persona responsable si se menciona; si no, cadena vacía (se asigna a quien cargó el informe). Si coincide con un usuario de la lista, usá ese nombre exacto.
- "prioridad": urgente (riesgo de seguridad o frena la obra), alta (esta semana), normal, baja. Si en el audio o la nota se dice la prioridad ("prioridad alta", "es urgente", "no hay apuro"), va esa, aunque te parezca otra. "Prioridad elegida" en las notas vale para todas las tareas, salvo las que tengan otra dicha en el audio.
- "ubicacion": dónde se hace la tarea dentro de la obra (piso, unidad funcional, ambiente, sector), tal como se dice en el audio.
- "subobra": el sector, torre, edificio o etapa de la obra al que pertenece, si se menciona o se ve.
- "cantidad" y "unidad": solo si se dice o se puede medir claramente (ej. "12" y "m2"). No estimes cantidades que nadie dijo.
- "fotos": los números de las fotos que muestran lo que hay que hacer en esa tarea. Puede ser una, varias o ninguna. Si un mismo audio o nota explica varias fotos, son distintas vistas de lo mismo: asigná a cada tarea todas las que la muestran, y no repitas la tarea por cada foto.
- "fecha_limite": solo si se menciona o se deduce de una fecha concreta (hoy es {HOY}). Formato YYYY-MM-DD.
- Si te paso opciones válidas de ClickUp para un campo, usá exactamente una de esas opciones (o vacío si no corresponde ninguna).
- No inventes datos que no estén en los audios, las notas o las fotos.
- En "observaciones_fotos" referenciá cada foto por su número (empezando en 1).

Reglas para las dudas:
- En "dudas" anotá lo que se dijo en un audio o una nota y no supiste resolver, para que el equipo lo aclare o lo incorpore: una marca o un material que no reconocés (marca, material), un término o apodo de obra que no entendés o que pudo quedar mal transcripto (palabra), un trabajo que no sabés en qué rubro va (tarea), o algo que no sabés cómo cargar (situacion).
- Es para aprender palabras y criterios que van a volver a aparecer. No anotes datos que faltan (cantidad, fecha, encargado o ubicación), ni lo que ya aclaran las indicaciones del equipo, ni lo que entendés bien.
- Lo normal es que haya pocas o ninguna: como mucho 5, las más útiles. Las dudas no reemplazan nada: armá igual el informe y las tareas con tu mejor interpretación.`;

const PARTE_SEMANAL = `ESTO ES UN PARTE SEMANAL: un registro de trabajos YA REALIZADOS en la semana, no de tareas pendientes.
- El informe resume lo que se hizo en la semana (avance, trabajos terminados, observaciones).
- En "tareas" listá cada TRABAJO REALIZADO, con el título redactado como ítem de obra profesional ("Provisión y colocación de revestimiento cerámico en piso"), sin la cantidad ni la ubicación (van en sus campos).
- Completá rubro, subobra, ubicación, cantidad y unidad cuando se sepan. Prioridad "normal" y fecha_limite vacía.
- "proximos_pasos" solo si se mencionan.
Generá el parte semanal y el listado de trabajos realizados.`;

/** Lo que Sonnet 5.6 no hizo bien con las instrucciones generales. */
export const PRECISIONES_SONNET = `Precisiones, tan importantes como las reglas anteriores:
- FOTOS DE CADA TAREA: cuando un audio dice "[Este audio explica: Fotos ...]", todas las tareas y trabajos que salen de ese audio llevan en "fotos" todos esos números, aunque en la imagen el trabajo no se distinga con claridad. Quien cargó el informe ya las vinculó al grabar. "fotos" queda vacío solo si la tarea no sale de un audio con fotos ni se ve en ninguna. Si las fotos no permiten verificar el trabajo, decilo en el informe, pero igual vinculalas.
- TÍTULOS CON MATERIALES: si el trabajo lleva materiales, el título empieza con "Provisión y ..." ("Provisión y colocación de piso", "Provisión y aplicación de pintura látex", "Provisión y ejecución de contrapiso", "Provisión e instalación de artefactos"), aunque en el audio digan solo "colocamos" o "pintamos". No lo lleva si es solo mano de obra (demolición, retiro, picado, limpieza, reparación o traslado) o si se aclara que los materiales los pone otro.
- RECAMBIOS: cambiar un elemento por otro son dos tareas, el retiro del existente y la provisión e instalación del nuevo.
- LO QUE SE DIJO: la redacción técnica no cambia los datos del audio. Si dicen "sobre losa", no escribas "bajo losa"; respetá materiales, soportes y posiciones, y usá las mismas palabras en el título, el resumen y los hallazgos.
- HALLAZGOS: en "rubro" usá el mismo texto que en las tareas; si te paso opciones de rubro, una de esas opciones exacta, con su código (ej. "24 - PISOS Y REVESTIMIENTOS").
- "resumen" y "avance_general" son texto corrido, en oraciones. Sin guiones, viñetas ni saltos de línea.`;

export type OpcionesIA = Record<"rubros" | "proveedores" | "encargados" | "unidades" | "subobras", string[]>;

function listaOpciones(o: OpcionesIA | null | undefined) {
  if (!o) return "";
  const partes = [
    o.subobras.length && `SUBOBRA, elegí exactamente una de: ${o.subobras.join(" | ")}`,
    o.unidades.length && `UNIDAD, elegí exactamente una de: ${o.unidades.join(" | ")}`,
    o.rubros.length && `RUBRO, elegí exactamente una de: ${o.rubros.join(" | ")}`,
    o.proveedores.length && `PROVEEDOR, elegí exactamente una de: ${o.proveedores.join(" | ")}`,
    o.encargados.length && `ENCARGADO, elegí exactamente una de: ${o.encargados.join(" | ")}`,
  ].filter(Boolean);
  return partes.length
    ? `Opciones válidas en ClickUp para esta obra (usá el texto exacto; si ninguna corresponde, dejá el campo vacío):\n${partes.join("\n")}`
    : "";
}

/** Cuánto piensa la IA cada informe. */
export type Esfuerzo = "low" | "medium" | "high";
type FormaInforme = { modelo: string; esfuerzo: Esfuerzo; precisiones?: string };
const FORMAS = {
  /** Cuesta cerca de la mitad. La eligió Licen comparando el mismo parte (23/12/2026). */
  economica: { modelo: MODELO_ECONOMICO, esfuerzo: "medium", precisiones: PRECISIONES_SONNET },
  anterior: { modelo: MODELO_CLAUDE, esfuerzo: "high" },
} satisfies Record<string, FormaInforme>;
/** Cómo se arman los informes y partes. Para volver a la de antes alcanza con poner FORMAS.anterior. */
const FORMA_INFORME: FormaInforme = FORMAS.economica;

export interface PedidoInforme {
  obra: string;
  transcripciones: string[];
  notas: string | null;
  fotos: { media_type: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; data: string }[];
  usuarios: string[];
  opciones?: OpcionesIA | null;
  /** SubObra elegida en cada nota, cuando hay más de una. */
  subobras?: string | null;
  indicaciones?: string | null;
  semanal?: boolean;
}

/** Arma el informe y las tareas. Con `forma` se prueba otra sin cambiar la de siempre. */
export async function generarInforme(
  params: PedidoInforme,
  { informeId, forma = FORMA_INFORME }: { informeId?: string; forma?: FormaInforme } = {},
) {
  const { modelo, esfuerzo, precisiones } = forma;
  const client = new Anthropic({ maxRetries: 8 }); // usa ANTHROPIC_API_KEY; reintenta si hay muchos informes a la vez
  const hoy = new Date().toISOString().slice(0, 10);

  const contenido: Anthropic.Beta.BetaContentBlockParam[] = [];
  params.fotos.forEach((f, i) => {
    contenido.push({ type: "text", text: `Foto ${i + 1}:` });
    contenido.push({ type: "image", source: { type: "base64", media_type: f.media_type, data: f.data } });
  });
  contenido.push({
    type: "text",
    text: [
      `Obra: ${params.obra}`,
      `Usuarios del equipo: ${params.usuarios.join(", ") || "(sin datos)"}`,
      listaOpciones(params.opciones),
      params.indicaciones?.trim()
        ? `Indicaciones del equipo (lenguaje de obra, equivalencias y criterios; tenelas en cuenta siempre):\n${params.indicaciones.trim()}`
        : "",
      params.subobras ? `SubObra de cada nota, elegida por quien la cargó (cada tarea lleva la de su nota):\n${params.subobras}` : "",
      params.notas ? `Notas escritas:\n${params.notas}` : "",
      params.transcripciones.length
        ? params.transcripciones.map((t, i) => `Audio ${i + 1}:\n${t}`).join("\n\n")
        : "No hay audios.",
      params.semanal ? PARTE_SEMANAL : "Generá el informe y el listado de tareas.",
    ]
      .filter(Boolean)
      .join("\n\n"),
  });

  const stream = client.beta.messages.stream({
    model: modelo,
    max_tokens: 32000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: esfuerzo, format: betaZodOutputFormat(ResultadoSchema) },
    system: [SISTEMA.replace("{HOY}", hoy), precisiones].filter(Boolean).join("\n\n"),
    messages: [{ role: "user", content: contenido }],
  });
  const msg = await stream.finalMessage();
  const consumo = {
    modelo: msg.model,
    tokens_entrada: msg.usage.input_tokens + (msg.usage.cache_creation_input_tokens ?? 0) + (msg.usage.cache_read_input_tokens ?? 0),
    tokens_salida: msg.usage.output_tokens,
    costo_usd: costoClaude(msg.model, msg.usage),
  };
  await registrarConsumo({ proveedor: "claude", informe_id: informeId, ...consumo });

  if (msg.stop_reason === "refusal") throw new Error("La IA no pudo procesar este contenido.");
  if (msg.stop_reason === "max_tokens") throw new Error("La respuesta de la IA quedó cortada.");
  const texto = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return { resultado: ResultadoSchema.parse(JSON.parse(texto)), consumo };
}
