import Link from "next/link";
import { requerirUsuario } from "@/lib/auth";
import { InstalarApp } from "@/components/InstalarApp";
import { CLIENTES, clienteDe } from "@/lib/clientes";

export default async function Inicio() {
  const { supabase, perfil } = await requerirUsuario();
  const { data: obras } = await supabase
    .from("obras")
    .select("id, nombre, direccion, activa, informes(count)")
    .eq("activa", true)
    .order("nombre");

  return (
    <div className="space-y-6">
      <InstalarApp />
      <div>
        <h1 className="text-2xl font-bold">Hola, {perfil.nombre ?? perfil.email}</h1>
        <p className="text-slate-500">Elegí una obra para ver o cargar informes.</p>
      </div>

      {!!obras?.length && (
        <Link href="/captura" className="btn-primary w-full py-4 text-base sm:w-auto">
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
          <details key={cliente} open className="group/cli space-y-2">
            <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-slate-800 px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
              <span className="transition-transform group-open/cli:rotate-90">▶</span>
              <span className="flex-1 text-lg font-semibold">{cliente}</span>
              <span className="text-xs text-slate-300">{lista.length} {lista.length === 1 ? "obra" : "obras"}</span>
            </summary>
            {lista.map((o) => {
              const n = (o.informes as unknown as { count: number }[])[0]?.count ?? 0;
              return (
                <div key={o.id} className="card flex items-center gap-4 py-3 hover:border-orange-300">
                  <Link href={`/obras/${o.id}`} className="min-w-0 flex-1">
                    <h2 className="line-clamp-2 break-words font-semibold hover:text-orange-600">{o.nombre}</h2>
                    {o.direccion && <p className="line-clamp-1 text-sm text-slate-500">{o.direccion}</p>}
                    <p className="text-xs text-slate-400">{n} {n === 1 ? "informe" : "informes"}</p>
                  </Link>
                  <div className="flex w-36 shrink-0 flex-col gap-2">
                    <Link href={`/obras/${o.id}`} className="btn-secondary w-full whitespace-nowrap px-2 py-2 text-sm">Ver</Link>
                    <Link href={`/obras/${o.id}/nuevo`} className="btn-primary w-full whitespace-nowrap px-2 py-2 text-sm">+ Nuevo informe</Link>
                  </div>
                </div>
              );
            })}
          </details>
        );
      })}
    </div>
  );
}
