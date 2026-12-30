import { requerirAdmin } from "@/lib/auth";
import { porCliente } from "@/lib/clientes";
import { obrasAlDia } from "@/lib/obrasNuevas";
import { TomarNombres } from "@/components/admin/TomarNombres";
import { VincularObra } from "@/components/admin/VincularObra";

export default async function ObrasClickUpPage() {
  const { supabase } = await requerirAdmin();
  const { leido, obras } = await obrasAlDia(supabase);
  const faltan = obras.filter((o) => o.activa && !o.lista).length;
  const sinOpcion = obras.filter((o) => o.activa && !o.confirmada).length;

  return (
    <section className="space-y-4">
      <div className="space-y-1 text-sm text-slate-500">
        <p><b>Lista de ClickUp:</b> adónde van las tareas de la obra. La obra toma su nombre. Pegá el enlace o el número; si lo dejás vacío, se desvincula.</p>
        <p><b>En las tareas, Obra es:</b> la opción del desplegable Obra que se carga en cada tarea.</p>
        {(faltan > 0 || sinOpcion > 0) && (
          <p className="text-amber-600">
            {[faltan && `Obras activas sin lista: ${faltan}.`, sinOpcion && `Obras activas con la opción del desplegable sin confirmar: ${sinOpcion}.`].filter(Boolean).join(" ")}
          </p>
        )}
      </div>
      {leido.error && <p className="card text-sm text-amber-800">No se pudo leer ClickUp, así que esto puede estar desactualizado. {leido.error}</p>}
      <TomarNombres obras={obras.filter((o) => o.nombreLista && o.nombreLista !== o.nombre)} />
      {!obras.length && <p className="card text-sm text-slate-500">Todavía no hay obras.</p>}
      {porCliente(obras).map(({ cliente, lista }) => (
        <details key={cliente} open className="group/cli space-y-2">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl bg-navy px-4 py-3 text-white [&::-webkit-details-marker]:hidden">
            <span className="transition-transform group-open/cli:rotate-90">▶</span>
            <span className="flex-1 text-lg font-semibold">{cliente}</span>
            <span className="text-xs text-white/70">{lista.filter((o) => o.lista).length} de {lista.length} en ClickUp</span>
          </summary>
          <div className="card divide-y divide-slate-200 p-0">
            {lista.map((o) => <VincularObra key={o.id} obra={o} opciones={leido.opciones} />)}
          </div>
        </details>
      ))}
    </section>
  );
}
