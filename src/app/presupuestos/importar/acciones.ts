"use server";

import { revalidatePath } from "next/cache";
import type { ResultadoConfirmar } from "@/app/informes/[id]/presupuesto/acciones";
import { requerirSector } from "@/lib/auth";
import { esCelular } from "@/lib/dispositivo";
import { programarEnDrive } from "@/lib/drive/guardar";
import { MODELO_ECONOMICO } from "@/lib/ia";
import { armarFilas, guardarFilas, revisarFilas, type FilaConfirmada } from "@/lib/presupuestos/confirmar";
import { cargarMadre } from "@/lib/presupuestos/datos";
import { leerExcel, leerPdf, type PresupuestoLeido } from "@/lib/presupuestos/leerPresupuesto";
import { sugerirConIA, type Sugerencia } from "@/lib/presupuestos/sugerir";

const errorDe = (e: unknown) => (e instanceof Error ? e.message : "error");

/** Lee el Excel o PDF y devuelve sus tareas. No guarda nada, tampoco el archivo. */
export async function leerArchivo(datos: FormData): Promise<{ ok: true; leido: PresupuestoLeido } | { ok: false; mensaje: string }> {
  const { supabase } = await requerirSector("presupuestos", "edicion");
  const archivo = datos.get("archivo");
  if (!(archivo instanceof File) || !archivo.size) return { ok: false, mensaje: "Elegí un archivo." };
  const { data: rubros } = await supabase.from("pres_rubros").select("nombre").eq("activo", true).order("orden");
  const nombres = (rubros ?? []).map((r) => r.nombre as string);
  try {
    const contenido = await archivo.arrayBuffer();
    // Por lo que tiene adentro y no por el nombre: "%PDF" o "PK" (los .xlsx son un zip)
    const inicio = Buffer.from(contenido.slice(0, 1024)).toString("latin1");
    if (!inicio.includes("%PDF") && !inicio.startsWith("PK")) return { ok: false, mensaje: "Subí un Excel (.xlsx o .xlsm) o un PDF. Si es un Excel viejo (.xls), guardalo como .xlsx." };
    const leido = inicio.startsWith("PK") ? await leerExcel(contenido, nombres) : await leerPdf(contenido, nombres);
    if (!leido.tareas.length) return { ok: false, mensaje: "No encontré tareas en el archivo." };
    return { ok: true, leido };
  } catch (e) {
    console.error("Importar presupuesto:", e);
    return { ok: false, mensaje: errorDe(e) };
  }
}

/** Tareas de la lista madre que corresponden a las del archivo, según la IA. */
export async function coincidenciasArchivo(tareas: { id: string; titulo: string; rubro: string | null; unidad: string | null }[]): Promise<Record<string, Sugerencia> | null> {
  const { supabase } = await requerirSector("presupuestos", "edicion");
  try {
    const madre = (await cargarMadre(supabase)).flatMap((r) => r.tareas.map((t) => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, subtitulo: t.subtitulo, rubro: r.nombre })));
    const salida: Record<string, Sugerencia> = {};
    // De a 100, una atrás de otra: desde la segunda, la lista madre ya está en la memoria de la IA y cuesta la décima parte
    for (let i = 0; i < tareas.length; i += 100) Object.assign(salida, await sugerirConIA(null, tareas.slice(i, i + 100), madre, MODELO_ECONOMICO));
    return salida;
  } catch (e) {
    console.error("Coincidencias del presupuesto importado:", e);
    return null;
  }
}

/** Crea el presupuesto con las tareas revisadas. Las que no están en la lista madre van a Tareas nuevas. */
export async function crearImportado(d: { titulo: string; obra_id: string | null; archivo: string; filas: FilaConfirmada[] }): Promise<ResultadoConfirmar> {
  const { supabase, user } = await requerirSector("presupuestos", "edicion");
  if (await esCelular()) return { ok: false, mensaje: "Los presupuestos se arman desde la web, no desde el celular." };
  const filas = revisarFilas(d.filas);
  if (typeof filas === "string") return { ok: false, mensaje: filas };
  try {
    const armadas = await armarFilas(supabase, filas);
    const titulo = d.titulo.trim() || null;
    const { data: nuevo, error } = await supabase.from("pres_presupuestos").insert({ autor_id: user.id, obra_id: d.obra_id, titulo }).select("id").single();
    if (error) return { ok: false, mensaje: error.message };
    const fallo = await guardarFilas(supabase, nuevo.id, armadas, () => ({ autor_id: user.id, origen: `Presupuesto importado: ${titulo ?? d.archivo}` }), true);
    if (fallo) {
      await supabase.from("pres_presupuestos").delete().eq("id", nuevo.id);
      return { ok: false, mensaje: fallo };
    }
    programarEnDrive("presupuesto", nuevo.id);
    revalidatePath("/presupuestos");
    if (d.obra_id) revalidatePath(`/obras/${d.obra_id}`);
    return { ok: true, id: nuevo.id, avisos: [] };
  } catch (e) {
    return { ok: false, mensaje: errorDe(e) };
  }
}
