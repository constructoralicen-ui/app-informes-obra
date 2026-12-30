import type { SupabaseClient } from "@supabase/supabase-js";
import { buscarCampo, listasConCarpeta, normalizar, obtenerCampos, opcionesDe, type ListaClickUp } from "@/lib/clickup";
import { opcionUnica } from "@/lib/presupuestos/parecidas";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Obras que están en ClickUp y no en la app: listas sin vincular de los espacios donde ya hay obras vinculadas, y
 * opciones del desplegable Obra. Lo leído se guarda en ajustes, para contarlas en el menú sin esperar a ClickUp.
 */
const LEIDO = "obras_clickup";
const IGNORADAS = "obras_clickup_ignoradas";

interface Leido {
  at: number;
  listas: ListaClickUp[];
  /** Opciones del desplegable Obra. */
  opciones: string[];
  error?: string;
}
type ObraApp = { id: string; nombre: string; activa: boolean; clickup_list_id: string | null };

export interface ObraNueva {
  /** Para ignorarla: "lista:ID" u "opcion:NOMBRE". */
  clave: string;
  /** Lista de ClickUp, o null si solo está en el desplegable Obra. */
  lista: ListaClickUp | null;
  /** Nombre propuesto: el de la lista. */
  nombre: string;
  /** Obra de la app, sin lista, que parece ser la misma. */
  parecida: string | null;
  /** Opción del desplegable Obra que parece corresponderle. */
  opcion: string | null;
}

/** Una obra de la app con su lista y con la opción del desplegable Obra que se carga en sus tareas. */
export interface ObraAsociada {
  id: string;
  nombre: string;
  activa: boolean;
  lista: string | null;
  nombreLista: string | null;
  opcion: string | null;
  /** false: la opción es una sugerencia, falta que la confirmen. */
  confirmada: boolean;
  /** Otra obra que sale con la misma opción. */
  comparte: string | null;
}

/** Como opcionUnica, pero "P464" y "464" son el mismo lote, y "Marquez" y "Marqués" la misma palabra. */
function unica(nombre: string, opciones: string[]) {
  const limpio = (s: string) => s.replace(/\bp(?=\d)/gi, "").replace(/z/gi, "s");
  const i = opciones.map(limpio).indexOf(opcionUnica(limpio(nombre), opciones.map(limpio)) ?? "");
  return i < 0 ? null : opciones[i];
}

/** Listas y opciones que no se reconocen por el nombre, o se reconocerían mal. Las confirmó Licen el 30/12/2026. */
const CONFIRMADAS: Record<string, string> = {
  "SOM (P) - Casa Walter Catan": "SOM(P) - CANALES 5107 (WALTER)",
  "SOM - Predio Spa": "SMR - SPA",
  "UTH - Lima 265 4to piso": "UTH - LIMA 265 - SG",
};
function opcionConfirmada(lista: string | null, opciones: string[]) {
  const par = lista && Object.entries(CONFIRMADAS).find(([l]) => normalizar(l) === normalizar(lista));
  return (par && opciones.find((x) => normalizar(x) === normalizar(par[1]))) || null;
}

/** Con qué opción del desplegable Obra salen las tareas de cada obra: la anotada en mapa_obras o la que se llama igual que la obra. */
function asociar({ listas, opciones }: Pick<Leido, "listas" | "opciones">, obras: ObraApp[], mapa: Record<string, string>): ObraAsociada[] {
  const exacta = (o: ObraApp) => opciones.find((x) => normalizar(x) === normalizar(mapa[o.nombre] ?? o.nombre)) ?? null;
  const usadas = new Set(obras.map(exacta));
  const libres = opciones.filter((x) => !usadas.has(x));
  const todas = obras.map((o) => {
    const segura = exacta(o);
    const nombreLista = listas.find((l) => l.id === o.clickup_list_id)?.nombre ?? null;
    // Si la obra ya se llama como su lista, vale lo que hayan anotado en la app
    const fija = nombreLista === o.nombre && mapa[o.nombre] ? null : opcionConfirmada(nombreLista, opciones);
    const opcion = fija ?? segura ?? unica(mapa[o.nombre] ?? o.nombre, libres);
    return {
      id: o.id,
      nombre: o.nombre,
      activa: o.activa,
      lista: o.clickup_list_id,
      nombreLista,
      opcion,
      confirmada: !!opcion && opcion === segura,
    };
  });
  return todas.map((o) => ({ ...o, comparte: (o.opcion && todas.find((x) => x.id !== o.id && x.opcion === o.opcion)?.nombre) || null }));
}

/** Lo que falta sumar. No incluye las ignoradas. */
export function obrasNuevas(leido: Pick<Leido, "listas" | "opciones">, obras: ObraApp[], enClickUp: Record<string, string>, ignoradas: string[]) {
  const iguales = (a: string, b: string) => normalizar(a) === normalizar(b);
  // Primero las que se llaman igual; recién con el resto se buscan parecidas. Si no, "QUILMES 2" pasaría por "QUILMES".
  const libres = obras.filter((o) => !leido.opciones.some((x) => iguales(x, o.nombre) || iguales(x, enClickUp[o.nombre] ?? "")));
  const opciones = leido.opciones.filter(
    (x) =>
      normalizar(x) !== "varias obras" &&
      !obras.some((o) => iguales(x, o.nombre) || iguales(x, enClickUp[o.nombre] ?? "")) &&
      !unica(x, libres.map((o) => o.nombre)),
  );
  const vinculadas = new Set(obras.map((o) => o.clickup_list_id));
  const sinLista = obras.filter((o) => !o.clickup_list_id);
  const usadas = new Set<string>();

  const todas: ObraNueva[] = leido.listas.filter((l) => !vinculadas.has(l.id)).map((lista) => {
    const fija = opcionConfirmada(lista.nombre, leido.opciones);
    const elegida = fija ?? unica(lista.nombre, [...sinLista.map((o) => o.nombre), ...opciones]);
    const obra = sinLista.find((o) => (fija ? iguales(enClickUp[o.nombre] ?? o.nombre, fija) : o.nombre === elegida));
    const opcion = obra ? null : elegida;
    if (opcion) usadas.add(opcion);
    return {
      clave: `lista:${lista.id}`,
      lista,
      nombre: lista.nombre,
      parecida: obra?.id ?? null,
      opcion: opcion ?? leido.opciones.find((x) => iguales(x, lista.nombre)) ?? null,
    };
  });
  for (const nombre of opciones)
    if (!usadas.has(nombre)) todas.push({ clave: `opcion:${normalizar(nombre)}`, lista: null, nombre, parecida: null, opcion: nombre });

  return { nuevas: todas.filter((o) => !ignoradas.includes(o.clave)), ignoradas: todas.filter((o) => ignoradas.includes(o.clave)) };
}

const parsear = <T,>(texto: string | null | undefined, vacio: T): T => {
  try {
    return texto ? (JSON.parse(texto) as T) : vacio;
  } catch {
    return vacio;
  }
};

/**
 * Lo último que se leyó de ClickUp, comparado con las obras de hoy. `recien`: lo que devolvió actualizarObrasNuevas; en una
 * página hay que pasarlo, porque Next reutiliza la consulta anterior y no vería lo que se acaba de guardar.
 */
export async function cargarObrasNuevas(supabase: SupabaseClient, recien?: Leido) {
  const [{ data: ajustes, error: e1 }, { data: obras, error: e2 }] = await Promise.all([
    supabase.from("ajustes").select("clave, valor").in("clave", [LEIDO, IGNORADAS, "mapa_obras"]),
    supabase.from("obras").select("id, nombre, activa, clickup_list_id").order("nombre").returns<ObraApp[]>(),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  const valor = (clave: string) => ajustes!.find((a) => a.clave === clave)?.valor as string | undefined;
  const leido = recien ?? parsear<Leido>(valor(LEIDO), { at: 0, listas: [], opciones: [] });
  const ignoradas = parsear<string[]>(valor(IGNORADAS), []);
  const mapa = parsear<Record<string, string>>(valor("mapa_obras"), {});
  const asociadas = asociar(leido, obras!, mapa);
  // Sin haber leído el desplegable no se puede saber si falta algo
  const porConfirmar = leido.opciones.length ? asociadas.filter((o) => o.activa && !o.confirmada && (o.lista || o.opcion)) : [];
  return { leido, obras: asociadas, porConfirmar, ...obrasNuevas(leido, obras!, mapa, ignoradas) };
}

/** Como cargarObrasNuevas, pero leyendo ClickUp antes si lo guardado tiene más de un minuto. */
export async function obrasAlDia(supabase: SupabaseClient) {
  const datos = await cargarObrasNuevas(supabase);
  return vencido(datos.leido, 1) ? cargarObrasNuevas(supabase, await actualizarObrasNuevas()) : datos;
}

export const vencido = (leido: Leido, minutos: number) => Date.now() - leido.at > minutos * 60_000;

/** Lee ClickUp y lo guarda. Si falla conserva lo anterior y anota el error. Solo después de verificar que es administrador. */
export async function actualizarObrasNuevas(): Promise<Leido> {
  const db = createAdminClient();
  const { data: obras, error } = await db.from("obras").select("clickup_list_id").not("clickup_list_id", "is", null);
  if (error) throw new Error(error.message);
  let leido: Leido;
  try {
    const vinculadas = obras.map((o) => o.clickup_list_id as string);
    if (!vinculadas.length) throw new Error("Todavía no hay ninguna obra vinculada con ClickUp: vinculá la primera en Conexiones > Obras con ClickUp.");
    const listas = await listasConCarpeta(vinculadas);
    // El desplegable Obra es el mismo en todas las listas; se prueba con algunas por si una ya no existe
    let opciones: string[] | null = null;
    for (const id of vinculadas.slice(0, 3)) {
      opciones = await obtenerCampos(id, AbortSignal.timeout(8000)).then((c) => opcionesDe(buscarCampo(c, "obra")), () => null);
      if (opciones?.length) break;
    }
    if (!opciones) throw new Error("ClickUp no devolvió el desplegable Obra.");
    leido = { at: Date.now(), listas, opciones };
  } catch (e) {
    console.error("No se pudieron buscar obras nuevas en ClickUp", e);
    const { data } = await db.from("ajustes").select("valor").eq("clave", LEIDO).maybeSingle();
    leido = { ...parsear<Leido>(data?.valor, { at: 0, listas: [], opciones: [] }), at: Date.now(), error: e instanceof Error ? e.message : "ClickUp no respondió." };
  }
  const { error: alGuardar } = await db.from("ajustes").upsert({ clave: LEIDO, valor: JSON.stringify(leido) });
  if (alGuardar) throw new Error(alGuardar.message);
  return leido;
}

/**
 * Anota con qué opción del desplegable Obra salen las tareas de cada obra (ajustes, mapa_obras: nombre en la app > opción).
 * Hay que llamarla antes de crear o cambiarle el nombre a una obra. Sin `opcion` conserva la que tenía con el nombre `anterior`.
 */
export async function anotarOpciones(supabase: SupabaseClient, cambios: { anterior?: string; nombre: string; opcion?: string | null }[]) {
  const { data, error } = await supabase.from("ajustes").select("valor").eq("clave", "mapa_obras").maybeSingle();
  if (error) throw new Error(error.message);
  const mapa = parsear<Record<string, string>>(data?.valor, {});
  const nuevas = cambios.map((c) => [c.nombre, c.opcion || (c.anterior && (mapa[c.anterior] ?? c.anterior)) || c.nombre]);
  const { error: alGuardar } = await supabase.from("ajustes").upsert({ clave: "mapa_obras", valor: JSON.stringify({ ...mapa, ...Object.fromEntries(nuevas) }) });
  if (alGuardar) throw new Error(alGuardar.message);
}

export async function marcarIgnorada(supabase: SupabaseClient, clave: string, ignorar: boolean) {
  const { data, error } = await supabase.from("ajustes").select("valor").eq("clave", IGNORADAS).maybeSingle();
  if (error) throw new Error(error.message);
  const resto = parsear<string[]>(data?.valor, []).filter((c) => c !== clave);
  const { error: alGuardar } = await supabase.from("ajustes").upsert({ clave: IGNORADAS, valor: JSON.stringify(ignorar ? [...resto, clave] : resto) });
  if (alGuardar) throw new Error(alGuardar.message);
}
