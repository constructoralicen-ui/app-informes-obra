import type { Tarea } from "@/lib/tipos";

const PRIORIDAD_CLICKUP = { urgente: 1, alta: 2, normal: 3, baja: 4 } as const;

function fechaMs(fecha: string) {
  // Mediodía local para evitar corrimientos de día por zona horaria
  return new Date(`${fecha}T12:00:00-03:00`).getTime();
}

/** Crea una tarea en la lista de ClickUp de la obra. Devuelve id y url. */
export async function crearTareaClickUp(
  listId: string,
  tarea: Tarea,
  extra: { obra: string; encargadoClickUpId: string | null },
) {
  const token = process.env.CLICKUP_API_TOKEN;
  if (!token) throw new Error("Falta configurar CLICKUP_API_TOKEN");

  const descripcion = [
    tarea.descripcion ?? "",
    "",
    `OBRA: ${extra.obra}`,
    `RUBRO: ${tarea.rubro || "-"}`,
    `PROVEEDOR: ${tarea.proveedor || "-"}`,
    `ENCARGADO: ${tarea.encargado || "-"}`,
    `PRIORIDAD: ${tarea.prioridad}`,
    `FECHA DE CREACIÓN: ${tarea.fecha_creacion}`,
    `FECHA LÍMITE: ${tarea.fecha_limite || "-"}`,
  ].join("\n");

  const tags = [tarea.rubro, tarea.proveedor]
    .filter((t): t is string => !!t && t.trim() !== "")
    .map((t) => t.toLowerCase());

  const body: Record<string, unknown> = {
    name: tarea.titulo,
    description: descripcion,
    priority: PRIORIDAD_CLICKUP[tarea.prioridad],
    start_date: fechaMs(tarea.fecha_creacion),
    tags,
  };
  if (tarea.fecha_limite) body.due_date = fechaMs(tarea.fecha_limite);
  if (extra.encargadoClickUpId) body.assignees = [Number(extra.encargadoClickUpId)];

  const res = await fetch(`https://api.clickup.com/api/v2/list/${listId}/task`, {
    method: "POST",
    headers: { Authorization: token, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`ClickUp respondió ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as { id: string; url: string };
  return { id: data.id, url: data.url };
}
