import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import { EstadoBadge } from "@/components/EstadoBadge";

export default async function ObraPage({ params }: PageProps<"/obras/[id]">) {
  const { id } = await params;
  const { supabase } = await requerirUsuario();
  const { data: obra } = await supabase.from("obras").select("*").eq("id", id).single();
  if (!obra) notFound();
  const { data: informes } = await supabase
    .from("informes")
    .select("id, titulo, estado, created_at, profiles(nombre, email), tareas(count)")
    .eq("obra_id", id)
    .order("created_at", { ascending: false });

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

      {!informes?.length && <div className="card text-slate-600">Todavía no hay informes en esta obra.</div>}

      <div className="space-y-3">
        {informes?.map((i) => {
          const autor = i.profiles as unknown as { nombre: string | null; email: string } | null;
          const nTareas = (i.tareas as unknown as { count: number }[])[0]?.count ?? 0;
          return (
            <Link key={i.id} href={`/informes/${i.id}`} className="card flex items-center gap-4 hover:border-orange-300">
              <div className="flex-1">
                <p className="font-semibold">{i.titulo ?? "Informe sin procesar"}</p>
                <p className="text-xs text-slate-500">
                  {new Date(i.created_at).toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                  {autor?.nombre ?? autor?.email} · {nTareas} tareas
                </p>
              </div>
              <EstadoBadge estado={i.estado} />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
