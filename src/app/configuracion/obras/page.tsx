import Link from "next/link";
import { requerirAdmin } from "@/lib/auth";
import { porCliente } from "@/lib/clientes";
import type { Obra } from "@/lib/tipos";
import { FormObra } from "@/components/admin/FormObra";

export default async function AdminObrasPage() {
  const { supabase } = await requerirAdmin();
  const { data: obras } = await supabase.from("obras").select("*").order("nombre").returns<Obra[]>();

  return (
    <section className="space-y-3">
      <p className="text-sm text-slate-500">
        La lista de ClickUp de cada obra se vincula en <Link href="/configuracion/obras-clickup" className="text-celeste hover:underline">Obras con ClickUp</Link>. Las que agregues en ClickUp aparecen solas en{" "}
        <Link href="/configuracion/aprobar/obras-nuevas" className="text-celeste hover:underline">Obras nuevas</Link>.
      </p>
      <FormObra />
      {porCliente(obras ?? []).map(({ cliente, lista }) => (
        <details key={cliente} className="group/cli space-y-2">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
            <span className="transition-transform group-open/cli:rotate-90">▶</span>
            <span className="flex-1 text-lg font-semibold">{cliente}</span>
            <span className="text-xs text-white/70">
              {lista.length} {lista.length === 1 ? "obra" : "obras"} · {lista.filter((o) => o.clickup_list_id).length} en ClickUp
            </span>
          </summary>
          {lista.map((o) => (
            <details key={o.id} className="card ml-2 py-3 sm:ml-4">
              <summary className="cursor-pointer font-semibold">
                {o.nombre} {!o.activa && <span className="text-xs text-slate-400">(archivada)</span>}
                {o.clickup_list_id ? (
                  <span className="ml-2 text-xs font-normal text-emerald-700">✓ vinculada con ClickUp</span>
                ) : (
                  <span className="ml-2 text-xs font-normal text-amber-600">sin lista de ClickUp</span>
                )}
              </summary>
              <FormObra obra={o} />
            </details>
          ))}
        </details>
      ))}
    </section>
  );
}
