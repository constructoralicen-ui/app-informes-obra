import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { crearTareaClickUp } from "@/lib/clickup";
import type { Tarea } from "@/lib/tipos";

export const maxDuration = 120;

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data: informe } = await supabase
    .from("informes")
    .select("id, obra_id, obras(nombre, clickup_list_id)")
    .eq("id", id)
    .single();
  if (!informe) return NextResponse.json({ error: "Informe no encontrado" }, { status: 404 });
  const { data: puede } = await supabase.rpc("puede_editar", { o: informe.obra_id });
  if (!puede) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });

  const obra = informe.obras as unknown as { nombre: string; clickup_list_id: string | null };
  if (!obra?.clickup_list_id) {
    return NextResponse.json(
      { error: "Esta obra no tiene lista de ClickUp configurada. Cargala en Administración > Obras." },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  const { data: tareas } = await admin
    .from("tareas")
    .select("*")
    .eq("informe_id", id)
    .eq("incluir", true)
    .is("clickup_task_id", null)
    .returns<Tarea[]>();
  const { data: perfiles } = await admin.from("profiles").select("id, clickup_user_id");

  let enviadas = 0;
  const errores: string[] = [];
  for (const t of tareas ?? []) {
    try {
      const encargadoClickUpId = perfiles?.find((p) => p.id === t.encargado_id)?.clickup_user_id ?? null;
      const r = await crearTareaClickUp(obra.clickup_list_id, t, { obra: obra.nombre, encargadoClickUpId });
      await admin.from("tareas").update({ clickup_task_id: r.id, clickup_url: r.url }).eq("id", t.id);
      enviadas++;
    } catch (e) {
      errores.push(`${t.titulo}: ${e instanceof Error ? e.message : "error"}`);
    }
  }
  return NextResponse.json({ enviadas, errores }, { status: errores.length && !enviadas ? 502 : 200 });
}
