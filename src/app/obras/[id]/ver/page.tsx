import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import type { ContenidoInforme } from "@/lib/tipos";
import { EstadoBadge } from "@/components/EstadoBadge";
import { AutoRefrescar } from "@/components/AutoRefrescar";
import { CompartirPdf } from "@/components/CompartirPdf";
import { ETIQUETA_NIVEL, consultaNivel, informesDelNivel, nivelDe, nombreNivel } from "@/lib/niveles";
import { agruparPorRubro } from "@/lib/rubros";
import { TIPOS } from "@/lib/tipoInforme";

const ZONA = "America/Argentina/Buenos_Aires";
const PRIORIDAD: Record<string, string> = {
  urgente: "bg-red-100 text-red-700",
  alta: "bg-orange-100 text-orange-700",
  normal: "bg-slate-100 text-slate-600",
  baja: "bg-slate-50 text-slate-500",
};

type Tarea = { titulo: string; prioridad: string; incluir: boolean; rubro: string | null; cantidad: number | null; unidad: string | null };

/** Vista unificada de un mes, un día o una tanda: todos sus informes juntos, para ver y compartir en PDF. */
export default async function VerNivelPage({ params, searchParams }: PageProps<"/obras/[id]/ver">) {
  const { id } = await params;
  const n = nivelDe(await searchParams);
  if (!n) notFound();
  const { supabase } = await requerirUsuario();
  const { data: obra } = await supabase.from("obras").select("id, nombre, direccion").eq("id", id).single();
  if (!obra) notFound();

  const ids = await informesDelNivel(supabase, id, n);
  if (!ids.length) notFound();
  const [{ data: lista }, { data: tanda }] = await Promise.all([
    supabase
      .from("informes")
      .select("id, titulo, estado, error, contenido, created_at, clickup_url, profiles(nombre, email), tareas(titulo, prioridad, incluir, rubro, cantidad, unidad), archivos(tipo, storage_path, created_at)")
      .in("id", ids),
    n.nivel === "tanda" ? supabase.from("tandas").select("titulo").eq("id", n.valor).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const informes = ids.map((i) => lista?.find((x) => x.id === i)).filter((x) => !!x);
  const semanal = n.tipo === "semanal";
  const T = TIPOS[n.tipo];

  const rutas = informes.map((i) =>
    (i.archivos as { tipo: string; storage_path: string; created_at: string }[])
      .filter((a) => a.tipo === "foto")
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((a) => a.storage_path),
  );
  const todas = rutas.flat();
  const { data: firmadas } = todas.length ? await supabase.storage.from("evidencias").createSignedUrls(todas, 3600) : { data: [] };
  const url = new Map((firmadas ?? []).map((f) => [f.path, f.signedUrl]));

  const autores = [...new Set(informes.map((i) => {
    const p = i.profiles as unknown as { nombre: string | null; email: string } | null;
    return p?.nombre ?? p?.email ?? "";
  }).filter(Boolean))];
  const totalTareas = informes.reduce((s, i) => s + (i.tareas as Tarea[]).filter((t) => t.incluir).length, 0);
  const procesando = informes.filter((i) => i.estado === "procesando").length;
  const titulo = nombreNivel(n, tanda?.titulo);
  const volver = semanal ? `/obras/${obra.id}?ver=semanal` : `/obras/${obra.id}`;

  return (
    <div className="space-y-5">
      <AutoRefrescar activo={procesando > 0} />
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href={volver} className="text-sm text-slate-500 hover:underline">← {obra.nombre}</Link>
        <div className="flex flex-wrap gap-2">
          <CompartirPdf url={`/api/obras/${obra.id}/pdf?${consultaNivel(n)}`} />
        </div>
      </div>

      <header className={`card bg-gradient-to-br text-white ${T.header}`}>
        <p className={`text-xs uppercase tracking-widest ${semanal ? "text-teal-200" : "text-orange-300"}`}>
          {semanal ? "Partes semanales" : "Informe de visita"} · {ETIQUETA_NIVEL[n.nivel]}
        </p>
        <h1 className="mt-1 text-2xl font-bold">{titulo}</h1>
        <p className="mt-1 text-sm text-white/70">{obra.nombre}{obra.direccion ? ` · ${obra.direccion}` : ""}</p>
        <p className="mt-2 text-sm text-white/70">
          {informes.length} {semanal ? (informes.length === 1 ? "parte" : "partes") : informes.length === 1 ? "informe" : "informes"} · {totalTareas} {semanal ? "trabajos" : "tareas"}
          {autores.length ? ` · ${autores.join(", ")}` : ""}
        </p>
      </header>

      {procesando > 0 && (
        <div className="card no-print border-amber-200 bg-amber-50 text-sm text-amber-800">
          La IA todavía está armando {procesando === 1 ? "1 informe" : `${procesando} informes`}. Esta página se actualiza sola.
        </div>
      )}

      <div className={informes.length > 1 ? "grid items-start gap-5 xl:grid-cols-2" : ""}>
      {informes.map((inf, k) => {
        const c = inf.contenido as ContenidoInforme | null;
        const fotos = rutas[k].map((r) => url.get(r)).filter(Boolean) as string[];
        const tareas = (inf.tareas as Tarea[]).filter((t) => t.incluir);
        const cuando = new Date(inf.created_at).toLocaleString("es-AR", { dateStyle: n.nivel === "mes" ? "short" : undefined, timeStyle: "short", timeZone: ZONA });
        return (
          <section key={inf.id} className="card space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">
                  <span className={`mr-2 ${semanal ? "text-teal-600" : "text-orange-600"}`}>{k + 1}.</span>
                  {inf.titulo ?? c?.titulo ?? "Procesando..."}
                </h2>
                <p className="text-xs text-slate-500">{cuando}</p>
              </div>
              <div className="no-print flex shrink-0 items-center gap-2">
                {inf.estado !== "listo" && <EstadoBadge estado={inf.estado} />}
                {inf.estado === "listo" && <CompartirPdf informeId={inf.id} compacto />}
                <Link href={`/informes/${inf.id}`} className={`text-sm hover:underline ${semanal ? "text-teal-700" : "text-orange-600"}`}>Ver</Link>
              </div>
            </div>
            <div className={fotos.length ? "grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : ""}>
              {fotos.length > 0 && (
                <div className="space-y-2">
                  {fotos.map((f, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={i} src={f} alt="" className="w-full rounded-xl object-cover" />
                  ))}
                </div>
              )}
              <div className="space-y-2 text-sm text-slate-700">
                {!semanal && c?.resumen && <p className="whitespace-pre-line">{c.resumen}</p>}
                {!semanal && c?.pendientes_y_riesgos.length ? (
                  <ul className="list-disc pl-5">{c.pendientes_y_riesgos.map((p, i) => <li key={i}>{p}</li>)}</ul>
                ) : null}
                {tareas.length > 0 && (
                  <div>
                    <p className="font-semibold text-slate-900">{semanal ? "Trabajos realizados" : "Tareas"}</p>
                    {agruparPorRubro(tareas).map(([rubro, lista]) => (
                    <div key={rubro} className="mt-2">
                    <p className={`mb-1 border-b border-slate-200 pb-0.5 text-xs font-bold uppercase tracking-wide ${semanal ? "text-teal-700" : "text-orange-700"}`}>{rubro}</p>
                    <ul className="space-y-1">
                      {lista.map((t, i) => (
                        <li key={i} className="flex items-start gap-2">
                          {!semanal && (
                            <span className={`mt-0.5 rounded px-1.5 text-xs font-semibold capitalize ${PRIORIDAD[t.prioridad] ?? ""}`}>{t.prioridad}</span>
                          )}
                          <span>
                            {t.titulo}
                            {t.cantidad != null ? ` · ${t.cantidad} ${t.unidad ?? ""}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                    </div>
                    ))}
                  </div>
                )}
                {inf.estado === "error" && <p className="text-red-700">Error: {inf.error}</p>}
                {inf.clickup_url && (
                  <a href={inf.clickup_url} target="_blank" className="no-print inline-block text-emerald-700 hover:underline">✓ Ver en ClickUp ↗</a>
                )}
              </div>
            </div>
          </section>
        );
      })}
      </div>
    </div>
  );
}
