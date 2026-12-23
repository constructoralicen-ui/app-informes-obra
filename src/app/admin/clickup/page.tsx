import { requerirAdmin } from "@/lib/auth";
import { DirectorioProveedores } from "@/components/comparativas/DirectorioProveedores";
import { CLAVE_DIRECTORIO } from "@/lib/comparativas/clickup";
import { ActivarSincronizacion } from "@/components/ActivarSincronizacion";

export default async function AdminClickUpPage() {
  const { supabase } = await requerirAdmin();
  const { data } = await supabase.from("ajustes").select("clave, valor").in("clave", ["clickup_webhooks_activado", CLAVE_DIRECTORIO]);
  const valor = (clave: string) => data?.find((a) => a.clave === clave)?.valor ?? null;

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">ClickUp</h2>
        <p className="text-sm text-slate-500">La lista de cada obra se vincula en la pestaña Obras.</p>
      </div>
      <ActivarSincronizacion activado={valor("clickup_webhooks_activado")} />
      <DirectorioProveedores lista={valor(CLAVE_DIRECTORIO)} />
    </section>
  );
}
