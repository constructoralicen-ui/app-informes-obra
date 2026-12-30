import type { Prioridad, Tarea } from "@/lib/tipos";

const API = "https://api.clickup.com/api/v2";
const PRIORIDAD_CLICKUP = { urgente: 1, alta: 2, normal: 3, baja: 4 } as const;

function token() {
  const t = process.env.CLICKUP_API_TOKEN;
  if (!t) throw new Error("Falta configurar CLICKUP_API_TOKEN");
  return t;
}

/** Respuesta de error de ClickUp. */
export class ErrorClickUp extends Error {
  constructor(readonly estado: number, detalle: string, private readonly libera: number | null) {
    super(`ClickUp respondió ${estado}: ${detalle}`);
  }
  /** ClickUp acepta una cantidad de pedidos por minuto: segundos hasta que vuelve a aceptar. Null si el error es otro. */
  get espera() {
    if (this.estado !== 429) return null;
    const falta = this.libera ? Math.ceil(this.libera - Date.now() / 1000) + 1 : 60;
    return Math.min(65, Math.max(2, falta));
  }
}

/** Llamada a la API de ClickUp. Tira error si no responde bien. */
export async function llamar<T>(ruta: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${ruta}`, {
    ...init,
    headers: { Authorization: token(), ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }), ...init.headers },
  });
  if (!res.ok) throw new ErrorClickUp(res.status, await res.text(), Number(res.headers.get("x-ratelimit-reset")) || null);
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

export type OpcionClickUp = { id: string; name?: string; label?: string; orderindex?: number | string };
export type CampoClickUp = {
  id: string;
  name: string;
  type: string;
  type_config?: { options?: OpcionClickUp[] };
};
export type Miembro = { id: number; username: string | null; email: string | null };

/** Qué dato de la app va en cada campo personalizado (por nombre del campo en ClickUp). */
const CLAVES = {
  obra: ["obra"],
  subobra: ["subobra", "sub obra"],
  ubicacion: ["ubicacion"],
  unidad: ["unidad", "unidades"],
  cantidad: ["cantidad", "cantidades"],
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

export const nombreOpcion = (o: OpcionClickUp) => o.name ?? o.label ?? "";

export function opcionesDe(campo: CampoClickUp | undefined) {
  return (campo?.type_config?.options ?? []).map(nombreOpcion).filter(Boolean);
}

export async function obtenerCampos(listId: string, signal?: AbortSignal) {
  const r = await llamar<{ fields: CampoClickUp[] }>(`/list/${listId}/field`, { signal });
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
export function valorPara(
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
    case "phone": {
      const t = telefono(texto);
      return t ? { value: t } : null;
    }
    default:
      return null;
  }
}

/** ClickUp pide el teléfono con código de país: "11 5555-1234" → "+541155551234". */
function telefono(texto: string) {
  const n = texto.replace(/\D/g, "").replace(/^00/, "").replace(/^0/, "");
  if (n.length < 8) return null;
  return texto.trim().startsWith("+") || (n.startsWith("54") && n.length > 10) ? `+${n}` : `+54${n}`;
}

// ---------------- Crear tarea ----------------

export type ContextoLista = { campos: CampoClickUp[]; miembros: Miembro[] };

export async function contextoLista(listId: string): Promise<ContextoLista> {
  const [campos, miembros] = await Promise.all([obtenerCampos(listId), obtenerMiembros(listId).catch(() => [])]);
  return { campos, miembros };
}

export type ValorCampo = { id: string; value: unknown; value_options?: unknown };

type ValoresCampos = {
  custom_fields: { id: string; value: unknown; value_options?: unknown }[];
  usuarios: { campoId: string; value: unknown }[];
  vacios: string[]; // campos que existen en la lista pero quedaron sin valor
  avisos: string[];
};

/** Arma los valores de los campos personalizados de una tarea según los campos de la lista. */
function valoresCampos(
  tarea: Tarea,
  extra: { obra: string; encargadoClickUpId: string | null; contexto: ContextoLista },
): ValoresCampos {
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
  const r: ValoresCampos = { custom_fields: [], usuarios: [], vacios: [], avisos: [] };
  for (const clave of Object.keys(CLAVES) as Clave[]) {
    const campo = buscarCampo(campos, clave);
    if (!campo) continue;
    const v = valorPara(campo, valores[clave], miembros, clave === "encargado" ? extra.encargadoClickUpId : null);
    if (v) {
      // Los campos de personas se cargan aparte (formato add/rem)
      if (campo.type === "users") r.usuarios.push({ campoId: campo.id, value: v.value });
      else r.custom_fields.push({ id: campo.id, ...v });
    } else if (!valores[clave]) {
      r.vacios.push(campo.id);
    } else if (!TIPOS_SOPORTADOS.includes(campo.type)) {
      r.avisos.push(`"${campo.name}": tipo de campo "${campo.type}" no soportado`);
    } else {
      r.avisos.push(`"${campo.name}": no hay una opción que coincida con "${valores[clave]}"`);
    }
  }
  return r;
}

const TIPOS_SOPORTADOS = ["text", "short_text", "text_area", "drop_down", "labels", "users", "date", "number", "url", "email", "phone"];

/**
 * Crea una tarea en la lista de ClickUp de la obra, completa los campos personalizados
 * que encuentre por nombre (OBRA, ENCARGADO, RUBRO, DESCRIPCION, PROVEEDOR, ...)
 * y devuelve id, url y los avisos de campos que no se pudieron completar.
 */
export async function crearTareaClickUp(
  listId: string,
  tarea: Tarea,
  extra: {
    obra: string;
    encargadoClickUpId: string | null;
    contexto: ContextoLista;
    parent?: string | null;
    /** Tipo de tarea del Workspace (custom_item_id); sin esto es una tarea común. */
    tipoId?: number | null;
    /** Campos que no salen de los datos de la tarea. */
    camposExtra?: { id: string; value: unknown }[];
  },
) {
  const { custom_fields, usuarios, avisos } = valoresCampos(tarea, extra);
  custom_fields.push(...(extra.camposExtra ?? []));

  const body: Record<string, unknown> = {
    name: tarea.titulo,
    // Los datos van en los campos personalizados; en la descripción queda solo el detalle
    description: tarea.descripcion ?? "",
    priority: PRIORIDAD_CLICKUP[tarea.prioridad],
    start_date: fechaMs(tarea.fecha_creacion),
    custom_fields,
  };
  if (tarea.fecha_limite) body.due_date = fechaMs(tarea.fecha_limite);
  if (extra.encargadoClickUpId) body.assignees = [Number(extra.encargadoClickUpId)];
  if (extra.parent) body.parent = extra.parent; // subtarea de la tarea del informe
  if (extra.tipoId != null) body.custom_item_id = extra.tipoId;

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

/** Actualiza en ClickUp una tarea ya enviada con los datos editados en la app. */
export async function actualizarTareaClickUp(
  taskId: string,
  tarea: Tarea,
  extra: { obra: string; encargadoClickUpId: string | null; contexto: ContextoLista },
) {
  const { custom_fields, usuarios, vacios, avisos } = valoresCampos(tarea, extra);
  await llamar(`/task/${taskId}`, {
    method: "PUT",
    body: JSON.stringify({
      name: tarea.titulo,
      description: tarea.descripcion ?? "",
      priority: PRIORIDAD_CLICKUP[tarea.prioridad],
      due_date: tarea.fecha_limite ? fechaMs(tarea.fecha_limite) : null,
    }),
  });
  const err = (nombre: string) => (e: unknown) => avisos.push(`${nombre}: ${e instanceof Error ? e.message : "error"}`);
  for (const c of custom_fields) {
    await llamar(`/task/${taskId}/field/${c.id}`, {
      method: "POST",
      body: JSON.stringify({ value: c.value, ...(c.value_options ? { value_options: c.value_options } : {}) }),
    }).catch(err("Campo"));
  }
  for (const u of usuarios) {
    await llamar(`/task/${taskId}/field/${u.campoId}`, { method: "POST", body: JSON.stringify({ value: u.value }) }).catch(
      err("Encargado"),
    );
  }
  for (const id of vacios) {
    await llamar(`/task/${taskId}/field/${id}`, { method: "DELETE" }).catch(() => {});
  }
  return { avisos };
}

/**
 * Actualiza una tarea ya enviada sin tocar lo que se haya cargado en ClickUp: solo nombre, descripción y los
 * campos que tienen valor en la app. No borra campos ni cambia encargado, prioridad o fechas.
 */
export async function completarTareaClickUp(taskId: string, tarea: Tarea, extra: { obra: string; contexto: ContextoLista; camposExtra?: { id: string; value: unknown }[] }) {
  const { campos } = extra.contexto;
  const propios = (["obra", "subobra", "rubro", "unidad", "cantidad"] as Clave[]).map((k) => buscarCampo(campos, k)).filter((c): c is CampoClickUp => !!c);
  const { custom_fields, avisos } = valoresCampos(tarea, { obra: extra.obra, encargadoClickUpId: null, contexto: { campos: propios, miembros: [] } });
  await llamar(`/task/${taskId}`, { method: "PUT", body: JSON.stringify({ name: tarea.titulo, description: tarea.descripcion ?? "" }) });
  for (const c of [...custom_fields, ...(extra.camposExtra ?? [])])
    await llamar(`/task/${taskId}/field/${c.id}`, { method: "POST", body: JSON.stringify({ value: c.value }) }).catch((e) =>
      avisos.push(`Campo: ${e instanceof Error ? e.message : "error"}`),
    );
  return { avisos };
}

/**
 * Corrige en ClickUp solo lo que cambió en la app: el nombre, de qué tarea depende y los campos de `claves`.
 * No toca la descripción ni nada de lo que se haya cargado allá. Si algo falla, tira error.
 */
export async function corregirTareaClickUp(
  taskId: string,
  cambios: { name?: string; parent?: string },
  tarea: Tarea,
  claves: ("obra" | "subobra" | "rubro" | "ubicacion" | "unidad" | "cantidad")[],
  extra: { obra: string; contexto: ContextoLista },
) {
  if (Object.keys(cambios).length) await llamar(`/task/${taskId}`, { method: "PUT", body: JSON.stringify(cambios) });
  const propios = claves.map((k) => buscarCampo(extra.contexto.campos, k)).filter((c): c is CampoClickUp => !!c);
  const { custom_fields, vacios, avisos } = valoresCampos(tarea, { obra: extra.obra, encargadoClickUpId: null, contexto: { campos: propios, miembros: [] } });
  for (const c of custom_fields) await cargarCampo(taskId, c);
  for (const id of vacios) await llamar(`/task/${taskId}/field/${id}`, { method: "DELETE" });
  return { avisos };
}

/** Carga un campo personalizado en una tarea que ya existe. */
export async function cargarCampo(taskId: string, { id, ...valor }: ValorCampo) {
  await llamar(`/task/${taskId}/field/${id}`, { method: "POST", body: JSON.stringify(valor) });
}

/** Cambia el nombre de la tarea del informe en ClickUp. */
export async function renombrarTareaClickUp(taskId: string, nombre: string) {
  await llamar(`/task/${taskId}`, { method: "PUT", body: JSON.stringify({ name: nombre }) });
}

// ---------------- De ClickUp a la app ----------------

type TareaRemota = {
  id: string;
  name: string;
  description?: string | null;
  text_content?: string | null;
  priority?: { id?: string; priority?: string } | null;
  due_date?: string | null;
  custom_fields?: (CampoClickUp & { value?: unknown })[];
};

const PRIORIDAD_APP: Record<string, Tarea["prioridad"]> = {
  "1": "urgente", urgent: "urgente",
  "2": "alta", high: "alta",
  "3": "normal", normal: "normal",
  "4": "baja", low: "baja",
};

function fechaDesdeMs(ms: string | number | null | undefined) {
  if (ms == null || ms === "") return null;
  return new Date(Number(ms)).toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
}

/** Valor legible de un campo personalizado tal como viene de ClickUp. */
export function textoCampo(c: CampoClickUp & { value?: unknown }): string | null {
  const v = c.value;
  if (v == null || v === "") return null;
  const ops = c.type_config?.options ?? [];
  switch (c.type) {
    case "drop_down": {
      const o = ops.find((x) => String(x.orderindex) === String(v) || x.id === v);
      return o ? nombreOpcion(o) : null;
    }
    case "labels": {
      const ids = Array.isArray(v) ? (v as string[]) : [];
      return ids.map((id) => ops.find((x) => x.id === id)).filter(Boolean).map((o) => nombreOpcion(o!)).join(", ") || null;
    }
    case "users": {
      const us = Array.isArray(v) ? (v as { username?: string; email?: string }[]) : [];
      return us.map((u) => u.username ?? u.email ?? "").filter(Boolean).join(", ") || null;
    }
    case "date":
      return fechaDesdeMs(v as string);
    default:
      return String(v);
  }
}

/** Lee una tarea de ClickUp y la convierte en los datos de la app. */
export async function leerTareaClickUp(taskId: string) {
  const t = await llamar<TareaRemota>(`/task/${taskId}`);
  const campos = t.custom_fields ?? [];
  const valor = (clave: Clave) => {
    const c = buscarCampo(campos, clave) as (CampoClickUp & { value?: unknown }) | undefined;
    return c ? { existe: true, texto: textoCampo(c) } : { existe: false, texto: null };
  };
  const datos: Partial<Tarea> = {
    titulo: t.name,
    descripcion: (t.text_content ?? t.description ?? "").trim() || null,
    fecha_limite: fechaDesdeMs(t.due_date),
  };
  const prio = t.priority?.id ?? t.priority?.priority;
  if (prio && PRIORIDAD_APP[prio]) datos.prioridad = PRIORIDAD_APP[prio];
  for (const [clave, campo] of [
    ["subobra", "subobra"],
    ["ubicacion", "ubicacion"],
    ["unidad", "unidad"],
    ["encargado", "encargado"],
    ["rubro", "rubro"],
    ["proveedor", "proveedor"],
  ] as [Clave, "subobra" | "ubicacion" | "unidad" | "encargado" | "rubro" | "proveedor"][]) {
    const v = valor(clave);
    if (v.existe) datos[campo] = v.texto;
  }
  const cant = valor("cantidad");
  if (cant.existe) datos.cantidad = cant.texto != null && Number.isFinite(Number(cant.texto)) ? Number(cant.texto) : null;
  return { nombre: t.name, datos };
}

// ---------------- Webhooks (avisos de ClickUp a la app) ----------------

export type WebhookGuardado = { team: string; id: string; secret: string };

/** Registra webhooks en cada espacio de trabajo de ClickUp para que avise a la app de cambios en tareas. */
export async function registrarWebhooks(endpoint: string, anteriores: WebhookGuardado[]) {
  for (const w of anteriores) await llamar(`/webhook/${w.id}`, { method: "DELETE" }).catch(() => {});
  const { teams } = await llamar<{ teams: { id: string; name: string }[] }>(`/team`);
  const nuevos: WebhookGuardado[] = [];
  for (const t of teams) {
    const r = await llamar<{ id: string; webhook: { id: string; secret: string } }>(`/team/${t.id}/webhook`, {
      method: "POST",
      body: JSON.stringify({
        endpoint,
        events: ["taskUpdated", "taskPriorityUpdated", "taskDueDateUpdated", "taskDeleted"],
      }),
    });
    nuevos.push({ team: t.id, id: r.webhook?.id ?? r.id, secret: r.webhook.secret });
  }
  return nuevos;
}

/**
 * Crea la tarea "madre" del informe (con el nombre del informe), que agrupa
 * las tareas como subtareas. Completa OBRA y, si todas coinciden, SUBOBRA.
 */
export async function crearTareaInforme(
  listId: string,
  datos: { titulo: string; descripcion: string; obra: string; subobra: string | null; fecha: string; parent?: string | null; prioridad?: Prioridad | null; tipoId?: number | null; camposExtra?: ValorCampo[] },
  contexto: ContextoLista,
) {
  const custom_fields: ValorCampo[] = [...(datos.camposExtra ?? [])];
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
      ...(datos.parent ? { parent: datos.parent } : {}),
      ...(datos.prioridad ? { priority: PRIORIDAD_CLICKUP[datos.prioridad] } : {}),
      ...(datos.tipoId != null ? { custom_item_id: datos.tipoId } : {}),
    }),
  });
}

/** Adjunta un archivo (por ejemplo una foto del informe) a una tarea de ClickUp. */
export async function adjuntarArchivo(taskId: string, archivo: Blob, nombre: string) {
  const form = new FormData();
  form.append("attachment", archivo, nombre);
  await llamar(`/task/${taskId}/attachment`, { method: "POST", body: form });
}

// ---------------- Tipo de tarea (Nota de reunión, Presupuesto) ----------------

const TIPOS_TAREA = { nota: /nota de reunion|meeting note/, presupuesto: /^presupuestos?\b/ } as const;
const tiposBuscados = new Map<keyof typeof TIPOS_TAREA, Promise<number | null>>();

/** ID de un tipo de tarea del Workspace, o null si no existe. */
function idTipoDeTarea(tipo: keyof typeof TIPOS_TAREA): Promise<number | null> {
  const guardado = tiposBuscados.get(tipo);
  if (guardado) return guardado;
  const buscado = (async () => {
    const { teams } = await llamar<{ teams: { id: string }[] }>(`/team`);
    for (const t of teams) {
      const { custom_items } = await llamar<{ custom_items: { id: number; name: string }[] }>(`/team/${t.id}/custom_item`);
      const encontrado = custom_items.find((c) => TIPOS_TAREA[tipo].test(normalizar(c.name)));
      if (encontrado) return encontrado.id;
    }
    return null;
  })();
  tiposBuscados.set(tipo, buscado);
  // Si falló o no existe, se vuelve a buscar la próxima vez (el tipo se puede crear en cualquier momento)
  buscado.then((id) => id == null && tiposBuscados.delete(tipo), () => tiposBuscados.delete(tipo));
  return buscado;
}

/** ID del tipo de tarea "Nota de reunión" (Meeting Note) del Workspace, o null si no existe. */
export const idNotaDeReunion = () => idTipoDeTarea("nota");
/** ID del tipo de tarea "Presupuesto" del Workspace, o null si no existe. */
export const idPresupuesto = () => idTipoDeTarea("presupuesto");

/** Cambia el tipo de una tarea a "Nota de reunión". Devuelve false si el Workspace no tiene ese tipo. */
export async function marcarNotaDeReunion(taskId: string) {
  const id = await idNotaDeReunion();
  if (id == null) return false;
  await llamar(`/task/${taskId}`, { method: "PUT", body: JSON.stringify({ custom_item_id: id }) });
  return true;
}

// ---------------- Vincular una obra con su lista ----------------

/** ID de la lista a partir de lo que se pegó: el número solo o el enlace de ClickUp (.../v/li/901234567). */
export function idDeLista(texto: string): string | null {
  const t = texto.trim();
  if (/^\d+$/.test(t)) return t;
  return t.match(/\/li\/(\d+)/)?.[1] ?? t.match(/\/v\/l\/6-(\d+)-/)?.[1] ?? null;
}

/** Nombre de la lista, o null si no existe o el token de la app no la ve. */
export async function nombreLista(listId: string): Promise<string | null> {
  const res = await fetch(`${API}/list/${listId}`, { headers: { Authorization: token() }, signal: AbortSignal.timeout(8000) });
  // ClickUp responde 401 tanto si la lista es de otro espacio como si no existe
  if ([400, 401, 403, 404].includes(res.status)) return null;
  if (!res.ok) throw new Error(`ClickUp respondió ${res.status}`);
  return ((await res.json()) as { name: string }).name;
}

// ---------------- Presupuesto y pago de la comparativa ----------------

/** Campos que hay que completar al enviar una comparativa, por su nombre en ClickUp. */
export const CAMPOS_ENVIO = ["Presupuesto", "Pago"] as const;

/** El campo que se llama así o, si no hay, uno que empiece igual ("PAGO 💰", "Pagos", "Presupuesto estado"). */
export function campoLlamado(campos: CampoClickUp[], nombre: string) {
  const n = normalizar(nombre);
  const empieza = (texto: string) => texto.startsWith(`${n} `) || texto === `${n}s` || texto.startsWith(`${n}s `);
  return campos.find((c) => normalizar(c.name) === n) ?? campos.find((c) => empieza(normalizar(c.name)));
}

// ---------------- Contratistas y directorio de proveedores ----------------

/** Desplegable de contratistas de la lista de una obra: el campo CONTRATISTA o, si no hay, el de PROVEEDOR. */
export function campoContratista(campos: CampoClickUp[]) {
  const desplegables = campos.filter((c) => c.type === "drop_down" || c.type === "labels");
  return desplegables.find((c) => /^contratistas?\b/.test(normalizar(c.name))) ?? buscarCampo(desplegables, "proveedor");
}

/** Valor del desplegable para una opción con ese nombre exacto, o null si no está entre las opciones. */
export function opcionExacta(campo: CampoClickUp, nombre: string): { id: string; value: unknown } | null {
  const o = campo.type_config?.options?.find((x) => normalizar(nombreOpcion(x)) === normalizar(nombre));
  return o ? { id: campo.id, value: campo.type === "labels" ? [o.id] : o.id } : null;
}

/** Una página (hasta 100) de las tareas de una lista, también las cerradas. */
export async function paginaDeTareas<T extends { name: string }>(listId: string, pagina: number): Promise<{ tareas: T[]; ultima: boolean }> {
  const r = await llamar<{ tasks: T[]; last_page?: boolean }>(
    `/list/${listId}/task?page=${pagina}&include_closed=true&subtasks=true`,
    { signal: AbortSignal.timeout(45_000) },
  );
  return { tareas: r.tasks, ultima: !r.tasks.length || (r.last_page ?? r.tasks.length < 100) };
}

/** Todas las tareas de una lista. Pide varias páginas a la vez: de a una, una lista larga tarda minutos. */
export async function tareasDeLista<T extends { name: string }>(listId: string): Promise<T[]> {
  const A_LA_VEZ = 5;
  const primera = await paginaDeTareas<T>(listId, 0);
  const tareas = primera.tareas;
  for (let desde = 1, fin = primera.ultima; !fin && desde < 100; desde += A_LA_VEZ) {
    const paginas = await Promise.all(Array.from({ length: A_LA_VEZ }, (_, i) => paginaDeTareas<T>(listId, desde + i)));
    tareas.push(...paginas.flatMap((p) => p.tareas));
    fin = paginas.some((p) => p.ultima);
  }
  return tareas;
}

export const nombresDeTareas = async (listId: string) => (await tareasDeLista(listId)).map((t) => t.name);

// ---------------- Listas de obra ----------------

export type ListaClickUp = { id: string; nombre: string; carpeta: string | null };
type CarpetaRemota = { id: string; name: string; lists?: ({ id: string; name: string } | string)[] };

/** Todas las listas de los espacios donde está, dentro de una carpeta, alguna de las listas indicadas. */
export async function listasConCarpeta(conocidas: string[]): Promise<ListaClickUp[]> {
  const pedir = <T,>(ruta: string) => llamar<T>(ruta, { signal: AbortSignal.timeout(15_000) });
  const { teams } = await pedir<{ teams: { id: string }[] }>("/team");
  const espacios = (await Promise.all(teams.map((t) => pedir<{ spaces: { id: string }[] }>(`/team/${t.id}/space?archived=false`)))).flatMap((r) => r.spaces);
  const porEspacio = await Promise.all(
    espacios.map(async ({ id }) => {
      // Las subcarpetas vienen en la misma respuesta, al mismo nivel que las demás
      const { folders } = await pedir<{ folders: CarpetaRemota[] }>(`/space/${id}/folder?archived=false`);
      const listas = (
        await Promise.all(
          folders.map(async (c) => {
            const propias = c.lists?.length && c.lists.every((l) => typeof l === "object")
              ? (c.lists as { id: string; name: string }[])
              : (await pedir<{ lists: { id: string; name: string }[] }>(`/folder/${c.id}/list?archived=false`)).lists;
            return propias.map((l) => ({ id: l.id, nombre: l.name.trim(), carpeta: c.name as string | null }));
          }),
        )
      ).flat();
      if (!listas.some((l) => conocidas.includes(l.id))) return [];
      const sueltas = await pedir<{ lists: { id: string; name: string }[] }>(`/space/${id}/list?archived=false`);
      return [...listas, ...sueltas.lists.map((l) => ({ id: l.id, nombre: l.name.trim(), carpeta: null }))];
    }),
  );
  return [...new Map(porEspacio.flat().map((l) => [l.id, l])).values()];
}

// ---------------- Dudas de los partes semanales ----------------

/** Lista donde van las dudas, por su nombre en ClickUp (suelta dentro de un espacio). La eligió Licen el 30/12/2026. */
const LISTA_DUDAS = "Tareas Generales";

/** ID de la lista para las dudas de los partes, o null si no existe o la app no la ve. */
export async function listaDudas(): Promise<string | null> {
  const { teams } = await llamar<{ teams: { id: string }[] }>(`/team`);
  const espacios = await Promise.all(teams.map((t) => llamar<{ spaces: { id: string }[] }>(`/team/${t.id}/space`)));
  const listas = await Promise.all(
    espacios.flatMap((e) => e.spaces).map((s) => llamar<{ lists: { id: string; name: string }[] }>(`/space/${s.id}/list`)),
  );
  return listas.flatMap((l) => l.lists).find((l) => normalizar(l.name) === normalizar(LISTA_DUDAS))?.id ?? null;
}
