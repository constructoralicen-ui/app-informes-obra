import { requerirAdmin } from "@/lib/auth";
import { ActivarSincronizacion } from "@/components/ActivarSincronizacion";

export default async function AdminClickUpPage() {
  const { supabase } = await requerirAdmin();
  const { data: sync } = await supabase.from("ajustes").select("valor").eq("clave", "clickup_webhooks_activado").maybeSingle();

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">ClickUp</h2>
        <p className="text-sm text-slate-500">La lista de cada obra se vincula en la pestaña Obras.</p>
      </div>
      <ActivarSincronizacion activado={sync?.valor ?? null} />
    </section>
  );
}
