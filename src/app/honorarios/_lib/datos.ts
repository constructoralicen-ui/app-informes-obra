import type { SupabaseClient } from "@supabase/supabase-js";
import { obtenerIpc } from "@/lib/presupuestos/indec";
import { variacionDe } from "@/lib/presupuestos/indicadores";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import {
  esPeriodo, moverMes, ordenarColaboradores, totalDe,
  type Actividad, type Colaborador, type Config, type Estimacion, type Honorario, type Mes, type Novedad, type ObraHon, type Prorrateo,
} from "./calculo";

type Respuesta<T> = { data: T | null; error: { message: string } | null };
export function sin<T>({ data, error }: Respuesta<T>): T {
  if (error) throw new Error(error.message);
  return data as T;
}

/** Si falta la migración, las pantallas muestran cómo instalarla en vez de un error. */
export async function instalado(db: SupabaseClient) {
  const { error } = await db.from("hon_config").select("id").limit(1);
  if (!error) return true;
  if (error.code === "PGRST205" || error.code === "42P01") return false;
  throw new Error(error.message);
}

export const leerConfig = async (db: SupabaseClient) => sin(await db.from("hon_config").select("*").single<Config>());
export const leerColaboradores = async (db: SupabaseClient) => ordenarColaboradores(sin(await db.from("hon_colaboradores").select("*").returns<Colaborador[]>()) ?? []);
export const leerObras = async (db: SupabaseClient) => sin(await db.from("hon_obras").select("*").order("orden").order("nombre").returns<ObraHon[]>()) ?? [];
export const leerMeses = async (db: SupabaseClient) => sin(await db.from("hon_meses").select("periodo, estado, pct, ipc_real").order("periodo").returns<Mes[]>()) ?? [];
export const leerEstimaciones = async (db: SupabaseClient, periodo: string) =>
  sin(await db.from("hon_ipc_estimado").select("*").eq("periodo", periodo).returns<Estimacion[]>()) ?? [];
export const leerAsignaciones = (db: SupabaseClient) =>
  todasLasFilas<{ colaborador_id: string; obra_id: string }>((a, b) => db.from("hon_asignaciones").select("*").order("colaborador_id").order("obra_id").range(a, b));
export const leerHonorarios = (db: SupabaseClient) =>
  todasLasFilas<Honorario>((a, b) => db.from("hon_honorarios").select("*").order("periodo").order("colaborador_id").range(a, b));
export const leerNovedades = (db: SupabaseClient) =>
  todasLasFilas<Novedad>((a, b) => db.from("hon_novedades").select("*").order("periodo").order("created_at").order("id").range(a, b));
export const leerProrrateo = (db: SupabaseClient) =>
  todasLasFilas<Prorrateo & { periodo: string }>((a, b) =>
    db.from("hon_prorrateo").select("*").order("periodo").order("colaborador_id").order("obra_id").order("concepto").range(a, b));

/** Los viáticos suelen repetirse: los del último mes que tuvo, para copiarlos. */
export async function leerViaticosPrevios(db: SupabaseClient, periodo: string) {
  const filas = sin(await db.from("hon_novedades").select("periodo, colaborador_id, cantidad, unitario").eq("tipo", "viatico").lt("periodo", periodo)
    .order("periodo", { ascending: false }).limit(200).returns<Pick<Novedad, "periodo" | "colaborador_id" | "cantidad" | "unitario">[]>()) ?? [];
  return filas.filter((f) => f.periodo === filas[0].periodo);
}

/** Obras que llevaron el IVA de cada colaborador la última vez, antes de ese mes: se proponen de nuevo. */
export async function leerIvaPrevio(db: SupabaseClient, periodo: string) {
  const filas = await todasLasFilas<{ periodo: string; colaborador_id: string; obra_id: string }>((a, b) =>
    db.from("hon_prorrateo").select("periodo, colaborador_id, obra_id").eq("concepto", "iva").lt("periodo", periodo).order("periodo", { ascending: false }).order("colaborador_id").order("obra_id").range(a, b));
  return filas.filter((f) => f.periodo === filas.find((x) => x.colaborador_id === f.colaborador_id)!.periodo);
}

/** El mes pedido en la dirección (?mes=2026-12-01) o el último cargado; sin ninguno, el anterior al actual, que es el que se está por pagar. */
export function mesElegido(pedido: unknown, meses: Mes[]) {
  if (esPeriodo(pedido)) return pedido;
  if (meses.length) return meses[meses.length - 1].periodo;
  const hoy = new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });
  return moverMes(`${hoy.slice(0, 7)}-01`, -1);
}

/** Variación mensual del IPC publicada por el INDEC, redondeada a un decimal como la informa. */
export async function ipcPublicado(): Promise<Record<string, number>> {
  const filas = await obtenerIpc();
  const out: Record<string, number> = {};
  for (const f of filas.slice(-60)) {
    const v = variacionDe(filas, f.periodo, "ipc");
    if (v != null) out[f.periodo] = Math.round(v * 1000) / 1000;
  }
  return out;
}

/** Todo lo de un mes, para la planilla y sus exportaciones. `personas` son los que tienen honorario cargado. */
export async function cargarMes(db: SupabaseClient, periodo: string) {
  const [config, colaboradores, obras, mes, honorarios, novedades, prorrateo, actividad] = await Promise.all([
    leerConfig(db),
    leerColaboradores(db),
    leerObras(db),
    db.from("hon_meses").select("*").eq("periodo", periodo).maybeSingle<Mes>().then(sin),
    db.from("hon_honorarios").select("*").eq("periodo", periodo).returns<Honorario[]>().then(sin),
    db.from("hon_novedades").select("*").eq("periodo", periodo).order("created_at").returns<Novedad[]>().then(sin),
    todasLasFilas<Prorrateo>((a, b) => db.from("hon_prorrateo").select("*").eq("periodo", periodo).order("colaborador_id").order("obra_id").order("concepto").range(a, b)),
    db.from("hon_actividad").select("*").eq("periodo", periodo).returns<Actividad[]>().then(sin),
  ]);
  const personas = colaboradores.flatMap((colaborador) => {
    const honorario = honorarios?.find((h) => h.colaborador_id === colaborador.id);
    return honorario ? [{ colaborador, honorario, total: totalDe(honorario, novedades ?? [], config.iva) }] : [];
  });
  return { periodo, config, colaboradores, obras, mes, novedades: novedades ?? [], prorrateo, actividad: actividad ?? [], personas };
}
export type DatosMes = Awaited<ReturnType<typeof cargarMes>>;
