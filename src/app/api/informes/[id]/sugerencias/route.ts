import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { puedeEditarInforme, sesionActual } from "@/lib/auth";
import { puedeEditar } from "@/lib/permisos";
import { cargarMadre } from "@/lib/presupuestos/datos";
import { sugerirConIA } from "@/lib/presupuestos/sugerir";

export const maxDuration = 120;

/** Tareas de la lista madre que corresponden a cada tarea del informe, según la IA. */
export async function POST(_req: Request, ctx: RouteContext<"/api/informes/[id]/sugerencias">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: sesion } = await supabase.auth.getUser();
  if (!sesion.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { data: informe } = await supabase.from("informes").select("id, obra_id, tipo").eq("id", id).maybeSingle();
  if (!informe) return NextResponse.json({ error: "Informe no encontrado" }, { status: 404 });
  const { perfil } = await sesionActual();
  if (!puedeEditar(perfil, "presupuestos") || !(await puedeEditarInforme(informe))) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });

  try {
    const [{ data: tareas, error }, rubros] = await Promise.all([
      supabase.from("tareas").select("id, titulo, rubro, unidad").eq("informe_id", id).eq("incluir", true).order("created_at"),
      cargarMadre(supabase),
    ]);
    if (error) throw new Error(error.message);
    const madre = rubros.flatMap((r) => r.tareas.map((t) => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, subtitulo: t.subtitulo, rubro: r.nombre })));
    return NextResponse.json({ sugerencias: await sugerirConIA(id, tareas ?? [], madre) });
  } catch (e) {
    console.error("Sugerencias de presupuesto:", e);
    return NextResponse.json({ error: "La IA no pudo comparar las tareas" }, { status: 502 });
  }
}
