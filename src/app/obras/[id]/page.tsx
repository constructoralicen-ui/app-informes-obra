import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requerirSesion, requerirUsuario } from "@/lib/auth";
import { EstadoBadge } from "@/components/EstadoBadge";
import { AutoRefrescar } from "@/components/AutoRefrescar";
import { EliminarInforme } from "@/components/EliminarInforme";
import { CompartirPdf } from "@/components/CompartirPdf";
import { PresupuestosObra, type PresupuestoDeObra } from "@/components/presupuestos/PresupuestosObra";
import { COLUMNAS_LISTA, ComparativasPorRubro, type FilaComparativa } from "@/components/comparativas/ListaComparativas";
import { NuevaComparativa } from "@/components/comparativas/NuevaComparativa";
import { driveActivo } from "@/lib/drive/conexion";
import { esCelular } from "@/lib/dispositivo";
import { faltaMigracion } from "@/lib/comparativas/datos";
import { puedeEditar, puedeVer, puedeVerObras, sectorDe } from "@/lib/permisos";
import { TIPOS, tipoDe } from "@/lib/tipoInforme";

const ZONA = "America/Argentina/Buenos_Aires";
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export default async function ObraPage({ params, searchParams }: PageProps<"/obras/[id]">) {
  const { id } = await params;
  const pestana = (await searchParams).ver;
  const enPresupuestos = pestana === "presupuestos";
  const enComparativas = pestana === "comparativas";
  /** Pestañas de costos: usan el sector Presupuestos en lugar del de informes o partes. */
  const enCostos = enPresupuestos || enComparativas;
  const { supabase, user } = await requerirSesion();
  const presupuestosDeObra = supabase.from("pres_presupuestos");
  const comparativasDeObra = supabase.from("comp_comparativas");
  const [{ perfil }, { data: obra }, { data: informes }, { data: presupuestos, count: nPresupuestos }, { data: permiso }, { data: comparativas, count: nComparativas, error: eComparativas }, celular, drive] = await Promise.all([
    requerirUsuario(),
    supabase.from("obras").select("*").eq("id", id).single(),
    supabase
      .from("informes")
      .select("id, titulo, estado, error, clickup_task_id, created_at, autor_id, tipo, tanda_id, tanda_orden, tandas(titulo), profiles(nombre, email), tareas(count), fotos:archivos(count)")
      .eq("fotos.tipo", "foto")
      .eq("obra_id", id)
      .order("created_at", { ascending: false }),
    // El detalle solo hace falta en su pestaña; en las otras alcanza con la cantidad
    enPresupuestos
      ? presupuestosDeObra
          .select("*, profiles(nombre, email), pres_items(cantidad, precio_material, precio_mano_obra)", { count: "exact" })
          .eq("obra_id", id)
          .order("updated_at", { ascending: false })
          .returns<PresupuestoDeObra[]>()
      : presupuestosDeObra.select("id", { count: "exact", head: true }).eq("obra_id", id).returns<PresupuestoDeObra[]>(),
    supabase.from("obra_miembros").select("permiso").eq("obra_id", id).eq("user_id", user.id).maybeSingle(),
    enComparativas
      ? comparativasDeObra
          .select(COLUMNAS_LISTA, { count: "exact" })
          .eq("obra_id", id)
          .order("fecha", { ascending: false })
          .order("created_at", { ascending: false })
          .returns<FilaComparativa[]>()
      : comparativasDeObra.select("id", { count: "exact", head: true }).eq("obra_id", id).returns<FilaComparativa[]>(),
    esCelular(),
    enComparativas && driveActivo("comparativa"),
  ]);
  if (!obra) notFound();
  const vePresupuestos = puedeVer(perfil, "presupuestos");
  if (enCostos ? !vePresupuestos : !puedeVerObras(perfil)) redirect("/");
  const tipos = (["visita", "semanal"] as const).filter((tp) => puedeVer(perfil, sectorDe(tp)));
  // Sin acceso a los informes de visita, la obra abre en los partes
  const ver = tipos.find((tp) => tp === tipoDe(pestana)) ?? tipos[0] ?? "visita";
  const T = TIPOS[ver];
  const editaObra = perfil.rol === "admin" || permiso?.permiso === "editor";
  const carga = tipos.filter((tp) => editaObra && puedeEditar(perfil, sectorDe(tp)));

  const armaComparativas = !celular && puedeEditar(perfil, "presupuestos");

  const cuenta = (tp: string) => (informes ?? []).filter((i) => (i.tipo ?? "visita") === tp).length;
  const filas = (informes ?? []).filter((i) => (i.tipo ?? "visita") === ver).map((i) => {
    const autor = i.profiles as unknown as { nombre: string | null; email: string } | null;
    const d = new Date(i.created_at);
    return {
      ...i,
      autorNombre: autor?.nombre ?? autor?.email ?? "Sin autor",
      tandaTitulo: (i.tandas as unknown as { titulo: string | null } | null)?.titulo ?? null,
      nTareas: (i.tareas as unknown as { count: number }[])[0]?.count ?? 0,
      nFotos: (i.fotos as unknown as { count: number }[])[0]?.count ?? 0,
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

  /** Agrupa los informes de un día por tanda (lo que se mandó junto en una carga). */
  function porTanda(lista: Fila[]) {
    const grupos: { clave: string; tanda: boolean; items: Fila[] }[] = [];
    for (const f of lista) {
      const g = f.tanda_id ? grupos.find((x) => x.clave === f.tanda_id) : undefined;
      if (g) g.items.push(f);
      else grupos.push({ clave: f.tanda_id ?? f.id, tanda: !!f.tanda_id, items: [f] });
    }
    for (const g of grupos) g.items.sort((a, b) => a.created_at.localeCompare(b.created_at));
    return grupos;
  }

  /** Ver todo junto (en pantalla) y compartir o descargar el PDF de ese nivel. */
  const acciones = (consulta: string) => {
    const q = `${consulta}${ver === "semanal" ? "&tipo=semanal" : ""}`;
    return (
      <span className="flex shrink-0 items-center gap-1">
        <Link href={`/obras/${id}/ver?${q}`} title="Ver todo junto" className="rounded-lg border border-slate-300 bg-panel px-2 py-1 text-sm hover:border-slate-400">👁</Link>
        <CompartirPdf url={`/api/obras/${id}/pdf?${q}`} compacto />
      </span>
    );
  };

  const fila = (i: Fila, sangria: string) => (
    <div key={i.id} className={`card relative flex items-center gap-3 py-3 max-sm:px-4 hover:border-orange-300 ${sangria}`}>
      <Link href={`/informes/${i.id}`} className="min-w-0 flex-1 after:absolute after:inset-0 after:rounded-2xl">
        <div>
          <p className="break-words font-semibold">{i.titulo ?? "Informe sin procesar"}</p>
          <p className="text-xs text-slate-500">
            {new Date(i.created_at).toLocaleTimeString("es-AR", { timeStyle: "short", timeZone: ZONA })} ·{" "}
            {i.autorNombre} · {plural(i.nTareas, ver === "semanal" ? "trabajo" : "tarea", ver === "semanal" ? "trabajos" : "tareas")}
            {i.clickup_task_id && <span className="text-emerald-700"> · ✓ en ClickUp</span>}
            {i.estado === "listo" && i.error?.startsWith("ClickUp:") && <span className="text-red-600"> · falta enviar a ClickUp</span>}
          </p>
        </div>
      </Link>
      {/* En el celular van una debajo de la otra, para dejarle el ancho al texto */}
      <span className="pointer-events-none relative z-10 flex shrink-0 items-center gap-1 *:pointer-events-auto max-sm:flex-col sm:gap-2">
        <span className="pointer-events-none! flex"><EstadoBadge estado={i.estado} /></span>
        {i.estado === "listo" && <CompartirPdf informeId={i.id} compacto vertical conFotos={ver === "semanal"} />}
        {(perfil.rol === "admin" || (i.autor_id === user.id && puedeEditar(perfil, sectorDe(ver)))) && (
          <EliminarInforme id={i.id} obraId={id} chico enClickUp={!!i.clickup_task_id} />
        )}
      </span>
    </div>
  );

  const procesando = filas.filter((f) => f.estado === "procesando").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={enCostos ? "/obras" : `/obras?tipo=${ver}`} className="text-sm text-slate-500 hover:underline">← Obras</Link>
          <h1 className="text-2xl font-bold">{obra.nombre}</h1>
          {obra.direccion && <p className="text-slate-500">{obra.direccion}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {carga.map((tp) => (
            <Link key={tp} href={`/obras/${id}/nuevo${tp === "semanal" ? "?tipo=semanal" : ""}`} className={`btn ${TIPOS[tp].boton}`}>+ {TIPOS[tp].nombre}</Link>
          ))}
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto overflow-y-hidden border-b border-slate-200 *:shrink-0">
        {tipos.map((tp) => (
          <Link
            key={tp}
            href={tp === "visita" ? `/obras/${id}` : `/obras/${id}?ver=semanal`}
            className={`-mb-px rounded-t-lg border-b-4 px-4 py-2 text-sm font-semibold ${
              ver === tp && !enCostos ? (tp === "semanal" ? "border-teal-600 text-teal-700" : "border-orange-600 text-orange-700") : "border-transparent text-slate-500"
            }`}
          >
            {TIPOS[tp].plural} ({cuenta(tp)})
          </Link>
        ))}
        {vePresupuestos && <Link
          href={`/obras/${id}?ver=presupuestos`}
          className={`-mb-px rounded-t-lg border-b-4 px-4 py-2 text-sm font-semibold ${enPresupuestos ? "border-celeste text-celeste" : "border-transparent text-slate-500"}`}
        >
          Presupuestos ({nPresupuestos ?? 0})
        </Link>}
        {vePresupuestos && <Link
          href={`/obras/${id}?ver=comparativas`}
          className={`-mb-px rounded-t-lg border-b-4 px-4 py-2 text-sm font-semibold ${enComparativas ? "border-celeste text-celeste" : "border-transparent text-slate-500"}`}
        >
          Comparativas ({nComparativas ?? 0})
        </Link>}
      </div>

      {enPresupuestos && <PresupuestosObra lista={presupuestos ?? []} />}
      {enComparativas && (
        <div className="space-y-4">
          {armaComparativas && editaObra && !eComparativas && <NuevaComparativa obraId={id} />}
          {eComparativas && <p className="card text-sm text-amber-800">{faltaMigracion(eComparativas) ? "Falta ejecutar la migración 026 en Supabase." : eComparativas.message}</p>}
          {!eComparativas && !comparativas?.length && <div className="card text-slate-600">Todavía no hay comparativas en esta obra.</div>}
          <ComparativasPorRubro drive={drive} lista={comparativas ?? []} editable={(c) => armaComparativas && (editaObra || c.autor_id === user.id)} />
        </div>
      )}

      <AutoRefrescar activo={procesando > 0} />
      {procesando > 0 && (
        <div className="card flex items-center gap-3 border-amber-200 bg-amber-50 text-sm text-amber-800">
          <span className="h-3 w-3 animate-ping rounded-full bg-amber-500" />
          La IA está armando {procesando === 1 ? "1 informe" : `${procesando} informes`} y {procesando === 1 ? "lo manda" : "los manda"} solo a ClickUp.
          Van a ir apareciendo acá; podés cerrar la app.
        </div>
      )}

      {!enCostos && !filas.length && <div className="card text-slate-600">Todavía no hay {T.plural.toLowerCase()} en esta obra.</div>}

      {!enCostos && [...meses.entries()].map(([mes, dias]) => {
        const todos = [...dias.values()].flat();
        const nombreMes = mayuscula(
          new Date(`${mes}-15T12:00:00-03:00`).toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: ZONA }),
        );
        return (
          <details key={mes} className="group/mes space-y-3">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
              <span className="transition-transform group-open/mes:rotate-90">▶</span>
              <span className="flex-1 text-lg font-semibold">{nombreMes}</span>
              <span className="hidden text-xs text-white/70 sm:inline">
                {ver === "semanal" ? plural(todos.length, "parte", "partes") : `${plural(dias.size, "visita", "visitas")} · ${plural(todos.length, "informe", "informes")}`}
              </span>
              {acciones(`mes=${mes}`)}
            </summary>

            {[...dias.entries()].map(([dia, lista]) => {
              const nombreDia = mayuscula(
                new Date(`${dia}T12:00:00-03:00`).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", timeZone: ZONA }),
              );
              return (
                <details key={dia} className="group/dia ml-2 space-y-2 sm:ml-4">
                  <summary className={`card flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden ${ver === "semanal" ? "border-teal-200 bg-teal-50 hover:border-teal-400" : "border-orange-200 bg-orange-50 hover:border-orange-400"}`}>
                    <span className={`transition-transform group-open/dia:rotate-90 ${ver === "semanal" ? "text-teal-700" : "text-orange-700"}`}>▶</span>
                    <div className="flex-1">
                      <p className="font-semibold">{ver === "semanal" ? "Cargado el" : "Visita del"} {nombreDia.charAt(0).toLowerCase() + nombreDia.slice(1)}</p>
                      <p className="text-xs text-slate-600">
                        {plural(lista.length, ver === "semanal" ? "parte" : "informe", ver === "semanal" ? "partes" : "informes")} · {plural(lista.reduce((n, f) => n + f.nTareas, 0), ver === "semanal" ? "trabajo" : "tarea", ver === "semanal" ? "trabajos" : "tareas")}
                      </p>
                    </div>
                    {acciones(`dia=${dia}`)}
                  </summary>
                  {porTanda(lista).map((g) =>
                    !g.tanda ? (
                      fila(g.items[0], "ml-4 sm:ml-8")
                    ) : (
                      <details key={g.clave} className="group/tanda ml-4 space-y-2 sm:ml-8">
                        <summary className="card flex cursor-pointer list-none items-center gap-3 border-orange-300 py-3 [&::-webkit-details-marker]:hidden">
                          <span className="text-orange-700 transition-transform group-open/tanda:rotate-90">▶</span>
                          <div className="flex-1">
                            <p className="font-semibold">{g.items[0].tandaTitulo ?? `Informe de visita (${g.items[0].autorNombre})`}</p>
                            <p className="text-xs text-slate-500">
                              {plural(g.items.reduce((n, f) => n + f.nFotos, 0), "foto", "fotos")} · {plural(g.items.reduce((n, f) => n + f.nTareas, 0), "tarea", "tareas")}
                              {g.items.some((f) => f.estado === "procesando") && <span className="text-amber-700"> · procesando…</span>}
                            </p>
                          </div>
                          {acciones(`tanda=${g.clave}`)}
                        </summary>
                        {g.items.map((i) => fila(i, "ml-4 sm:ml-6"))}
                      </details>
                    ),
                  )}
                </details>
              );
            })}
          </details>
        );
      })}
    </div>
  );
}
