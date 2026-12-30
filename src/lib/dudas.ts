import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarCampo, llamar, normalizar, opcionesDe, type CampoClickUp } from "@/lib/clickup";

/** Clave de `ajustes` con el ID de la lista de ClickUp donde van las dudas de los partes semanales. */
export const CLAVE_LISTA_DUDAS = "clickup_lista_dudas";
/** La que se usa mientras no se elija otra en Configuración > ClickUp (tiene que estar suelta dentro de un espacio). */
export const LISTA_POR_DEFECTO = "Tareas Generales";
/** Estado con el que entra la tarea principal. */
const ESTADO_DUDAS = "trabado";

/** ID de la lista por defecto. Buscarla lleva un pedido por espacio: se reutiliza unos minutos. */
let encontrada: { id: string; hasta: number } | null = null;
async function buscarPorDefecto(): Promise<string | null> {
  if (encontrada && encontrada.hasta > Date.now()) return encontrada.id;
  const { teams } = await llamar<{ teams: { id: string }[] }>("/team");
  const espacios = await Promise.all(teams.map((t) => llamar<{ spaces: { id: string }[] }>(`/team/${t.id}/space`)));
  const listas = await Promise.all(
    espacios.flatMap((e) => e.spaces).map((s) => llamar<{ lists: { id: string; name: string }[] }>(`/space/${s.id}/list`)),
  );
  const id = listas.flatMap((l) => l.lists).find((l) => normalizar(l.name) === normalizar(LISTA_POR_DEFECTO))?.id;
  if (!id) return null;
  encontrada = { id, hasta: Date.now() + 10 * 60000 };
  return id;
}

/** ID de la lista elegida en Configuración o, si no hay, de la lista por defecto. Null si la app no la ve. */
export async function listaDudas(supabase: SupabaseClient): Promise<string | null> {
  const { data, error } = await supabase.from("ajustes").select("valor").eq("clave", CLAVE_LISTA_DUDAS).maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.valor as string | null | undefined) || buscarPorDefecto();
}

/** Nombre de la lista y cómo se llama en ella el estado Trabado (null si no lo tiene). */
export async function datosDeLista(id: string) {
  const l = await llamar<{ name: string; statuses?: { status: string }[] }>(`/list/${id}`, { signal: AbortSignal.timeout(10_000) });
  return { nombre: l.name, trabado: l.statuses?.find((s) => normalizar(s.status) === ESTADO_DUDAS)?.status ?? null };
}

/**
 * Opción del desplegable Encargado que corresponde a una persona: la que se llama igual o, si el nombre está incompleto,
 * la única que lo contiene. Con dos parecidas no elige ninguna.
 */
export function opcionEncargado(campos: CampoClickUp[], nombres: (string | null | undefined)[]): string | null {
  const opciones = opcionesDe(buscarCampo(campos, "encargado"));
  const palabras = (s: string) => normalizar(s).split(" ").filter(Boolean);
  for (const nombre of nombres) {
    const buscadas = palabras(nombre ?? "");
    if (!buscadas.length) continue;
    const igual = opciones.find((o) => normalizar(o) === buscadas.join(" "));
    if (igual) return igual;
    const parecidas = opciones.filter((o) => {
      const p = palabras(o);
      return buscadas.every((x) => p.includes(x)) || p.every((x) => buscadas.includes(x));
    });
    if (parecidas.length === 1) return parecidas[0];
  }
  return null;
}
