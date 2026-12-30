import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirSesion, requerirUsuario } from "@/lib/auth";
import type { ContenidoInforme, Tarea } from "@/lib/tipos";
import { BotonDrive } from "@/components/drive/BotonDrive";
import { documentoDe } from "@/lib/drive/documentos";
import { originalesDe } from "@/lib/drive/medios";
import { driveActivo } from "@/lib/drive/conexion";
import { EstadoBadge } from "@/components/EstadoBadge";
import { AutoRefrescar } from "@/components/AutoRefrescar";
import { AsignarObra } from "@/components/AsignarObra";
import { AccionesInforme } from "@/components/AccionesInforme";
import { TareasEditor } from "@/components/TareasEditor";
import { opcionesVigentes } from "@/lib/desplegables";
import { parsearOpciones } from "@/lib/guia";
import { EliminarInforme } from "@/components/EliminarInforme";
import { SugerirPrecios } from "@/components/presupuestos/SugerirPrecio";
import { PresupuestosInforme } from "@/components/presupuestos/PresupuestosInforme";
import { ajustesGuia } from "@/lib/presupuestos/datosPedido";
import { urlFoto } from "@/lib/fotos";
import { puedeEditar, puedeVer, sectorDe } from "@/lib/permisos";
import { TIPOS, tipoDe } from "@/lib/tipoInforme";

export const maxDuration = 300; // guardar en Drive o mandar toda una visita a ClickUp puede tardar

const SEVERIDAD: Record<string, string> = {
  info: "border-sky-200 bg-sky-50",
  atencion: "border-amber-200 bg-amber-50",
  critico: "border-red-200 bg-red-50",
};

export default async function InformePage({ params, searchParams }: PageProps<"/informes/[id]">) {
  const { id } = await params;
  const { presupuesto, dudas, encargado } = await searchParams;
  const dudasEnviadas = Number(dudas) || 0;
  const { supabase, user } = await requerirSesion();
  // Una sola consulta, que también dice de qué lista de ClickUp leer los desplegables mientras carga el resto
  const consulta = supabase
    .from("informes")
    .select("*, obras(id, nombre, direccion, clickup_list_id), profiles(nombre, email)")
    .eq("id", id)
    .single()
    .then((r) => r);
  const guiaGuardada = ajustesGuia(supabase);
  const desplegables = Promise.all([consulta, guiaGuardada]).then(([{ data }, ajustes]) =>
    opcionesVigentes(
      parsearOpciones(ajustes?.find((a) => a.clave === "opciones_guia")?.valor),
      (data?.obras as { clickup_list_id: string | null } | null | undefined)?.clickup_list_id,
    ),
  );
  const [{ perfil }, { data: informe }, { data: archivos }, { data: tareas }, { data: perfiles }, { data: permisos }, guia, drive, opcionesGuia, originales] = await Promise.all([
    requerirUsuario(),
    consulta,
    supabase.from("archivos").select("*").eq("informe_id", id).order("created_at"),
    supabase.from("tareas").select("*").eq("informe_id", id).order("created_at").returns<Tarea[]>(),
    supabase.from("profiles").select("id, nombre, email"),
    supabase.from("obra_miembros").select("obra_id").eq("user_id", user.id).eq("permiso", "editor"),
    guiaGuardada,
    Promise.all([driveActivo("informe"), driveActivo("parte")]),
    desplegables,
    originalesDe(id),
  ]);
  if (!informe) notFound();

  const obra = informe.obras as { id: string; nombre: string; direccion: string | null; clickup_list_id: string | null } | null;
  const { data: obrasActivas } = obra ? { data: null } : await supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre");
  const autor = informe.profiles as { nombre: string | null; email: string };
  const c = informe.contenido as ContenidoInforme | null;
  const tipo = tipoDe(informe.tipo);
  const T = TIPOS[tipo];
  const semanal = tipo === "semanal";
  const [tipoDrive, idDrive] = documentoDe(informe);

  const sector = sectorDe(tipo);
  if (!puedeVer(perfil, sector)) notFound();
  const editaSector = puedeEditar(perfil, sector);
  // Mismo criterio que puede_editar_informe en la base
  const puede = editaSector && (perfil.rol === "admin" || !!(obra ? permisos?.some((m) => m.obra_id === obra.id) : informe.autor_id === user.id));
  const nombreObra = obra?.nombre ?? "";
  let obraClickUp = nombreObra;
  try {
    obraClickUp =
      (JSON.parse(guia?.find((a) => a.clave === "mapa_obras")?.valor ?? "{}") as Record<string, string>)[nombreObra] ??
      nombreObra;
  } catch {}

  const fotos = (archivos ?? []).filter((a) => a.tipo === "foto").map((a) => urlFoto(a.storage_path));
  const audios = (archivos ?? []).filter((a) => a.tipo === "audio");
  // Los originales en Google los puede abrir solo la cuenta conectada (o con quien se comparta)
  const enGoogle = perfil.rol === "admin" ? originales : new Map<string, { destino: string; enlace: string }>();
  const fotosEnGoogle = (archivos ?? []).filter((a) => a.tipo === "foto").flatMap((a, i) => (enGoogle.has(a.id) ? [{ numero: i + 1, ...enGoogle.get(a.id)! }] : []));

  return (
    <div className="space-y-5">
      <div className="no-print">
        <Link href={obra ? `/obras/${obra.id}` : "/obras"} className="text-sm text-slate-500 hover:underline">← {obra?.nombre ?? "Obras"}</Link>
      </div>

      <header className={`card bg-gradient-to-br text-white ${T.header}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className={`text-xs uppercase tracking-widest ${semanal ? "text-teal-300" : "text-orange-300"}`}>{T.nombre}</p>
            <h1 className="mt-1 text-2xl font-bold">{informe.titulo ?? c?.titulo ?? "Informe sin procesar"}</h1>
            <p className="mt-1 text-sm text-white/70">
              {obra?.nombre ?? "Sin obra"}{obra?.direccion ? ` · ${obra.direccion}` : ""}
            </p>
            <p className="text-sm text-white/70">
              {new Date(informe.created_at).toLocaleString("es-AR", { dateStyle: "long", timeStyle: "short" })} ·{" "}
              {autor?.nombre ?? autor?.email}
            </p>
          </div>
          <EstadoBadge estado={informe.estado} />
        </div>
      </header>

      {dudasEnviadas > 0 && (
        <p role="status" className="no-print rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
          {dudasEnviadas === 1 ? "La duda para la semana próxima ya está en ClickUp." : `Las ${dudasEnviadas} dudas para la semana próxima ya están en ClickUp.`} No forman parte de este parte.
          {encargado === "no" && " Quedaron sin Encargado: en ClickUp no hay ninguno que se llame como tu usuario."}
        </p>
      )}

      {!obra && puede && <AsignarObra informeId={id} obras={(obrasActivas ?? []).filter((o) => perfil.rol === "admin" || permisos?.some((m) => m.obra_id === o.id))} semanal={semanal} esperando={informe.estado === "procesando"} />}

      <AccionesInforme
        informeId={id}
        estado={informe.estado}
        puedeEditar={puede}
        sinObra={!obra}
        tieneLista={!!obra?.clickup_list_id}
        semanal={semanal}
        pendientes={(tareas ?? []).filter((t) => t.incluir && !t.clickup_task_id).length}
        clickupUrl={informe.clickup_url ?? null}
        drive={drive[semanal ? 1 : 0] && informe.estado === "listo" ? <BotonDrive tipo={tipoDrive} id={idDrive} /> : null}
        eliminar={
          perfil.rol === "admin" || (informe.autor_id === user.id && editaSector) ? (
            <EliminarInforme id={id} obraId={obra?.id ?? null} volver enClickUp={!!informe.clickup_task_id} />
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
        <div className={c.hallazgos.length || c.pendientes_y_riesgos.length ? "grid gap-5 xl:grid-cols-2" : ""}>
          <section className="card space-y-2">
            <h2 className="text-lg font-semibold">Resumen</h2>
            <p className="whitespace-pre-line text-slate-700">{c.resumen}</p>
            {c.avance_general && (
              <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><b>Avance general:</b> {c.avance_general}</p>
            )}
          </section>

          {(c.hallazgos.length > 0 || c.pendientes_y_riesgos.length > 0) && (
          <div className="space-y-5">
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
          </div>
          )}
        </div>
      )}

      {fotos.length > 0 && (
        <section className="card space-y-3">
          <h2 className="text-lg font-semibold">Registro fotográfico</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {fotos.map((url, i) => {
              const obs = c?.observaciones_fotos.find((o) => o.foto === i + 1);
              return (
                <figure key={i} className="overflow-hidden rounded-xl border border-slate-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={`Foto ${i + 1}`} loading="lazy" decoding="async" className="aspect-video w-full object-cover" />
                  <figcaption className="p-2 text-sm text-slate-600"><b>Foto {i + 1}.</b> {obs?.descripcion}</figcaption>
                </figure>
              );
            })}
          </div>
        </section>
      )}

      <section className="card space-y-3">
        <div>
          <h2 className="text-lg font-semibold">{semanal ? "Trabajos realizados" : "Tareas a ejecutar"}</h2>
          {!!tareas?.length && (
            <p className="no-print text-sm text-slate-500">Tocá {semanal ? "un trabajo" : "una tarea"} para {puede ? "editar sus datos" : "ver el detalle"} o sugerir un precio.</p>
          )}
        </div>
        <SugerirPrecios sector={semanal ? "parte" : "informe"} origen={[informe.titulo ?? T.nombre, nombreObra].filter(Boolean).join(" · ")}>
        <TareasEditor
          informeId={id}
          obraId={obra?.id ?? null}
          obraNombre={obra?.nombre ?? "Sin obra"}
          tareasIniciales={tareas ?? []}
          perfiles={(perfiles ?? []).map((p) => ({ id: p.id, nombre: p.nombre ?? p.email, email: p.email ?? "" }))}
          opciones={opcionesGuia}
          obraClickUp={obraClickUp}
          puedeEditar={puede}
          fotos={fotos}
          titulo={informe.titulo ?? c?.titulo ?? ""}
          enClickUp={!!informe.clickup_task_id}
          semanal={semanal}
        />
        </SugerirPrecios>
      </section>

      {!semanal && puedeVer(perfil, "presupuestos") && (
        <Suspense fallback={<section id="presupuestos" className="card no-print scroll-mt-20 text-sm text-slate-500">Cargando presupuestos…</section>}>
          <PresupuestosInforme
            supabase={supabase}
            informeId={id}
            obra={nombreObra}
            puedeEditar={puede && puedeEditar(perfil, "presupuestos")}
            abierto={typeof presupuesto === "string" ? presupuesto : undefined}
          />
        </Suspense>
      )}

      {c && !semanal && c.proximos_pasos.length > 0 && (
        <section className="card">
          <h2 className="mb-2 text-lg font-semibold">Próximos pasos</h2>
          <ol className="list-decimal space-y-1 pl-5 text-slate-700">
            {c.proximos_pasos.map((p, i) => <li key={i}>{p}</li>)}
          </ol>
        </section>
      )}

      {(audios.length > 0 || informe.notas || fotosEnGoogle.length > 0) && (
        <details className="card no-print">
          <summary className="cursor-pointer font-semibold">Material original (transcripciones y notas)</summary>
          <div className="mt-3 space-y-3 text-sm text-slate-700">
            {informe.notas && <p><b>Notas:</b> {informe.notas}</p>}
            {audios.map((a, i) => (
              <p key={a.id} className="whitespace-pre-line"><b>Audio {i + 1}:</b> {a.transcripcion ?? "(sin transcribir)"}
                {enGoogle.has(a.id) && <> <a href={enGoogle.get(a.id)!.enlace} target="_blank" rel="noreferrer" className="font-semibold text-celeste hover:underline">Escuchar en Drive ↗</a></>}
              </p>
            ))}
            {fotosEnGoogle.length > 0 && (
              <p className="flex flex-wrap gap-x-3 gap-y-1">
                <b>{fotosEnGoogle[0].destino === "fotos" ? "Fotos originales en Google Fotos:" : "Fotos originales en Drive:"}</b>
                {fotosEnGoogle.map((f) => (
                  <a key={f.numero} href={f.enlace} target="_blank" rel="noreferrer" className="font-semibold text-celeste hover:underline">Foto {f.numero} ↗</a>
                ))}
              </p>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
