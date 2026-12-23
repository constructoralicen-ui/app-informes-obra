import { requerirAdmin } from "@/lib/auth";
import { porCliente } from "@/lib/clientes";
import { VincularObra, type ObraVinculo } from "@/components/admin/VincularObra";

export default async function ObrasClickUpPage() {
  const { supabase } = await requerirAdmin();
  const { data } = await supabase.from("obras").select("id, nombre, activa, clickup_list_id").order("nombre").returns<ObraVinculo[]>();
  const obras = data ?? [];
  const faltan = obras.filter((o) => o.activa && !o.clickup_list_id).length;

  return (
    <section className="space-y-4">
      <p className="text-sm text-slate-500">
        Cada obra usa su lista de ClickUp para mandar y recibir las tareas. Pegá el enlace de la lista o su número; si lo dejás vacío, la obra se desvincula.
        {faltan > 0 && <span className="text-amber-600"> {faltan === 1 ? "Falta vincular 1 obra activa." : `Faltan vincular ${faltan} obras activas.`}</span>}
      </p>
      {!obras.length && <p className="card text-sm text-slate-500">Todavía no hay obras.</p>}
      {porCliente(obras).map(({ cliente, lista }) => (
        <details key={cliente} open className="group/cli space-y-2">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
            <span className="transition-transform group-open/cli:rotate-90">▶</span>
            <span className="flex-1 text-lg font-semibold">{cliente}</span>
            <span className="text-xs text-white/70">{lista.filter((o) => o.clickup_list_id).length} de {lista.length} en ClickUp</span>
          </summary>
          <div className="card divide-y divide-slate-200 p-0">
            {lista.map((o) => <VincularObra key={o.id} obra={o} />)}
          </div>
        </details>
      ))}
    </section>
  );
}
