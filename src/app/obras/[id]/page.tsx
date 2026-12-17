import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import { EstadoBadge } from "@/components/EstadoBadge";

type Agrupar = "ninguno" | "dia" | "semana" | "mes" | "autor" | "estado";

const ZONA = "America/Argentina/Buenos_Aires";

function claveFecha(iso: string, modo: "dia" | "semana" | "mes") {
  const d = new Date(iso);
  if (modo === "mes") {
    const t = d.toLocaleDateString("es-AR", { month: "long", year: "numeric", timeZone: ZONA });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  if (modo === "dia") {
    const t = d.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: ZONA });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  // Semana: desde el lunes
  const local = new Date(d.toLocaleString("en-US", { timeZone: ZONA }));
  const lunes = new Date(local);
  lunes.setDate(local.getDate() - ((local.getDay() + 6) % 7));
  const domingo = new Date(lunes);
  domingo.setDate(lunes.getDate() + 6);
  const f = (x: Date) => x.toLocaleDateString("es-AR", { day: "numeric", month: "short" });
  return `Semana del ${f(lunes)} al ${f(domingo)} ${domingo.getFullYear()}`;
}

export default async function ObraPage({ params, searchParams }: PageProps<"/obras/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const valor = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const agrupar = (["ninguno", "dia", "semana", "mes", "autor", "estado"].includes(valor("agrupar"))
    ? valor("agrupar")
    : "ninguno") as Agrupar;
  const orden = valor("orden") === "antiguos" ? "antiguos" : "recientes";
  const desde = valor("desde");
  const hasta = valor("hasta");
  const autorFiltro = valor("autor");
  const buscar = valor("q").trim();

  const { supabase } = await requerirUsuario();
  const { data: obra } = await supabase.from("obras").select("*").eq("id", id).single();
  if (!obra) notFound();

  let consulta = supabase
    .from("informes")
    .select("id, titulo, estado, created_at, autor_id, profiles(nombre, email), tareas(count)")
    .eq("obra_id", id)
    .order("created_at", { ascending: orden === "antiguos" });
  if (desde) consulta = consulta.gte("created_at", `${desde}T00:00:00-03:00`);
  if (hasta) consulta = consulta.lte("created_at", `${hasta}T23:59:59-03:00`);
  if (autorFiltro) consulta = consulta.eq("autor_id", autorFiltro);
  if (buscar) consulta = consulta.ilike("titulo", `%${buscar}%`);
  const { data: informes } = await consulta;

  const { data: autores } = await supabase.from("profiles").select("id, nombre, email").order("nombre");

  const filas = (informes ?? []).map((i) => {
    const autor = i.profiles as unknown as { nombre: string | null; email: string } | null;
    return {
      ...i,
      autorNombre: autor?.nombre ?? autor?.email ?? "Sin autor",
      nTareas: (i.tareas as unknown as { count: number }[])[0]?.count ?? 0,
    };
  });

  const grupos = new Map<string, typeof filas>();
  for (const f of filas) {
    const clave =
      agrupar === "ninguno"
        ? ""
        : agrupar === "autor"
          ? f.autorNombre
          : agrupar === "estado"
            ? f.estado.charAt(0).toUpperCase() + f.estado.slice(1)
            : claveFecha(f.created_at, agrupar);
    grupos.set(clave, [...(grupos.get(clave) ?? []), f]);
  }

  const hayFiltros = desde || hasta || autorFiltro || buscar || agrupar !== "ninguno" || orden !== "recientes";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-slate-500 hover:underline">← Obras</Link>
          <h1 className="text-2xl font-bold">{obra.nombre}</h1>
          {obra.direccion && <p className="text-slate-500">{obra.direccion}</p>}
        </div>
        <Link href={`/obras/${id}/nuevo`} className="btn-primary">+ Nuevo informe</Link>
      </div>

      <form className="card grid gap-3 sm:grid-cols-3 lg:grid-cols-6" method="get">
        <div>
          <label className="label">Agrupar por</label>
          <select name="agrupar" defaultValue={agrupar} className="input">
            <option value="ninguno">Sin agrupar</option>
            <option value="dia">Día</option>
            <option value="semana">Semana</option>
            <option value="mes">Mes</option>
            <option value="autor">Autor</option>
            <option value="estado">Estado</option>
          </select>
        </div>
        <div>
          <label className="label">Orden</label>
          <select name="orden" defaultValue={orden} className="input">
            <option value="recientes">Más recientes primero</option>
            <option value="antiguos">Más antiguos primero</option>
          </select>
        </div>
        <div>
          <label className="label">Desde</label>
          <input type="date" name="desde" defaultValue={desde} className="input" />
        </div>
        <div>
          <label className="label">Hasta</label>
          <input type="date" name="hasta" defaultValue={hasta} className="input" />
        </div>
        <div>
          <label className="label">Autor</label>
          <select name="autor" defaultValue={autorFiltro} className="input">
            <option value="">Todos</option>
            {autores?.map((a) => <option key={a.id} value={a.id}>{a.nombre ?? a.email}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Buscar</label>
          <input name="q" defaultValue={buscar} placeholder="Título..." className="input" />
        </div>
        <div className="flex gap-2 sm:col-span-3 lg:col-span-6">
          <button className="btn-primary">Aplicar</button>
          {hayFiltros && <Link href={`/obras/${id}`} className="btn-secondary">Limpiar</Link>}
          <span className="ml-auto self-center text-sm text-slate-500">{filas.length} informes</span>
        </div>
      </form>

      {!filas.length && (
        <div className="card text-slate-600">
          {hayFiltros ? "No hay informes con esos filtros." : "Todavía no hay informes en esta obra."}
        </div>
      )}

      {[...grupos.entries()].map(([clave, lista]) => (
        <section key={clave || "todos"} className="space-y-3">
          {clave && (
            <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
              {clave}
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">{lista.length}</span>
            </h2>
          )}
          {lista.map((i) => (
            <Link key={i.id} href={`/informes/${i.id}`} className="card flex items-center gap-4 hover:border-orange-300">
              <div className="flex-1">
                <p className="font-semibold">{i.titulo ?? "Informe sin procesar"}</p>
                <p className="text-xs text-slate-500">
                  {new Date(i.created_at).toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short", timeZone: ZONA })} ·{" "}
                  {i.autorNombre} · {i.nTareas} tareas
                </p>
              </div>
              <EstadoBadge estado={i.estado} />
            </Link>
          ))}
        </section>
      ))}
    </div>
  );
}
