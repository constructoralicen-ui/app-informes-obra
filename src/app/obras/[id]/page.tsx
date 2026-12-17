import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import { EstadoBadge } from "@/components/EstadoBadge";
import { AutoRefrescar } from "@/components/AutoRefrescar";
import { EliminarInforme } from "@/components/EliminarInforme";

const ZONA = "America/Argentina/Buenos_Aires";
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export default async function ObraPage({ params }: PageProps<"/obras/[id]">) {
  const { id } = await params;
  const { supabase, user, perfil } = await requerirUsuario();
  const [{ data: obra }, { data: informes }] = await Promise.all([
    supabase.from("obras").select("*").eq("id", id).single(),
    supabase
      .from("informes")
      .select("id, titulo, estado, error, clickup_task_id, created_at, autor_id, profiles(nombre, email), tareas(count)")
      .eq("obra_id", id)
      .order("created_at", { ascending: false }),
  ]);
  if (!obra) notFound();

  const filas = (informes ?? []).map((i) => {
    const autor = i.profiles as unknown as { nombre: string | null; email: string } | null;
    const d = new Date(i.created_at);
    return {
      ...i,
      autorNombre: autor?.nombre ?? autor?.email ?? "Sin autor",
      nTareas: (i.tareas as unknown as { count: number }[])[0]?.count ?? 0,
      dia: d.toLocaleDateString("en-CA", { timeZone: ZONA }), // 2026-12-17
      mes: d.toLocaleDateString("en-CA", { timeZone: ZONA }).slice(0, 7), // 2026-12
    };
  });
  type Fila = (typeof filas)[number];

  // Mes -> día de visita -> informes (todo de más reciente a más antiguo)
  const meses = new Map<string, Map<string, Fila[]>>();
  for (const f of filas) {
    const dias = meses.get(f.mes) ?? new Map<string, Fila[]>();
    dias.set(f.dia, [...(dias.get(f.dia) ?? []), f]);
    meses.set(f.mes, dias);
  }

  const procesando = filas.filter((f) => f.estado === "procesando").length;
  const conProceso = (l: Fila[]) => l.some((f) => f.estado === "procesando");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-slate-500 hover:underline">← Obras</Link>
          <h1 className="text-2xl font-bold">{obra.nombre}</h1>
          {obra.direccion && <p className="text-slate-500">{obra.direccion}</p>}
        </div>
        <div className="flex gap-2">
          <Link href="/captura" className="btn-primary">📷 Carga rápida</Link>
          <Link href={`/obras/${id}/nuevo`} className="btn-secondary">+ Nuevo informe</Link>
        </div>
      </div>

      <AutoRefrescar activo={procesando > 0} />
      {procesando > 0 && (
        <div className="card flex items-center gap-3 border-amber-200 bg-amber-50 text-sm text-amber-800">
          <span className="h-3 w-3 animate-ping rounded-full bg-amber-500" />
          La IA está armando {procesando === 1 ? "1 informe" : `${procesando} informes`} y {procesando === 1 ? "lo manda" : "los manda"} solo a ClickUp.
          Van a ir apareciendo acá; podés cerrar la app.
        </div>
      )}

      {!filas.length && <div className="card text-slate-600">Todavía no hay informes en esta obra.</div>}

      {[...meses.entries()].map(([mes, dias], m) => {
        const todos = [...dias.values()].flat();
        const nombreMes = mayuscula(
          new Date(`${mes}-15T12:00:00-03:00`).toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: ZONA }),
        );
        return (
          <details key={mes} open={m === 0 || conProceso(todos)} className="group/mes space-y-3">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-slate-800 px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
              <span className="transition-transform group-open/mes:rotate-90">▶</span>
              <span className="flex-1 text-lg font-semibold">{nombreMes}</span>
              <span className="text-xs text-slate-300">
                {plural(dias.size, "visita", "visitas")} · {plural(todos.length, "informe", "informes")}
              </span>
            </summary>

            {[...dias.entries()].map(([dia, lista], d) => {
              const nombreDia = mayuscula(
                new Date(`${dia}T12:00:00-03:00`).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: ZONA }),
              );
              return (
                <details key={dia} open={(m === 0 && d === 0) || conProceso(lista)} className="group/dia ml-2 space-y-2 sm:ml-4">
                  <summary className="card flex cursor-pointer list-none items-center gap-3 border-orange-200 bg-orange-50 hover:border-orange-400 [&::-webkit-details-marker]:hidden">
                    <span className="text-orange-700 transition-transform group-open/dia:rotate-90">▶</span>
                    <div className="flex-1">
                      <p className="font-semibold">Visita del {nombreDia.charAt(0).toLowerCase() + nombreDia.slice(1)}</p>
                      <p className="text-xs text-slate-600">
                        {plural(lista.length, "informe", "informes")} · {plural(lista.reduce((n, f) => n + f.nTareas, 0), "tarea", "tareas")}
                      </p>
                    </div>
                    <Link href={`/obras/${id}/visita/${dia}`} className="btn-secondary text-sm">📋 Informe del día</Link>
                  </summary>
                  {lista.map((i) => (
                    <div key={i.id} className="card ml-4 flex items-center gap-2 py-3 hover:border-orange-300 sm:ml-8">
                    <Link href={`/informes/${i.id}`} className="flex min-w-0 flex-1 items-center gap-4">
                      <div className="flex-1">
                        <p className="font-semibold">{i.titulo ?? "Informe sin procesar"}</p>
                        <p className="text-xs text-slate-500">
                          {new Date(i.created_at).toLocaleTimeString("es-AR", { timeStyle: "short", timeZone: ZONA })} ·{" "}
                          {i.autorNombre} · {plural(i.nTareas, "tarea", "tareas")}
                          {i.clickup_task_id && <span className="text-emerald-700"> · ✓ en ClickUp</span>}
                          {i.estado === "listo" && i.error?.startsWith("ClickUp:") && <span className="text-red-600"> · falta enviar a ClickUp</span>}
                        </p>
                      </div>
                      <EstadoBadge estado={i.estado} />
                    </Link>
                    {(perfil.rol === "admin" || i.autor_id === user.id) && (
                      <EliminarInforme id={i.id} obraId={id} chico enClickUp={!!i.clickup_task_id} />
                    )}
                    </div>
                  ))}
                </details>
              );
            })}
          </details>
        );
      })}
    </div>
  );
}
