import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import type { ContenidoInforme, Tarea } from "@/lib/tipos";
import { EstadoBadge } from "@/components/EstadoBadge";
import { AutoRefrescar } from "@/components/AutoRefrescar";
import { AccionesInforme } from "@/components/AccionesInforme";
import { TareasEditor } from "@/components/TareasEditor";
import { parsearOpciones } from "@/lib/guia";
import { EliminarInforme } from "@/components/EliminarInforme";
import { PresupuestosInforme } from "@/components/presupuestos/PresupuestosInforme";
import { TIPOS, tipoDe } from "@/lib/tipoInforme";

const SEVERIDAD: Record<string, string> = {
  info: "border-sky-200 bg-sky-50",
  atencion: "border-amber-200 bg-amber-50",
  critico: "border-red-200 bg-red-50",
};

export default async function InformePage({ params, searchParams }: PageProps<"/informes/[id]">) {
  const { id } = await params;
  const { presupuesto } = await searchParams;
  const { supabase, user, perfil } = await requerirUsuario();
  const { data: informe } = await supabase
    .from("informes")
    .select("*, obras(id, nombre, direccion, clickup_list_id), profiles(nombre, email)")
    .eq("id", id)
    .single();
  if (!informe) notFound();

  const obra = informe.obras as { id: string; nombre: string; direccion: string | null; clickup_list_id: string | null };
  const autor = informe.profiles as { nombre: string | null; email: string };
  const c = informe.contenido as ContenidoInforme | null;
  const tipo = tipoDe(informe.tipo);
  const T = TIPOS[tipo];
  const semanal = tipo === "semanal";

  const [{ data: archivos }, { data: tareas }, { data: perfiles }, { data: puede }, { data: ajustesGuia }] = await Promise.all([
    supabase.from("archivos").select("*").eq("informe_id", id).order("created_at"),
    supabase.from("tareas").select("*").eq("informe_id", id).order("created_at").returns<Tarea[]>(),
    supabase.from("profiles").select("id, nombre, email"),
    supabase.rpc("puede_editar", { o: obra.id }),
    supabase.from("ajustes").select("clave, valor").in("clave", ["opciones_guia", "mapa_obras"]),
  ]);
  const opcionesGuia = parsearOpciones(ajustesGuia?.find((a) => a.clave === "opciones_guia")?.valor);
  let obraClickUp = obra.nombre;
  try {
    obraClickUp =
      (JSON.parse(ajustesGuia?.find((a) => a.clave === "mapa_obras")?.valor ?? "{}") as Record<string, string>)[obra.nombre] ??
      obra.nombre;
  } catch {}

  const fotosArch = (archivos ?? []).filter((a) => a.tipo === "foto");
  const { data: firmadas } = fotosArch.length
    ? await supabase.storage.from("evidencias").createSignedUrls(fotosArch.map((f) => f.storage_path), 3600)
    : { data: [] };
  const fotos = (firmadas ?? []).map((f) => f.signedUrl ?? "");
  const audios = (archivos ?? []).filter((a) => a.tipo === "audio");
  // Parte semanal: trabajos agrupados por rubro
  const grupos = new Map<string, Tarea[]>();
  for (const t of (tareas ?? []).filter((x) => x.incluir)) {
    const r = t.rubro?.trim() || "Otros";
    grupos.set(r, [...(grupos.get(r) ?? []), t]);
  }
  const porRubro = [...grupos.entries()].sort(([a], [b]) => (a === "Otros" ? 1 : b === "Otros" ? -1 : a.localeCompare(b)));

  return (
    <div className="space-y-5">
      <div className="no-print">
        <Link href={`/obras/${obra.id}`} className="text-sm text-slate-500 hover:underline">← {obra.nombre}</Link>
      </div>

      <header className={`card bg-gradient-to-br text-white ${T.header}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className={`text-xs uppercase tracking-widest ${semanal ? "text-teal-300" : "text-orange-300"}`}>{T.nombre}</p>
            <h1 className="mt-1 text-2xl font-bold">{informe.titulo ?? c?.titulo ?? "Informe sin procesar"}</h1>
            <p className="mt-1 text-sm text-white/70">
              {obra.nombre}{obra.direccion ? ` · ${obra.direccion}` : ""}
            </p>
            <p className="text-sm text-white/70">
              {new Date(informe.created_at).toLocaleString("es-AR", { dateStyle: "long", timeStyle: "short" })} ·{" "}
              {autor?.nombre ?? autor?.email}
            </p>
          </div>
          <EstadoBadge estado={informe.estado} />
        </div>
      </header>

      <AccionesInforme
        informeId={id}
        estado={informe.estado}
        puedeEditar={!!puede}
        tieneLista={!!obra.clickup_list_id}
        semanal={semanal}
        pendientes={(tareas ?? []).filter((t) => t.incluir && !t.clickup_task_id).length}
        clickupUrl={informe.clickup_url ?? null}
        eliminar={
          perfil.rol === "admin" || informe.autor_id === user.id ? (
            <EliminarInforme id={id} obraId={obra.id} volver enClickUp={!!informe.clickup_task_id} />
          ) : null
        }
      />

      {informe.estado === "error" && (
        <div className="card border-red-200 bg-red-50 text-sm text-red-700">Error al procesar: {informe.error}</div>
      )}
      {informe.estado === "listo" && informe.error?.startsWith("ClickUp:") && (
        <div className="card border-amber-200 bg-amber-50 text-sm text-amber-800">
          No se pudo enviar solo a ClickUp ({informe.error.slice(8).trim()}). Probá con el botón &quot;Enviar a ClickUp&quot;.
        </div>
      )}
      {informe.estado === "procesando" && (
        <div className="card border-amber-200 bg-amber-50 text-sm text-amber-800">
          La IA está armando este informe. Se actualiza solo en unos minutos.
        </div>
      )}
      <AutoRefrescar activo={informe.estado === "procesando"} />

      {c && !semanal && (
        <>
          <section className="card space-y-2">
            <h2 className="text-lg font-semibold">Resumen</h2>
            <p className="whitespace-pre-line text-slate-700">{c.resumen}</p>
            {c.avance_general && (
              <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><b>Avance general:</b> {c.avance_general}</p>
            )}
          </section>

          {c.hallazgos.length > 0 && (
            <section className="card space-y-3">
              <h2 className="text-lg font-semibold">Hallazgos por rubro</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {c.hallazgos.map((h, i) => (
                  <div key={i} className={`rounded-xl border p-3 ${SEVERIDAD[h.severidad] ?? ""}`}>
                    <p className="text-xs font-bold uppercase tracking-wide text-slate-600">{h.rubro}</p>
                    <p className="text-sm text-slate-800">{h.descripcion}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {c.pendientes_y_riesgos.length > 0 && (
            <section className="card">
              <h2 className="mb-2 text-lg font-semibold">Pendientes y riesgos</h2>
              <ul className="list-disc space-y-1 pl-5 text-slate-700">
                {c.pendientes_y_riesgos.map((p, i) => <li key={i}>{p}</li>)}
              </ul>
            </section>
          )}
        </>
      )}

      {fotos.length > 0 && (
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">Registro fotográfico</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {fotos.map((url, i) => {
              const obs = c?.observaciones_fotos.find((o) => o.foto === i + 1);
              return (
                <figure key={i} className="overflow-hidden rounded-xl border border-slate-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Foto ${i + 1}`} className="aspect-video w-full object-cover" />
                  <figcaption className="p-2 text-sm text-slate-600"><b>Foto {i + 1}.</b> {obs?.descripcion}</figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      )}

      {semanal && (
        <section className="card space-y-4">
          <h2 className="text-lg font-semibold">Trabajos realizados</h2>
          {!porRubro.length && <p className="text-sm text-slate-500">Sin trabajos cargados.</p>}
          {porRubro.map(([rubro, lista]) => (
            <div key={rubro}>
              <h3 className="mb-1 border-b border-slate-200 pb-1 text-sm font-bold uppercase tracking-wide text-teal-700">{rubro}</h3>
              <ul className="list-disc space-y-1 pl-5 text-slate-800">
                {lista.map((t) => (
                  <li key={t.id}>
                    {t.titulo}
                    {(t.cantidad != null || t.ubicacion || t.subobra) && (
                      <span className="text-sm text-slate-500">
                        {" "}· {[t.cantidad != null ? `${t.cantidad} ${t.unidad ?? ""}`.trim() : "", t.subobra, t.ubicacion].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}

      {semanal ? (
        <details className="card no-print">
          <summary className="cursor-pointer font-semibold">✏️ Editar trabajos</summary>
          <div className="mt-3">
            <TareasEditor
            informeId={id}
            obraId={obra.id}
            obraNombre={obra.nombre}
            tareasIniciales={tareas ?? []}
            perfiles={(perfiles ?? []).map((p) => ({ id: p.id, nombre: p.nombre ?? p.email, email: p.email ?? "" }))}
            opciones={opcionesGuia}
            obraClickUp={obraClickUp}
            puedeEditar={!!puede}
            fotos={fotos}
            titulo={informe.titulo ?? c?.titulo ?? ""}
            enClickUp={!!informe.clickup_task_id}
            semanal={semanal}
        />
          </div>
        </details>
      ) : (
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">Tareas a ejecutar</h2>
          <TareasEditor
          informeId={id}
          obraId={obra.id}
          obraNombre={obra.nombre}
          tareasIniciales={tareas ?? []}
          perfiles={(perfiles ?? []).map((p) => ({ id: p.id, nombre: p.nombre ?? p.email, email: p.email ?? "" }))}
          opciones={opcionesGuia}
          obraClickUp={obraClickUp}
          puedeEditar={!!puede}
          fotos={fotos}
          titulo={informe.titulo ?? c?.titulo ?? ""}
          enClickUp={!!informe.clickup_task_id}
          semanal={semanal}
        />
        </section>
      )}

      {!semanal && (
        <PresupuestosInforme
          supabase={supabase}
          informeId={id}
          obra={obra.nombre}
          puedeEditar={!!puede}
          abierto={typeof presupuesto === "string" ? presupuesto : undefined}
        />
      )}

      {c && !semanal && c.proximos_pasos.length > 0 && (
        <section className="card">
          <h2 className="mb-2 text-lg font-semibold">Próximos pasos</h2>
          <ol className="list-decimal space-y-1 pl-5 text-slate-700">
            {c.proximos_pasos.map((p, i) => <li key={i}>{p}</li>)}
          </ol>
        </section>
      )}

      {(audios.length > 0 || informe.notas) && (
        <details className="card no-print">
          <summary className="cursor-pointer font-semibold">Material original (transcripciones y notas)</summary>
          <div className="mt-3 space-y-3 text-sm text-slate-700">
            {informe.notas && <p><b>Notas:</b> {informe.notas}</p>}
            {audios.map((a, i) => (
              <p key={a.id} className="whitespace-pre-line"><b>Audio {i + 1}:</b> {a.transcripcion ?? "(sin transcribir)"}</p>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
