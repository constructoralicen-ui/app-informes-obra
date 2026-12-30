import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buscarCampo,
  contextoLista,
  corregirTareaClickUp,
  crearTareaClickUp,
  crearTareaInforme,
  ErrorClickUp,
  idPresupuesto,
  llamar,
  opcionesDe,
} from "@/lib/clickup";
import type { Tarea } from "@/lib/tipos";
import { agrupar, nombrePresupuesto, type Item } from "./calculo";
import { opcionParecida } from "./parecidas";
import { claveTexto } from "./texto";

/**
 * Listado de tareas del presupuesto en ClickUp, en la lista de su obra:
 * tarea con el nombre y la fecha > una por rubro > una por ubicación > las tareas, con unidad y cantidad.
 */

export const SIN_UBICACION = "Sin ubicación";
const RAIZ = "raiz";

/** Lo que se manda de cada tarea. Se guarda para saber después qué cambió. */
interface Datos {
  nombre: string;
  padre: string | null;
  obra: string;
  subobra: string | null;
  rubro: string | null;
  ubicacion: string | null;
  unidad: string | null;
  cantidad: number | null;
}
interface Nodo {
  clave: string;
  datos: Datos;
}
interface Enviada {
  clave: string;
  task_id: string;
  url: string | null;
  lista_id: string;
  datos: Partial<Datos>;
}

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Argentina/Buenos_Aires" });

/** Nombre de la tarea que contiene todo: el del presupuesto y su fecha. */
export function nombreGeneral(p: { titulo: string | null; created_at: string }) {
  const nombre = nombrePresupuesto(p);
  const fecha = fechaCorta(p.created_at);
  return nombre.includes(fecha) ? nombre : `${nombre} - ${fecha}`;
}

/** El rubro tal como está en el desplegable de ClickUp ("06 - ALBAÑILERIA"), o el más parecido. */
export function rubroEnClickUp(codigo: string, nombre: string, opciones: string[]): { opcion: string | null; exacta: boolean } {
  const n = claveTexto(nombre);
  const sinCodigo = (o: string) => claveTexto(o).replace(/^\d+\s*-\s*/, "");
  const exacta = opciones.find((o) => claveTexto(o) === `${claveTexto(codigo)} - ${n}`) ?? opciones.find((o) => sinCodigo(o) === n);
  return exacta ? { opcion: exacta, exacta: true } : { opcion: opcionParecida(nombre, opciones), exacta: false };
}

/** Las tareas a crear, cada una después de la que la contiene. */
export function armarArbol(
  p: { titulo: string | null; created_at: string },
  items: Item[],
  d: { obra: string; subobra: string | null; rubroDe: (codigo: string, nombre: string) => string | null },
): Nodo[] {
  const comun = { obra: d.obra, subobra: d.subobra, unidad: null, cantidad: null };
  const nodos: Nodo[] = [{ clave: RAIZ, datos: { ...comun, nombre: nombreGeneral(p), padre: null, rubro: null, ubicacion: null } }];
  for (const g of agrupar(items, "ambos").grupos) {
    const claveRubro = `r:${g.clave}`;
    // Las tareas nuevas sin rubro no llevan ese dato
    const rubro = g.items[0].rubro_id ? d.rubroDe(g.codigo, g.nombre) : null;
    nodos.push({ clave: claveRubro, datos: { ...comun, nombre: g.nombre, padre: RAIZ, rubro, ubicacion: null } });
    const lugares = new Map<string, { nombre: string; items: Item[] }>();
    for (const it of g.items) {
      const nombre = (it.ubicacion ?? "").trim();
      const lugar = lugares.get(claveTexto(nombre)) ?? { nombre, items: [] };
      lugar.items.push(it);
      lugares.set(claveTexto(nombre), lugar);
    }
    for (const [k, lugar] of lugares) {
      const claveLugar = `u:${g.clave}|${k}`;
      const ubicacion = lugar.nombre || null;
      nodos.push({ clave: claveLugar, datos: { ...comun, nombre: lugar.nombre || SIN_UBICACION, padre: claveRubro, rubro, ubicacion } });
      for (const it of lugar.items)
        nodos.push({
          clave: `i:${it.key}`,
          datos: { ...comun, nombre: it.nombre, padre: claveLugar, rubro, ubicacion, unidad: it.unidad || null, cantidad: it.cantidad },
        });
    }
  }
  return nodos;
}

const CAMPOS = ["obra", "subobra", "rubro", "ubicacion", "unidad", "cantidad"] as const;
const distinto = (a: unknown, b: unknown) => (a ?? null) !== (b ?? null);
const cambio = (n: Nodo, e: Enviada) => (["nombre", "padre", ...CAMPOS] as const).some((k) => distinto(n.datos[k], e.datos[k]));

export const faltaMigracion = (e: { code?: string } | null) => ["42P01", "PGRST205", "PGRST204", "42703"].includes(e?.code ?? "");
const FALTA = "Falta ejecutar la migración 041 en Supabase.";

export async function leerEnviadas(supabase: SupabaseClient, presupuestoId: string): Promise<Map<string, Enviada>> {
  const enviadas = new Map<string, Enviada>();
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase
      .from("pres_clickup")
      .select("clave, task_id, url, lista_id, datos")
      .eq("presupuesto_id", presupuestoId)
      .order("clave")
      .range(desde, desde + 999)
      .returns<Enviada[]>();
    if (error) throw new Error(faltaMigracion(error) ? FALTA : error.message);
    for (const e of data) enviadas.set(e.clave, e);
    if (data.length < 1000) return enviadas;
  }
}

/** La tarea principal ya enviada, si hay. */
export const principalDe = (enviadas: Map<string, Enviada>) => enviadas.get(RAIZ) ?? null;

export interface ResultadoTanda {
  /** sigue: falta mandar tareas; hay que volver a llamar, después de `espera` segundos si los hay. */
  estado: "listo" | "sigue" | "error";
  mensaje: string;
  hechas: number;
  total: number;
  creadas: number;
  actualizadas: number;
  avisos: string[];
  espera?: number;
  url?: string | null;
}

/** Cuánto trabaja cada llamada antes de devolver el avance. */
const TANDA_MS = 25_000;
const errorDe = (e: unknown) => (e instanceof Error ? e.message : "error");

/**
 * Manda una tanda de tareas. Lo ya enviado queda anotado, así que repetir la llamada sigue donde quedó y, con todo
 * enviado, solo actualiza lo que cambió en el presupuesto. Verificar antes el permiso para editarlo.
 */
export async function enviarTanda(
  supabase: SupabaseClient,
  p: { id: string; titulo: string | null; created_at: string },
  items: Item[],
  d: { lista: string; obra: string; subobra: string | null; deNuevo: boolean; enlace: string },
): Promise<ResultadoTanda> {
  const r: ResultadoTanda = { estado: "error", mensaje: "", hechas: 0, total: 0, creadas: 0, actualizadas: 0, avisos: [] };
  const falla = (mensaje: string): ResultadoTanda => ({ ...r, estado: "error", mensaje });
  const limite = Date.now() + TANDA_MS;

  // Reserva el envío: dos a la vez duplicarían las tareas. Si uno quedó cortado, se libera a los 2 minutos.
  const reservar = () => supabase.from("pres_presupuestos").update({ clickup_enviando_at: new Date().toISOString() }).eq("id", p.id);
  let { data: reservada, error } = await reservar().is("clickup_enviando_at", null).select("id");
  if (!error && !reservada?.length)
    ({ data: reservada, error } = await reservar().lt("clickup_enviando_at", new Date(Date.now() - 2 * 60_000).toISOString()).select("id"));
  if (error) return falla(faltaMigracion(error) ? FALTA : error.message);
  if (!reservada?.length) return falla("Este presupuesto ya se está enviando a ClickUp. Esperá un momento.");

  const avisos = new Set<string>();
  try {
    if (d.deNuevo) {
      const { error: e } = await supabase.from("pres_clickup").delete().eq("presupuesto_id", p.id);
      if (e) return falla(e.message);
    }
    const enviadas = await leerEnviadas(supabase, p.id);
    const raiz = principalDe(enviadas);
    if (raiz && raiz.lista_id !== d.lista)
      return falla("Ya se había enviado a la lista de otra obra. Para mandarlo a esta, marcá «Crear todo de nuevo».");
    if (raiz) {
      try {
        await llamar(`/task/${raiz.task_id}`);
      } catch (e) {
        if (e instanceof ErrorClickUp && e.estado === 404) return falla("La tarea general ya no está en ClickUp. Para volver a mandarlo, marcá «Crear todo de nuevo».");
        throw e;
      }
    }

    const contexto = await contextoLista(d.lista);
    const opciones = opcionesDe(buscarCampo(contexto.campos, "rubro"));
    const nodos = armarArbol(p, items, {
      obra: d.obra,
      subobra: d.subobra,
      rubroDe: (codigo, nombre) => {
        const { opcion, exacta } = rubroEnClickUp(codigo, nombre, opciones);
        if (opciones.length && !opcion) avisos.add(`El rubro "${nombre}" no está en ClickUp: quedó sin rubro.`);
        else if (opcion && !exacta) avisos.add(`El rubro "${nombre}" no está en ClickUp con ese nombre: se cargó como "${opcion}".`);
        return opcion;
      },
    });
    r.total = nodos.length;
    const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
    const anotar = async (n: Nodo, task_id: string, url: string | null) => {
      const { error: e } = await supabase
        .from("pres_clickup")
        .upsert({ presupuesto_id: p.id, clave: n.clave, task_id, url, lista_id: d.lista, datos: n.datos });
      if (e) throw new Error(`"${n.datos.nombre}" se mandó a ClickUp pero no quedó anotada en la app (${e.message})`);
      enviadas.set(n.clave, { clave: n.clave, task_id, url, lista_id: d.lista, datos: n.datos });
    };

    for (const n of nodos) {
      const antes = enviadas.get(n.clave);
      if (antes && !cambio(n, antes)) {
        r.hechas++;
        continue;
      }
      if (Date.now() > limite) {
        r.estado = "sigue";
        break;
      }
      const { nombre, padre, obra, ...campos } = n.datos;
      const parent = padre ? enviadas.get(padre)!.task_id : null;
      const tarea: Tarea = {
        ...campos, id: n.clave, informe_id: "", obra_id: null, titulo: nombre, descripcion: null, proveedor: null, encargado: null,
        encargado_id: null, prioridad: "normal", fecha_creacion: hoy, fecha_limite: null, fotos: [], incluir: true, clickup_task_id: null, clickup_url: null,
      };
      try {
        if (antes) {
          const c = await corregirTareaClickUp(
            antes.task_id,
            { ...(distinto(nombre, antes.datos.nombre) ? { name: nombre } : {}), ...(parent && distinto(padre, antes.datos.padre) ? { parent } : {}) },
            tarea,
            CAMPOS.filter((k) => distinto(n.datos[k], antes.datos[k])),
            { obra, contexto },
          );
          c.avisos.forEach((a) => avisos.add(a));
          await anotar(n, antes.task_id, antes.url);
          r.actualizadas++;
        } else if (!parent) {
          const tipoId = await idPresupuesto();
          const t = await crearTareaInforme(d.lista, { titulo: nombre, descripcion: `Presupuesto en la app: ${d.enlace}`, obra, subobra: d.subobra, fecha: hoy, tipoId }, contexto);
          await anotar(n, t.id, t.url);
          r.creadas++;
        } else {
          const t = await crearTareaClickUp(d.lista, tarea, { obra, encargadoClickUpId: null, contexto, parent });
          t.avisos.forEach((a) => avisos.add(a));
          await anotar(n, t.id, t.url);
          r.creadas++;
        }
        r.hechas++;
      } catch (e) {
        if (e instanceof ErrorClickUp && e.espera != null) throw e;
        throw new Error(`"${nombre}": ${errorDe(e)}`);
      }
    }
    if (r.estado !== "sigue") {
      r.estado = "listo";
      const vigentes = new Set(nodos.map((n) => n.clave));
      const sobran = [...enviadas.keys()].filter((k) => !vigentes.has(k)).length;
      if (sobran) avisos.add(`${sobran === 1 ? "1 tarea que mandaste antes ya no está" : `${sobran} tareas que mandaste antes ya no están`} en el presupuesto. La app no borra en ClickUp: si no van, borralas allá.`);
    }
    return { ...r, avisos: [...avisos], url: principalDe(enviadas)?.url };
  } catch (e) {
    const espera = e instanceof ErrorClickUp ? e.espera : null;
    if (espera != null) return { ...r, estado: "sigue", espera, avisos: [...avisos] };
    return { ...falla(`Se cortó en ${errorDe(e)}. Lo enviado quedó guardado: volvé a enviar para seguir.`), avisos: [...avisos] };
  } finally {
    await supabase.from("pres_presupuestos").update({ clickup_enviando_at: null }).eq("id", p.id);
  }
}
