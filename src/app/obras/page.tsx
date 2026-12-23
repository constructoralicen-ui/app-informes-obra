import Link from "next/link";
import { redirect } from "next/navigation";
import { requerirSesion, requerirUsuario } from "@/lib/auth";
import { CLIENTES, clienteDe } from "@/lib/clientes";
import { AutoRefrescar } from "@/components/AutoRefrescar";
import { EstadoBadge } from "@/components/EstadoBadge";
import { puedeEditar, puedeVer, puedeVerObras, sectorDe } from "@/lib/permisos";
import { TIPOS, tipoDe } from "@/lib/tipoInforme";

/** Lista de obras. Con ?tipo=visita o ?tipo=semanal (desde el inicio) muestra solo lo de ese tipo. */
export default async function ObrasPage({ searchParams }: PageProps<"/obras">) {
  const elegido = (await searchParams).tipo;
  const tipo = elegido ? tipoDe(elegido) : null;
  const { supabase } = await requerirSesion();
  let consulta = supabase
    .from("obras")
    .select("id, nombre, direccion, activa, informes(count)")
    .eq("activa", true)
    .order("nombre");
  if (tipo) consulta = consulta.eq("informes.tipo", tipo);
  let sinObra = supabase
    .from("informes")
    .select("id, titulo, tipo, estado, created_at, tandas(titulo), profiles(nombre, email)")
    .is("obra_id", null)
    .order("created_at", { ascending: false })
    .limit(100);
  if (tipo) sinObra = sinObra.eq("tipo", tipo);
  const [{ perfil }, { data: obras }, { data: sueltos }] = await Promise.all([requerirUsuario(), consulta, sinObra]);
  if (!(tipo ? puedeVer(perfil, sectorDe(tipo)) : puedeVerObras(perfil))) redirect("/");

  const nuevos = (tipo ? [tipo] : (["visita", "semanal"] as const)).filter((t) => puedeEditar(perfil, sectorDe(t)));

  return (
    <div className="space-y-6">
      {nuevos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {nuevos.map((t) => (
            <Link key={t} href={`/informes/nuevo?tipo=${t}`} className={`btn w-full py-3 text-base sm:w-auto sm:px-8 ${TIPOS[t].boton}`}>+ {t === "semanal" ? "Nuevo parte" : "Nuevo informe"}</Link>
          ))}
        </div>
      )}
      <div>
        <Link href="/" className="text-sm text-slate-500 hover:underline">← Inicio</Link>
        <h1 className="text-2xl font-bold">{tipo ? TIPOS[tipo].plural : "Obras"}</h1>
        <p className="text-slate-500">Elegí una obra para ver o cargar {tipo === "semanal" ? "partes semanales" : tipo === "visita" ? "informes de visita" : "informes y partes"}.</p>
      </div>

      {!obras?.length && (
        <div className="card text-slate-600">
          {perfil.rol === "admin" ? (
            <>Todavía no hay obras. <Link className="text-orange-600 underline" href="/configuracion/obras">Creá la primera</Link>.</>
          ) : (
            "Todavía no tenés obras asignadas. Pedile al administrador que te sume."
          )}
        </div>
      )}

      {CLIENTES.map((cliente) => {
        const lista = (obras ?? []).filter((o) => clienteDe(o.nombre) === cliente);
        if (!lista.length) return null;
        return (
          <details key={cliente} className="group/cli space-y-2">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
              <span className="transition-transform group-open/cli:rotate-90">▶</span>
              <span className="flex-1 text-lg font-semibold">{cliente}</span>
              <span className="text-xs text-white/70">{lista.length} {lista.length === 1 ? "obra" : "obras"}</span>
            </summary>
            <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
            {lista.map((o) => {
              const n = (o.informes as unknown as { count: number }[])[0]?.count ?? 0;
              const cosa = tipo === "semanal" ? ["parte", "partes"] : ["informe", "informes"];
              // El link a la obra ocupa todo el recuadro; los botones quedan por encima
              return (
                <div key={o.id} className="group/obra card relative flex items-center gap-4 py-3 hover:border-orange-300">
                  <Link href={tipo === "semanal" ? `/obras/${o.id}?ver=semanal` : `/obras/${o.id}`} className="min-w-0 flex-1 after:absolute after:inset-0 after:rounded-2xl">
                    <h2 className="line-clamp-2 break-words font-semibold group-hover/obra:text-orange-600">{o.nombre}</h2>
                    {o.direccion && <p className="line-clamp-1 text-sm text-slate-500">{o.direccion}</p>}
                    <p className="text-xs text-slate-400">{n} {n === 1 ? cosa[0] : cosa[1]}</p>
                  </Link>
                  <div className="relative z-10 flex w-36 shrink-0 flex-col gap-2">
                    {tipo !== "visita" && <Link href={`/obras/${o.id}/nuevo?tipo=semanal`} className={`btn w-full whitespace-nowrap px-2 py-2 text-sm ${TIPOS.semanal.boton}`}>+ Nuevo parte</Link>}
                    {tipo !== "semanal" && <Link href={`/obras/${o.id}/nuevo`} className="btn-primary w-full whitespace-nowrap px-2 py-2 text-sm">+ Nuevo informe</Link>}
                  </div>
                </div>
              );
            })}
            </div>
          </details>
        );
      })}

      {!!sueltos?.length && (
        <details className="group/cli space-y-2" open>
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
            <span className="transition-transform group-open/cli:rotate-90">▶</span>
            <span className="flex-1 text-lg font-semibold">Sin obra</span>
            <span className="text-xs text-white/70">{sueltos.length}</span>
          </summary>
          {sueltos.map((i) => {
            const autor = i.profiles as unknown as { nombre: string | null; email: string } | null;
            const visita = (i.tandas as unknown as { titulo: string | null } | null)?.titulo;
            return (
              <Link key={i.id} href={`/informes/${i.id}`} className="card flex items-center gap-3 py-3 hover:border-orange-300">
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-semibold">{i.titulo ?? `${TIPOS[tipoDe(i.tipo)].nombre} sin procesar`}</span>
                  <span className="text-xs text-slate-500">
                    {visita ? `${visita} · ` : ""}{new Date(i.created_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires" })} · {autor?.nombre ?? autor?.email ?? "Sin autor"}
                  </span>
                </span>
                <EstadoBadge estado={i.estado} />
              </Link>
            );
          })}
        </details>
      )}
      <AutoRefrescar activo={!!sueltos?.some((i) => i.estado === "procesando")} />
    </div>
  );
}
