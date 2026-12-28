import { llamar, nombreOpcion, obtenerCampos, paginaDeTareas, tareasDeLista, textoCampo, valorPara, type CampoClickUp } from "@/lib/clickup";

/**
 * Fichas: tareas de una lista de ClickUp que se ven y editan desde la app (el directorio de proveedores).
 * No se guarda copia en la app: se leen de ClickUp y se escriben ahí, así los dos lados siempre dicen lo mismo.
 *
 * Cada valor viaja como texto: el id de la opción en los desplegables, los ids separados por coma en las etiquetas,
 * AAAA-MM-DD en las fechas y "true" o "" en las casillas.
 */
export interface CampoFicha {
  id: string;
  nombre: string;
  tipo: string;
  opciones: { id: string; nombre: string }[];
  /** false: la app lo muestra, pero solo se cambia en ClickUp. */
  editable: boolean;
}
export interface Ficha {
  id: string;
  nombre: string;
  url: string;
  valores: Record<string, string>;
}
/** Lo que decía cuando se abrió para editar y lo que tiene que decir. */
export interface Cambio {
  antes: string;
  ahora: string;
}

type CampoConValor = CampoClickUp & { value?: unknown };
type TareaFicha = { id: string; name: string; url: string; custom_fields?: CampoConValor[] };

const EDITABLES = ["text", "short_text", "text_area", "drop_down", "labels", "date", "number", "currency", "url", "email", "phone", "checkbox"];

export const camposFicha = (campos: CampoClickUp[]): CampoFicha[] =>
  campos.map((c) => ({
    id: c.id,
    nombre: c.name,
    tipo: c.type,
    opciones: (c.type_config?.options ?? []).map((o) => ({ id: o.id, nombre: nombreOpcion(o) })),
    editable: EDITABLES.includes(c.type),
  }));

function valorLeido(c: CampoConValor): string {
  const v = c.value;
  if (v == null || v === "") return "";
  const opciones = c.type_config?.options ?? [];
  switch (c.type) {
    case "drop_down":
      return opciones.find((o) => o.id === v || String(o.orderindex) === String(v))?.id ?? "";
    case "labels":
      return Array.isArray(v) ? opciones.filter((o) => v.includes(o.id)).map((o) => o.id).join(",") : "";
    case "checkbox":
      return String(v) === "true" ? "true" : "";
    case "location":
      return (v as { formatted_address?: string }).formatted_address ?? "";
    case "users":
    case "date":
      return textoCampo(c) ?? "";
    default:
      if (Array.isArray(v)) return v.map((x) => x?.name ?? x?.title ?? "").filter(Boolean).join(", ");
      return typeof v === "object" ? "" : String(v).replace(/\r\n/g, "\n").trim();
  }
}

/** El valor en el formato que pide ClickUp, o null si no es válido para ese campo. */
export function valorAEscribir(campo: CampoClickUp, texto: string): { value: unknown; value_options?: unknown } | null {
  const opciones = campo.type_config?.options ?? [];
  switch (campo.type) {
    case "drop_down":
      return opciones.some((o) => o.id === texto) ? { value: texto } : null;
    case "labels": {
      const ids = texto.split(",");
      return ids.every((id) => opciones.some((o) => o.id === id)) ? { value: ids } : null;
    }
    case "checkbox":
      return { value: texto === "true" };
    case "currency":
      return Number.isFinite(Number(texto)) ? { value: Number(texto) } : null;
    case "url":
      return { value: /^https?:\/\//i.test(texto) ? texto : `https://${texto}` };
    default:
      return valorPara(campo, texto, [], null);
  }
}

const aFicha = (t: TareaFicha): Ficha => ({
  id: t.id,
  nombre: t.name,
  url: t.url,
  valores: Object.fromEntries((t.custom_fields ?? []).map((c) => [c.id, valorLeido(c)])),
});

export interface PaginaFichas {
  /** Solo en la primera página. */
  campos?: CampoFicha[];
  fichas: Ficha[];
  ultima: boolean;
}

/** Una página (hasta 100) de las fichas de una lista. */
export async function leerPaginaFichas(listId: string, pagina: number): Promise<PaginaFichas> {
  const [campos, { tareas, ultima }] = await Promise.all([
    pagina === 0 ? obtenerCampos(listId, AbortSignal.timeout(45_000)) : null,
    paginaDeTareas<TareaFicha>(listId, pagina),
  ]);
  return { campos: campos ? camposFicha(campos) : undefined, fichas: tareas.map(aFicha), ultima };
}

/** Todas las fichas de una lista, con sus campos. */
export async function leerFichas(listId: string): Promise<{ campos: CampoFicha[]; fichas: Ficha[] }> {
  const [campos, tareas] = await Promise.all([obtenerCampos(listId, AbortSignal.timeout(45_000)), tareasDeLista<TareaFicha>(listId)]);
  return { campos: camposFicha(campos), fichas: tareas.map(aFicha) };
}

const leerTarea = (id: string) => llamar<TareaFicha & { list?: { id: string } }>(`/task/${encodeURIComponent(id)}`);

/** Crea una ficha. `problemas` son los campos que no se pudieron cargar. */
export async function crearFicha(listId: string, nombre: string, valores: Record<string, string>) {
  const problemas: string[] = [];
  const custom_fields = (await obtenerCampos(listId)).flatMap((c) => {
    const texto = valores[c.id]?.trim();
    if (!texto || !EDITABLES.includes(c.type)) return [];
    const v = valorAEscribir(c, texto);
    if (!v) problemas.push(c.name);
    return v ? [{ id: c.id, ...v }] : [];
  });
  const t = await llamar<{ id: string; url: string }>(`/list/${listId}/task`, { method: "POST", body: JSON.stringify({ name: nombre, custom_fields }) });
  return { ...t, problemas };
}

export const leerFicha = async (id: string) => aFicha(await leerTarea(id));

/**
 * Escribe en ClickUp solo lo que se cambió. Lo que otra persona modificó allá mientras se editaba no se pisa:
 * vuelve en `cambiados`. `problemas` son los campos que ClickUp no aceptó. Devuelve la ficha como quedó.
 */
export async function actualizarFicha(listId: string, id: string, nombre: Cambio | null, cambios: Record<string, Cambio>) {
  const tarea = await leerTarea(id);
  if (tarea.list?.id !== listId) throw new Error("ese proveedor ya no está en la lista del directorio");
  const actual = aFicha(tarea);
  const cambiados: string[] = [];
  const problemas: string[] = [];

  if (nombre && nombre.ahora !== actual.nombre) {
    if (nombre.antes !== actual.nombre) cambiados.push("Nombre");
    else await llamar(`/task/${tarea.id}`, { method: "PUT", body: JSON.stringify({ name: nombre.ahora }) });
  }
  for (const campo of tarea.custom_fields ?? []) {
    const cambio = cambios[campo.id];
    const hay = actual.valores[campo.id];
    if (!cambio || cambio.ahora === hay || !EDITABLES.includes(campo.type)) continue;
    if (cambio.antes !== hay) {
      cambiados.push(campo.name);
      continue;
    }
    const ruta = `/task/${tarea.id}/field/${campo.id}`;
    const v = cambio.ahora || campo.type === "checkbox" ? valorAEscribir(campo, cambio.ahora) : null;
    try {
      if (v) await llamar(ruta, { method: "POST", body: JSON.stringify(v) });
      else if (!cambio.ahora) await llamar(ruta, { method: "DELETE" });
      else problemas.push(campo.name);
    } catch (e) {
      console.error(`ClickUp no aceptó el campo ${campo.name}`, e);
      problemas.push(campo.name);
    }
  }
  return { ficha: await leerFicha(tarea.id), cambiados, problemas };
}
