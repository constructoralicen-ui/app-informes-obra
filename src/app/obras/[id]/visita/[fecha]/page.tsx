import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import type { ContenidoInforme } from "@/lib/tipos";
import { EstadoBadge } from "@/components/EstadoBadge";
import { AutoRefrescar } from "@/components/AutoRefrescar";
import { BotonImprimir } from "@/components/BotonImprimir";

const ZONA = "America/Argentina/Buenos_Aires";
const PRIORIDAD: Record<string, string> = {
  urgente: "bg-red-100 text-red-700",
  alta: "bg-orange-100 text-orange-700",
  normal: "bg-slate-100 text-slate-600",
  baja: "bg-slate-50 text-slate-500",
};

/** Informe de la visita: todos los informes de una obra en un mismo día, como uno solo. */
export default async function VisitaPage({ params }: PageProps<"/obras/[id]/visita/[fecha]">) {
  const { id, fecha } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) notFound();
  const { supabase } = await requerirUsuario();
  const { data: obra } = await supabase.from("obras").select("id, nombre, direccion").eq("id", id).single();
  if (!obra) notFound();

  const { data: informes } = await supabase
    .from("informes")
    .select("id, titulo, estado, error, contenido, created_at, clickup_url, profiles(nombre, email), tareas(titulo, prioridad, incluir), archivos(tipo, storage_path, created_at)")
    .eq("obra_id", id)
    .gte("created_at", `${fecha}T00:00:00-03:00`)
    .lte("created_at", `${fecha}T23:59:59.999-03:00`)
    .order("created_at");
  if (!informes?.length) notFound();

  // Primera foto de cada informe
  const rutas = informes.map(
    (i) => (i.archivos as { tipo: string; storage_path: string; created_at: string }[])
      .filter((a) => a.tipo === "foto")
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((a) => a.storage_path),
  );
  const todas = rutas.flat();
  const { data: firmadas } = todas.length
    ? await supabase.storage.from("evidencias").createSignedUrls(todas, 3600)
    : { data: [] };
  const url = new Map((firmadas ?? []).map((f) => [f.path, f.signedUrl]));

  const autores = [...new Set(informes.map((i) => {
    const p = i.profiles as unknown as { nombre: string | null; email: string } | null;
    return p?.nombre ?? p?.email ?? "";
  }).filter(Boolean))];
  const totalTareas = informes.reduce((n, i) => n + (i.tareas as { incluir: boolean }[]).filter((t) => t.incluir).length, 0);
  const procesando = informes.filter((i) => i.estado === "procesando").length;
  const dia = new Date(`${fecha}T12:00:00-03:00`).toLocaleDateString("es-AR", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: ZONA,
  });

  return (
    <div className="space-y-5">
      <AutoRefrescar activo={procesando > 0} />
      <div className="no-print flex items-center justify-between">
        <Link href={`/obras/${obra.id}`} className="text-sm text-slate-500 hover:underline">← {obra.nombre}</Link>
        <BotonImprimir />
      </div>

      <header className="card bg-gradient-to-br from-slate-900 to-slate-700 text-white">
        <p className="text-xs uppercase tracking-widest text-orange-300">Informe de visita</p>
        <h1 className="mt-1 text-2xl font-bold">{obra.nombre}</h1>
        <p className="mt-1 text-sm capitalize text-slate-300">{dia}</p>
        {obra.direccion && <p className="text-sm text-slate-300">{obra.direccion}</p>}
        <p className="mt-2 text-sm text-slate-300">
          {informes.length} {informes.length === 1 ? "punto relevado" : "puntos relevados"} · {totalTareas} tareas
          {autores.length ? ` · ${autores.join(", ")}` : ""}
        </p>
      </header>

      {procesando > 0 && (
        <div className="card no-print border-amber-200 bg-amber-50 text-sm text-amber-800">
          La IA todavía está armando {procesando === 1 ? "1 informe" : `${procesando} informes`}. Esta página se actualiza sola.
        </div>
      )}

      {informes.map((inf, n) => {
        const c = inf.contenido as ContenidoInforme | null;
        const fotos = rutas[n].map((r) => url.get(r)).filter(Boolean) as string[];
        const tareas = (inf.tareas as { titulo: string; prioridad: string; incluir: boolean }[]).filter((t) => t.incluir);
        return (
          <section key={inf.id} className="card space-y-3">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold">
                <span className="mr-2 text-orange-600">{n + 1}.</span>
                {c?.titulo ?? inf.titulo ?? "Procesando..."}
              </h2>
              <div className="no-print flex shrink-0 items-center gap-2">
                {inf.estado !== "listo" && <EstadoBadge estado={inf.estado} />}
                <Link href={`/informes/${inf.id}`} className="text-sm text-orange-600 hover:underline">Ver detalle</Link>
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
                {c?.resumen && <p className="whitespace-pre-line">{c.resumen}</p>}
                {c?.pendientes_y_riesgos.length ? (
                  <ul className="list-disc pl-5">{c.pendientes_y_riesgos.map((p, i) => <li key={i}>{p}</li>)}</ul>
                ) : null}
                {tareas.length > 0 && (
                  <div>
                    <p className="font-semibold text-slate-900">Tareas</p>
                    <ul className="space-y-1">
                      {tareas.map((t, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className={`mt-0.5 rounded px-1.5 text-xs font-semibold capitalize ${PRIORIDAD[t.prioridad] ?? ""}`}>{t.prioridad}</span>
                          <span>{t.titulo}</span>
                        </li>
                      ))}
                    </ul>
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
  );
}
