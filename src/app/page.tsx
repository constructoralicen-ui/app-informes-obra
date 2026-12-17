import Link from "next/link";
import { requerirUsuario } from "@/lib/auth";
import { InstalarApp } from "@/components/InstalarApp";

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

      <div className="grid gap-4 sm:grid-cols-2">
        {obras?.map((o) => (
          <div key={o.id} className="card flex flex-col gap-3">
            <Link href={`/obras/${o.id}`}>
              <h2 className="text-lg font-semibold hover:text-orange-600">{o.nombre}</h2>
              {o.direccion && <p className="text-sm text-slate-500">{o.direccion}</p>}
              <p className="mt-1 text-xs text-slate-400">
                {(o.informes as unknown as { count: number }[])[0]?.count ?? 0} informes
              </p>
            </Link>
            <div className="mt-auto flex gap-2">
              <Link href={`/obras/${o.id}/nuevo`} className="btn-primary flex-1">+ Nuevo informe</Link>
              <Link href={`/obras/${o.id}`} className="btn-secondary">Ver</Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
