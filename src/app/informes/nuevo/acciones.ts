"use server";

import { puedeEditarInforme, requerirUsuario } from "@/lib/auth";
import { adjuntarArchivo, contextoLista, crearTareaInforme } from "@/lib/clickup";
import { datosDeLista, listaDudas, opcionEncargado } from "@/lib/dudas";
import { parsearOpciones } from "@/lib/guia";
import { transcribirAudio } from "@/lib/ia";
import { puedeEditar } from "@/lib/permisos";
import { ajustesGuia } from "@/lib/presupuestos/datosPedido";
import { fechaCorta } from "@/lib/titulos";

const MAX_TITULO = 120;

/** La duda en un renglón, cortada en una palabra si es larga. El texto completo va en la descripción. */
function tituloDuda(texto: string) {
  const linea = texto.replace(/\s+/g, " ");
  return linea.length > MAX_TITULO ? `${linea.slice(0, MAX_TITULO).replace(/\s\S*$/, "")}…` : linea;
}

export interface EnvioDuda {
  ok: boolean;
  mensaje: string;
  /** Tarea principal del parte en ClickUp. Vuelve también si falló la duda, para no crearla dos veces. */
  principal?: string;
  /** Ninguna opción de Encargado de ClickUp corresponde al usuario: quedó sin completar. */
  sinEncargado?: boolean;
}

/**
 * Manda a ClickUp una duda para la semana próxima (escrita o grabada). No se guarda en el parte.
 * Las de un mismo parte son subtareas de una tarea en estado Trabado: la primera la crea y las demás la reciben en `principal`.
 */
export async function enviarDuda(datos: FormData): Promise<EnvioDuda> {
  const { supabase, perfil } = await requerirUsuario();
  const obraId = String(datos.get("obra") ?? "") || null;
  let principal = String(datos.get("principal") ?? "") || undefined;
  if (!puedeEditar(perfil, "partes") || (obraId && !(await puedeEditarInforme({ obra_id: obraId, tipo: "semanal" }))))
    return { ok: false, mensaje: "no tenés permiso para cargar partes en esta obra" };
  const audio = datos.get("audio");
  try {
    const lista = await listaDudas(supabase);
    if (!lista) return { ok: false, mensaje: "falta elegir la lista en Configuración > ClickUp" };
    const grabado = audio instanceof File && audio.size > 0;
    const texto = (grabado ? await transcribirAudio(await audio.arrayBuffer(), audio.name, audio.type) : String(datos.get("texto") ?? "")).trim();
    if (!texto) return { ok: false, mensaje: grabado ? "no se entendió el audio" : "está vacía" };

    const [{ data: obra }, ajustes, contexto] = await Promise.all([
      obraId ? supabase.from("obras").select("nombre").eq("id", obraId).maybeSingle() : { data: null },
      ajustesGuia(supabase),
      contextoLista(lista),
    ]);
    const ajuste = (clave: string) => ajustes?.find((a) => a.clave === clave)?.valor as string | undefined;
    const nombre = (obra?.nombre as string | undefined) ?? "";
    // En ClickUp la obra se puede llamar distinto: lo dice la guía
    let obraClickUp = nombre;
    try {
      obraClickUp = (JSON.parse(ajuste("mapa_obras") ?? "{}") as Record<string, string>)[nombre] ?? nombre;
    } catch {}
    // Quien carga el parte: por su mail en la guía o por su nombre de usuario
    const enGuia = parsearOpciones(ajuste("opciones_guia")).encargados.find((e) => e.mail && e.mail.toLowerCase() === perfil.email?.toLowerCase())?.nombre;
    const encargado = opcionEncargado(contexto.campos, [enGuia, perfil.nombre]);
    const ahora = new Date();
    const comun = {
      obra: obraClickUp,
      subobra: null,
      encargado,
      fecha: ahora.toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }),
    };
    principal ??= (
      await crearTareaInforme(
        lista,
        {
          ...comun,
          titulo: ["Dudas para la semana próxima", nombre, fechaCorta(ahora.toISOString())].filter(Boolean).join(" - "),
          descripcion: `Cargadas con el parte semanal.\nObra: ${nombre || "sin obra"}\nDe: ${perfil.nombre ?? perfil.email}`,
          estado: (await datosDeLista(lista)).trabado,
        },
        contexto,
      )
    ).id;
    const tarea = await crearTareaInforme(lista, { ...comun, titulo: tituloDuda(texto), descripcion: texto, parent: principal }, contexto);
    // La tarea ya tiene el texto: si el audio no se pudo adjuntar, no se manda de nuevo
    if (grabado) await adjuntarArchivo(tarea.id, audio, audio.name).catch(() => {});
    return { ok: true, mensaje: "", principal, sinEncargado: !encargado };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : "error", principal };
  }
}
