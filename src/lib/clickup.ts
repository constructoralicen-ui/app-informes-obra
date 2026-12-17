import type { Tarea } from "@/lib/tipos";

const API = "https://api.clickup.com/api/v2";
const PRIORIDAD_CLICKUP = { urgente: 1, alta: 2, normal: 3, baja: 4 } as const;

function token() {
  const t = process.env.CLICKUP_API_TOKEN;
  if (!t) throw new Error("Falta configurar CLICKUP_API_TOKEN");
  return t;
}

async function llamar<T>(ruta: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${ruta}`, {
    ...init,
    headers: { Authorization: token(), ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...init.headers },
  });
  if (!res.ok) throw new Error(`ClickUp respondió ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
}

function fechaMs(fecha: string) {
  // Mediodía de Argentina para evitar corrimientos de día por zona horaria
  return new Date(`${fecha}T12:00:00-03:00`).getTime();
}

/** Normaliza para comparar nombres: sin acentos, sin mayúsculas, sin signos. */
export function normalizar(s: string) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// ---------------- Campos personalizados ----------------

type Opcion = { id: string; name?: string; label?: string; orderindex?: number | string };
export type CampoClickUp = {
  id: string;
  name: string;
  type: string;
  type_config?: { options?: Opcion[] };
};
export type Miembro = { id: number; username: string | null; email: string | null };

/** Qué dato de la app va en cada campo personalizado (por nombre del campo en ClickUp). */
const CLAVES = {
  obra: ["obra"],
  subobra: ["subobra", "sub obra"],
  ubicacion: ["ubicacion"],
  unidad: ["unidad"],
  cantidad: ["cantidad"],
  encargado: ["encargado", "responsable"],
  rubro: ["rubro"],
  descripcion: ["descripcion", "detalle"],
  proveedor: ["proveedor"],
  prioridad: ["prioridad"],
  fecha_limite: ["fecha limite", "vencimiento"],
  fecha_creacion: ["fecha de creacion", "fecha creacion"],
} as const;
type Clave = keyof typeof CLAVES;

export function buscarCampo(campos: CampoClickUp[], clave: Clave) {
  const claves = CLAVES[clave] as readonly string[];
  return (
    campos.find((c) => claves.includes(normalizar(c.name))) ??
    // Tolera emojis o texto extra en el nombre del campo, ej. "RUBRO 🔨"
    campos.find((c) => {
      const n = normalizar(c.name);
      return claves.some((k) => n.startsWith(k + " ") || n.replace(/ /g, "") === k.replace(/ /g, ""));
    })
  );
}

const nombreOpcion = (o: Opcion) => o.name ?? o.label ?? "";

export function opcionesDe(campo: CampoClickUp | undefined) {
  return (campo?.type_config?.options ?? []).map(nombreOpcion).filter(Boolean);
}

export async function obtenerCampos(listId: string) {
  const r = await llamar<{ fields: CampoClickUp[] }>(`/list/${listId}/field`);
  return r.fields;
}

export async function obtenerMiembros(listId: string) {
  const r = await llamar<{ members: Miembro[] }>(`/list/${listId}/member`);
  return r.members;
}

/** Info de la lista que le pasamos a la IA para que elija valores válidos. */
export async function opcionesParaIA(listId: string) {
  const [campos, miembros] = await Promise.all([obtenerCampos(listId), obtenerMiembros(listId).catch(() => [])]);
  const enc = buscarCampo(campos, "encargado");
  return {
    rubros: opcionesDe(buscarCampo(campos, "rubro")),
    proveedores: opcionesDe(buscarCampo(campos, "proveedor")),
    unidades: opcionesDe(buscarCampo(campos, "unidad")),
    subobras: opcionesDe(buscarCampo(campos, "subobra")),
    encargados:
      enc?.type === "users"
        ? miembros.map((m) => m.username ?? m.email ?? "").filter(Boolean)
        : opcionesDe(enc),
  };
}

function buscarOpcion(campo: CampoClickUp, texto: string) {
  const n = normalizar(texto);
  const ops = campo.type_config?.options ?? [];
  return (
    ops.find((o) => normalizar(nombreOpcion(o)) === n) ??
    ops.find((o) => normalizar(nombreOpcion(o)).includes(n) || n.includes(normalizar(nombreOpcion(o))))
  );
}

function buscarMiembro(miembros: Miembro[], texto: string) {
  const n = normalizar(texto);
  return (
    miembros.find((m) => normalizar(m.username ?? "") === n || normalizar(m.email ?? "") === n) ??
    miembros.find((m) => m.username && (normalizar(m.username).includes(n) || n.includes(normalizar(m.username))))
  );
}

/** Convierte un valor de la app al formato que espera ClickUp según el tipo del campo. */
function valorPara(
  campo: CampoClickUp,
  texto: string,
  miembros: Miembro[],
  usuarioClickUpId: string | null,
): { value: unknown; value_options?: unknown } | null {
  if (!texto && !usuarioClickUpId) return null;
  switch (campo.type) {
    case "text":
    case "short_text":
    case "text_area":
    case "url":
    case "email":
      return { value: texto };
    case "drop_down": {
      const o = buscarOpcion(campo, texto);
      return o ? { value: o.id } : null;
    }
    case "labels": {
      const o = buscarOpcion(campo, texto);
      return o ? { value: [o.id] } : null;
    }
    case "users": {
      const id = usuarioClickUpId ? Number(usuarioClickUpId) : buscarMiembro(miembros, texto)?.id;
      return id ? { value: { add: [id], rem: [] } } : null;
    }
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(texto) ? { value: fechaMs(texto), value_options: { time: false } } : null;
    case "number": {
      const n = Number(texto);
      return Number.isFinite(n) ? { value: n } : null;
    }
    default:
      return null;
  }
}

// ---------------- Crear tarea ----------------

export type ContextoLista = { campos: CampoClickUp[]; miembros: Miembro[] };

export async function contextoLista(listId: string): Promise<ContextoLista> {
  const [campos, miembros] = await Promise.all([obtenerCampos(listId), obtenerMiembros(listId).catch(() => [])]);
  return { campos, miembros };
}

/**
 * Crea una tarea en la lista de ClickUp de la obra, completa los campos personalizados
 * que encuentre por nombre (OBRA, ENCARGADO, RUBRO, DESCRIPCION, PROVEEDOR, ...)
 * y devuelve id, url y los avisos de campos que no se pudieron completar.
 */
export async function crearTareaClickUp(
  listId: string,
  tarea: Tarea,
  extra: { obra: string; encargadoClickUpId: string | null; contexto: ContextoLista; parent?: string | null },
) {
  const { campos, miembros } = extra.contexto;
  const valores: Record<Clave, string> = {
    obra: extra.obra,
    subobra: tarea.subobra ?? "",
    ubicacion: tarea.ubicacion ?? "",
    unidad: tarea.unidad ?? "",
    cantidad: tarea.cantidad != null ? String(tarea.cantidad) : "",
    encargado: tarea.encargado ?? "",
    rubro: tarea.rubro ?? "",
    descripcion: tarea.descripcion ?? "",
    proveedor: tarea.proveedor ?? "",
    prioridad: tarea.prioridad,
    fecha_limite: tarea.fecha_limite ?? "",
    fecha_creacion: tarea.fecha_creacion,
  };

  const custom_fields: { id: string; value: unknown; value_options?: unknown }[] = [];
  const usuarios: { campoId: string; value: unknown }[] = [];
  const avisos: string[] = [];
  for (const clave of Object.keys(CLAVES) as Clave[]) {
    const campo = buscarCampo(campos, clave);
    if (!campo) continue;
    const v = valorPara(campo, valores[clave], miembros, clave === "encargado" ? extra.encargadoClickUpId : null);
    if (v) {
      // Los campos de personas se cargan después de crear la tarea (formato add/rem)
      if (campo.type === "users") usuarios.push({ campoId: campo.id, value: v.value });
      else custom_fields.push({ id: campo.id, ...v });
    } else if (valores[clave] && !["text", "short_text", "text_area", "drop_down", "labels", "users", "date", "number", "url", "email"].includes(campo.type)) {
      avisos.push(`"${campo.name}": tipo de campo "${campo.type}" no soportado`);
    } else if (valores[clave]) {
      avisos.push(`"${campo.name}": no hay una opción que coincida con "${valores[clave]}"`);
    }
  }

  // Los datos van en los campos personalizados; en la descripción queda solo el detalle
  const descripcion = tarea.descripcion ?? "";

  const body: Record<string, unknown> = {
    name: tarea.titulo,
    description: descripcion,
    priority: PRIORIDAD_CLICKUP[tarea.prioridad],
    start_date: fechaMs(tarea.fecha_creacion),
    custom_fields,
  };
  if (tarea.fecha_limite) body.due_date = fechaMs(tarea.fecha_limite);
  if (extra.encargadoClickUpId) body.assignees = [Number(extra.encargadoClickUpId)];
  if (extra.parent) body.parent = extra.parent; // subtarea de la tarea del informe

  const data = await llamar<{ id: string; url: string }>(`/list/${listId}/task`, {
    method: "POST",
    body: JSON.stringify(body),
  });

  for (const u of usuarios) {
    await llamar(`/task/${data.id}/field/${u.campoId}`, { method: "POST", body: JSON.stringify({ value: u.value }) }).catch(
      (e) => avisos.push(`Encargado: ${e instanceof Error ? e.message : "error"}`),
    );
  }
  return { id: data.id, url: data.url, avisos };
}

/**
 * Crea la tarea "madre" del informe (con el nombre del informe), que agrupa
 * las tareas como subtareas. Completa OBRA y, si todas coinciden, SUBOBRA.
 */
export async function crearTareaInforme(
  listId: string,
  datos: { titulo: string; descripcion: string; obra: string; subobra: string | null; fecha: string },
  contexto: ContextoLista,
) {
  const custom_fields: { id: string; value: unknown; value_options?: unknown }[] = [];
  for (const [clave, texto] of [
    ["obra", datos.obra],
    ["subobra", datos.subobra ?? ""],
    ["fecha_creacion", datos.fecha],
  ] as [Clave, string][]) {
    const campo = buscarCampo(contexto.campos, clave);
    const v = campo && texto ? valorPara(campo, texto, contexto.miembros, null) : null;
    if (campo && v && campo.type !== "users") custom_fields.push({ id: campo.id, ...v });
  }
  return llamar<{ id: string; url: string }>(`/list/${listId}/task`, {
    method: "POST",
    body: JSON.stringify({
      name: datos.titulo,
      description: datos.descripcion,
      start_date: fechaMs(datos.fecha),
      custom_fields,
    }),
  });
}

/** Adjunta un archivo (por ejemplo una foto del informe) a una tarea de ClickUp. */
export async function adjuntarArchivo(taskId: string, archivo: Blob, nombre: string) {
  const form = new FormData();
  form.append("attachment", archivo, nombre);
  await llamar(`/task/${taskId}/attachment`, { method: "POST", body: form });
}
