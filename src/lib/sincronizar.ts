import { createHmac, timingSafeEqual } from "crypto";
import { createAdminClient } from "@/lib/supabase/server";
import {
  actualizarTareaClickUp,
  adjuntarArchivo,
  contextoLista,
  leerTareaClickUp,
  type WebhookGuardado,
} from "@/lib/clickup";
import { documentoDe } from "@/lib/drive/documentos";
import { programarEnDrive } from "@/lib/drive/guardar";
import type { Tarea } from "@/lib/tipos";

/**
 * Lleva a ClickUp los cambios de tareas ya enviadas (y el título del informe).
 * Usa el cliente admin: verificar permisos antes.
 */
export async function sincronizarHaciaClickUp(
  informeId: string,
  tareaIds: string[],
  opciones: { tituloCambiado: boolean; fotosNuevas: Record<string, number[]> },
) {
  const admin = createAdminClient();
  const avisos: string[] = [];
  if (!process.env.CLICKUP_API_TOKEN) return { actualizadas: 0, avisos };

  const { data: informe } = await admin
    .from("informes")
    .select("id, titulo, clickup_task_id, obras(nombre, clickup_list_id)")
    .eq("id", informeId)
    .single();
  if (!informe) return { actualizadas: 0, avisos };
  const obra = informe.obras as unknown as { nombre: string; clickup_list_id: string | null } | null;

  const { data: tareas } = await admin
    .from("tareas")
    .select("*")
    .in("id", tareaIds.length ? tareaIds : ["00000000-0000-0000-0000-000000000000"])
    .eq("informe_id", informeId)
    .not("clickup_task_id", "is", null)
    .returns<Tarea[]>();
  if (!tareas?.length || !obra?.clickup_list_id) return { actualizadas: 0, avisos };

  const contexto = await contextoLista(obra.clickup_list_id);
  const { data: perfiles } = await admin.from("profiles").select("id, clickup_user_id");
  const { data: mapa } = await admin.from("ajustes").select("valor").eq("clave", "mapa_obras").maybeSingle();
  let obraClickUp = obra.nombre;
  try {
    obraClickUp = (JSON.parse(mapa?.valor ?? "{}") as Record<string, string>)[obra.nombre] ?? obra.nombre;
  } catch {}

  // Fotos del informe (solo si hay fotos nuevas para adjuntar)
  const hayFotos = Object.values(opciones.fotosNuevas).some((f) => f.length);
  const { data: archivosFoto } = hayFotos
    ? await admin.from("archivos").select("storage_path").eq("informe_id", informeId).eq("tipo", "foto").order("created_at")
    : { data: [] as { storage_path: string }[] };

  let actualizadas = 0;
  for (const t of tareas) {
    try {
      const encargadoClickUpId = perfiles?.find((p) => p.id === t.encargado_id)?.clickup_user_id ?? null;
      const r = await actualizarTareaClickUp(t.clickup_task_id!, t, { obra: obraClickUp, encargadoClickUpId, contexto });
      avisos.push(...r.avisos.map((a) => `${t.titulo}: ${a}`));
      for (const n of opciones.fotosNuevas[t.id] ?? []) {
        const path = archivosFoto?.[n - 1]?.storage_path;
        if (!path) continue;
        const { data: blob } = await admin.storage.from("evidencias").download(path);
        if (blob) await adjuntarArchivo(t.clickup_task_id!, blob, `foto-${n}.jpg`).catch(() => avisos.push(`${t.titulo}: no se pudo adjuntar foto ${n}`));
      }
      actualizadas++;
    } catch (e) {
      avisos.push(`${t.titulo}: ${e instanceof Error ? e.message : "error"}`);
    }
  }
  return { actualizadas, avisos };
}

/** Verifica la firma de un aviso de ClickUp contra los webhooks registrados. */
export async function firmaValida(cuerpo: string, firma: string | null) {
  if (!firma) return false;
  const admin = createAdminClient();
  const { data } = await admin.from("ajustes").select("valor").eq("clave", "clickup_webhooks").maybeSingle();
  let hooks: WebhookGuardado[] = [];
  try {
    hooks = JSON.parse(data?.valor ?? "[]");
  } catch {}
  return hooks.some((h) => {
    const esperado = Buffer.from(createHmac("sha256", h.secret).update(cuerpo).digest("hex"));
    const recibido = Buffer.from(firma);
    return esperado.length === recibido.length && timingSafeEqual(esperado, recibido);
  });
}

/** Trae de ClickUp los datos actuales de una tarea y los guarda en la app. */
export async function sincronizarDesdeClickUp(taskId: string, evento: string) {
  const admin = createAdminClient();
  const { data: tarea } = await admin.from("tareas").select("id, informes(id, tipo, tanda_id)").eq("clickup_task_id", taskId).maybeSingle();
  const { data: informe } = tarea
    ? { data: null }
    : await admin.from("informes").select("id").eq("clickup_task_id", taskId).maybeSingle();
  if (!tarea && !informe) {
    // Tarea que agrupa una tanda: si la borran en ClickUp, la próxima foto crea una nueva
    if (evento === "taskDeleted") await admin.from("tandas").update({ clickup_task_id: null, clickup_url: null }).eq("clickup_task_id", taskId);
    return "ignorada";
  }

  const enDrive = () =>
    programarEnDrive(...documentoDe(tarea!.informes as unknown as Parameters<typeof documentoDe>[0]));

  if (evento === "taskDeleted") {
    if (tarea) await admin.from("tareas").update({ clickup_task_id: null, clickup_url: null, incluir: false }).eq("id", tarea.id);
    if (tarea) enDrive();
    if (informe) await admin.from("informes").update({ clickup_task_id: null, clickup_url: null }).eq("id", informe.id);
    return "borrada";
  }

  // El nombre de la tarea del informe en ClickUp no cambia el título en la app
  if (informe) return "informe";
  const remota = await leerTareaClickUp(taskId);
  const datos = { ...remota.datos };
  // Si el encargado coincide con un usuario de la app, lo vinculamos
  if (datos.encargado !== undefined) {
    const { data: perfiles } = await admin.from("profiles").select("id, nombre");
    const p = perfiles?.find((x) => x.nombre && datos.encargado && x.nombre.toLowerCase() === datos.encargado.toLowerCase());
    datos.encargado_id = p?.id ?? null;
  }
  await admin.from("tareas").update(datos).eq("id", tarea!.id);
  enDrive();
  return "tarea";
}
