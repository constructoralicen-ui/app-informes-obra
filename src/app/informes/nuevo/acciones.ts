"use server";

import { puedeEditarInforme, requerirUsuario } from "@/lib/auth";
import { adjuntarArchivo, contextoLista, crearTareaInforme, listaDudas } from "@/lib/clickup";
import { transcribirAudio } from "@/lib/ia";
import { puedeEditar } from "@/lib/permisos";
import { ajustesGuia } from "@/lib/presupuestos/datosPedido";

const MAX_TITULO = 120;

/** "Duda: ..." en un renglón, cortado en una palabra si es largo. El texto completo va en la descripción. */
function tituloDuda(texto: string) {
  const linea = texto.replace(/\s+/g, " ");
  const corto = linea.length > MAX_TITULO ? `${linea.slice(0, MAX_TITULO).replace(/\s\S*$/, "")}…` : linea;
  return `Duda: ${corto}`;
}

/** Manda a ClickUp una duda para la semana próxima (escrita o grabada). No se guarda en el parte. */
export async function enviarDuda(datos: FormData): Promise<{ ok: boolean; mensaje: string }> {
  const { supabase, perfil } = await requerirUsuario();
  const obraId = String(datos.get("obra") ?? "") || null;
  if (!puedeEditar(perfil, "partes") || (obraId && !(await puedeEditarInforme({ obra_id: obraId, tipo: "semanal" }))))
    return { ok: false, mensaje: "no tenés permiso para cargar partes en esta obra" };
  const audio = datos.get("audio");
  try {
    const lista = await listaDudas();
    if (!lista) return { ok: false, mensaje: 'no se encontró la lista "Tareas Generales" en ClickUp' };
    const grabado = audio instanceof File && audio.size > 0;
    const texto = (grabado ? await transcribirAudio(await audio.arrayBuffer(), audio.name, audio.type) : String(datos.get("texto") ?? "")).trim();
    if (!texto) return { ok: false, mensaje: grabado ? "no se entendió el audio" : "está vacía" };

    const [{ data: obra }, ajustes, contexto] = await Promise.all([
      obraId ? supabase.from("obras").select("nombre").eq("id", obraId).maybeSingle() : { data: null },
      ajustesGuia(supabase),
      contextoLista(lista),
    ]);
    const nombre = (obra?.nombre as string | undefined) ?? "";
    // En ClickUp la obra se puede llamar distinto: lo dice la guía
    let obraClickUp = nombre;
    try {
      obraClickUp = (JSON.parse(ajustes?.find((a) => a.clave === "mapa_obras")?.valor ?? "{}") as Record<string, string>)[nombre] ?? nombre;
    } catch {}
    const tarea = await crearTareaInforme(
      lista,
      {
        titulo: tituloDuda(texto),
        descripcion: [texto, "", `Obra: ${nombre || "sin obra"}`, `De: ${perfil.nombre ?? perfil.email}`, "Duda para la semana próxima, cargada con el parte semanal."].join("\n"),
        obra: obraClickUp,
        subobra: null,
        fecha: new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }),
      },
      contexto,
    );
    // La tarea ya tiene el texto: si el audio no se pudo adjuntar, no se manda de nuevo
    if (grabado) await adjuntarArchivo(tarea.id, audio, audio.name).catch(() => {});
    return { ok: true, mensaje: "" };
  } catch (e) {
    return { ok: false, mensaje: e instanceof Error ? e.message : "error" };
  }
}
