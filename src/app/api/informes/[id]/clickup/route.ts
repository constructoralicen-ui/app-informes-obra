import { NextResponse } from "next/server";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { adjuntarArchivo, contextoLista, crearTareaClickUp, crearTareaInforme } from "@/lib/clickup";
import type { ContenidoInforme } from "@/lib/tipos";
import type { Tarea } from "@/lib/tipos";

export const maxDuration = 120;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const { data: informe } = await supabase
    .from("informes")
    .select("id, obra_id, titulo, contenido, created_at, clickup_task_id, clickup_url, obras(nombre, clickup_list_id)")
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

  // Campos personalizados y miembros de la lista de esta obra
  let contexto;
  try {
    contexto = await contextoLista(obra.clickup_list_id);
  } catch (e) {
    return NextResponse.json(
      { error: `No se pudo leer la lista de ClickUp: ${e instanceof Error ? e.message : "error"}` },
      { status: 502 },
    );
  }

  // Diagnóstico: qué campos encontramos en la lista
  const encontrados = contexto.campos.map((c) => `${c.name} (${c.type})`);

  // Fotos del informe, para adjuntarlas a cada tarea
  const { data: archivosFoto } = await admin
    .from("archivos")
    .select("storage_path, mime")
    .eq("informe_id", id)
    .eq("tipo", "foto")
    .order("created_at");
  const fotos: ({ blob: Blob; nombre: string } | null)[] = [];
  for (const [i, f] of (archivosFoto ?? []).entries()) {
    const { data: blob } = await admin.storage.from("evidencias").download(f.storage_path);
    // Se mantiene la posición aunque falle una descarga, para que los números coincidan
    fotos.push(blob ? { blob, nombre: `foto-${i + 1}.jpg` } : null);
  }

  // Nombre de la obra en el desplegable de ClickUp (si en la app se llama distinto, lo dice la guía)
  const { data: mapa } = await admin.from("ajustes").select("valor").eq("clave", "mapa_obras").maybeSingle();
  let obraClickUp = obra.nombre;
  try {
    obraClickUp = (JSON.parse(mapa?.valor ?? "{}") as Record<string, string>)[obra.nombre] ?? obra.nombre;
  } catch {}

  // Tarea del informe: agrupa todas las tareas como subtareas (se crea una sola vez)
  let parentId: string | null = informe.clickup_task_id;
  let parentUrl: string | null = informe.clickup_url;
  if (!parentId && tareas?.length) {
    const contenido = informe.contenido as ContenidoInforme | null;
    const fecha = new Date(informe.created_at).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
    const subobras = [...new Set(tareas.map((t) => t.subobra).filter(Boolean))];
    const enlace = `${new URL(req.url).origin}/informes/${id}`;
    try {
      const p = await crearTareaInforme(
        obra.clickup_list_id,
        {
          titulo: informe.titulo ?? contenido?.titulo ?? `Informe ${fecha}`,
          descripcion: [contenido?.resumen ?? "", "", `Informe completo: ${enlace}`].join("\n").trim(),
          obra: obraClickUp,
          subobra: subobras.length === 1 ? (subobras[0] as string) : null,
          fecha,
        },
        contexto,
      );
      parentId = p.id;
      parentUrl = p.url;
      await admin.from("informes").update({ clickup_task_id: p.id, clickup_url: p.url }).eq("id", id);
    } catch (e) {
      return NextResponse.json(
        { error: `No se pudo crear la tarea del informe en ClickUp: ${e instanceof Error ? e.message : "error"}` },
        { status: 502 },
      );
    }
  }

  let enviadas = 0;
  let adjuntadas = 0;
  const errores: string[] = [];
  const avisos: string[] = [];
  for (const t of tareas ?? []) {
    try {
      const encargadoClickUpId = perfiles?.find((p) => p.id === t.encargado_id)?.clickup_user_id ?? null;
      const r = await crearTareaClickUp(obra.clickup_list_id, t, {
        obra: obraClickUp,
        encargadoClickUpId,
        contexto,
        parent: parentId,
      });
      await admin.from("tareas").update({ clickup_task_id: r.id, clickup_url: r.url }).eq("id", t.id);
      enviadas++;
      avisos.push(...r.avisos.map((a) => `${t.titulo}: ${a}`));
      // Solo las fotos que representan esta tarea (números empezando en 1)
      for (const f of (t.fotos ?? []).map((n) => fotos[n - 1]).filter((f) => f != null)) {
        await adjuntarArchivo(r.id, f.blob, f.nombre).then(() => adjuntadas++).catch((e) =>
          avisos.push(`${t.titulo}: no se pudo adjuntar ${f.nombre} (${e instanceof Error ? e.message : "error"})`),
        );
      }
    } catch (e) {
      errores.push(`${t.titulo}: ${e instanceof Error ? e.message : "error"}`);
    }
  }
  return NextResponse.json({ enviadas, errores, avisos, fotos: adjuntadas, campos: encontrados, informeUrl: parentUrl }, { status: errores.length && !enviadas ? 502 : 200 });
}
