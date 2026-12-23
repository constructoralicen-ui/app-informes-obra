import type { SupabaseClient } from "@supabase/supabase-js";
import type { DatosPdf } from "@/lib/pdf";
import { tipoDe, type TipoInforme } from "@/lib/tipoInforme";
import type { ContenidoInforme, Tarea } from "@/lib/tipos";

const ZONA = "America/Argentina/Buenos_Aires";
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Un nivel de la lista de una obra: un mes, un día o una tanda. */
export type Nivel = { nivel: "mes" | "dia" | "tanda"; valor: string; tipo: TipoInforme };

/** Lee el nivel de los parámetros de la URL (?mes=2026-12, ?dia=2026-12-18 o ?tanda=uuid, y ?tipo=semanal). */
export function nivelDe(p: Record<string, string | string[] | undefined>): Nivel | null {
  const v = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const tipo = tipoDe(v("tipo"));
  if (/^\d{4}-\d{2}$/.test(v("mes"))) return { nivel: "mes", valor: v("mes"), tipo };
  if (/^\d{4}-\d{2}-\d{2}$/.test(v("dia"))) return { nivel: "dia", valor: v("dia"), tipo };
  if (/^[0-9a-f-]{36}$/i.test(v("tanda"))) return { nivel: "tanda", valor: v("tanda"), tipo };
  return null;
}

export const consultaNivel = (n: Nivel) => `${n.nivel}=${n.valor}${n.tipo === "semanal" ? "&tipo=semanal" : ""}`;

/** Nombre del nivel para títulos: "Diciembre de 2026", "Jueves 18 de diciembre de 2026" o el de la tanda. */
export function nombreNivel(n: Nivel, tituloTanda?: string | null) {
  if (n.nivel === "mes")
    return mayuscula(new Date(`${n.valor}-15T12:00:00-03:00`).toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: ZONA }));
  if (n.nivel === "dia")
    return mayuscula(
      new Date(`${n.valor}T12:00:00-03:00`).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: ZONA }),
    );
  return tituloTanda ?? "Informe de visita";
}

export const ETIQUETA_NIVEL = { mes: "Mes", dia: "Día", tanda: "Tanda" } as const;

/** Ids de los informes de ese nivel, en orden (por tanda y hora). Respeta los permisos del usuario. */
export async function informesDelNivel(supabase: SupabaseClient, obraId: string, n: Nivel) {
  let q = supabase
    .from("informes")
    .select("id, tanda_id, tanda_orden, created_at")
    .eq("obra_id", obraId)
    .eq("tipo", n.tipo);
  if (n.nivel === "tanda") q = q.eq("tanda_id", n.valor);
  else {
    const desde = n.nivel === "mes" ? `${n.valor}-01` : n.valor;
    const hasta = new Date(`${desde}T12:00:00Z`);
    if (n.nivel === "mes") hasta.setUTCMonth(hasta.getUTCMonth() + 1);
    else hasta.setUTCDate(hasta.getUTCDate() + 1);
    q = q.gte("created_at", `${desde}T00:00:00-03:00`).lt("created_at", `${hasta.toISOString().slice(0, 10)}T00:00:00-03:00`);
  }
  const { data } = await q.order("created_at");
  return (data ?? []).map((i) => i.id as string);
}

/** Achica la foto para el PDF (se ve nítida impresa y el archivo pesa mucho menos). Si no se puede, va la original. */
async function fotoParaPdf(data: Buffer, mime: string | null): Promise<DatosPdf["fotos"][number]> {
  try {
    const { default: sharp } = await import("sharp");
    const chica = await sharp(data).rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).flatten({ background: "#fff" }).jpeg({ quality: 78 }).toBuffer();
    return { data: chica, format: "jpg" };
  } catch {
    return { data, format: mime === "image/png" ? "png" : "jpg" };
  }
}

/** Todo lo que necesita el PDF de cada informe (fotos incluidas). */
export async function datosPdf(supabase: SupabaseClient, ids: string[]): Promise<DatosPdf[]> {
  if (!ids.length) return [];
  const [{ data: informes }, { data: tareas }, { data: archivos }] = await Promise.all([
    supabase.from("informes").select("id, titulo, tipo, contenido, created_at, obras(nombre), profiles(nombre, email)").in("id", ids),
    supabase.from("tareas").select("*").in("informe_id", ids).order("created_at").returns<Tarea[]>(),
    supabase.from("archivos").select("informe_id, storage_path, mime").in("informe_id", ids).eq("tipo", "foto").order("created_at"),
  ]);
  const fotos = new Map<string, DatosPdf["fotos"]>();
  await Promise.all(
    (archivos ?? []).map(async (a, i) => {
      const { data } = await supabase.storage.from("evidencias").download(a.storage_path);
      if (!data) return;
      const foto = await fotoParaPdf(Buffer.from(await data.arrayBuffer()), a.mime);
      const lista = fotos.get(a.informe_id) ?? [];
      lista[i] = foto;
      fotos.set(a.informe_id, lista);
    }),
  );
  return ids.flatMap((id) => {
    const inf = informes?.find((x) => x.id === id);
    if (!inf) return [];
    const tipo = tipoDe(inf.tipo);
    const c = inf.contenido as ContenidoInforme | null;
    const autor = inf.profiles as unknown as { nombre: string | null; email: string } | null;
    return [
      {
        tipo,
        titulo: inf.titulo ?? c?.titulo ?? (tipo === "semanal" ? "Parte semanal" : "Informe de visita"),
        obra: (inf.obras as unknown as { nombre: string } | null)?.nombre ?? "Sin obra",
        fecha: new Date(inf.created_at).toLocaleDateString("es-AR", { dateStyle: "long", timeZone: ZONA }),
        autor: autor?.nombre ?? autor?.email ?? "",
        contenido: c,
        tareas: (tareas ?? []).filter((t) => t.informe_id === id),
        fotos: (fotos.get(id) ?? []).filter(Boolean),
      },
    ];
  });
}

export const nombreArchivo = (t: string) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 80) || "informe";
