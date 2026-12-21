import Link from "next/link";
import { requerirSesion, requerirUsuario } from "@/lib/auth";
import { CLIENTES, clienteDe } from "@/lib/clientes";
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
  const [{ perfil }, { data: obras }] = await Promise.all([requerirUsuario(), consulta]);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-sm text-slate-500 hover:underline">← Inicio</Link>
        <h1 className="text-2xl font-bold">{tipo ? TIPOS[tipo].plural : "Obras"}</h1>
        <p className="text-slate-500">Elegí una obra para ver o cargar {tipo === "semanal" ? "partes semanales" : tipo === "visita" ? "informes de visita" : "informes y partes"}.</p>
      </div>

      {!!obras?.length && (
        <Link href={tipo ? `/captura?tipo=${tipo}` : "/captura"} className="btn-primary w-full py-4 text-base sm:w-auto">
          📷 Carga rápida desde el celular
        </Link>
      )}

      {!obras?.length && (
        <div className="card text-slate-600">
          {perfil.rol === "admin" ? (
            <>Todavía no hay obras. <Link className="text-orange-600 underline" href="/admin">Creá la primera</Link>.</>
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
    </div>
  );
}
