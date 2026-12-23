import Link from "next/link";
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
      <p className="text-sm text-slate-500">
        La lista de cada obra se vincula en <Link href="/configuracion/obras-clickup" className="text-celeste hover:underline">Obras con ClickUp</Link>.
      </p>
      <ActivarSincronizacion activado={valor("clickup_webhooks_activado")} />
      <DirectorioProveedores lista={valor(CLAVE_DIRECTORIO)} />
    </section>
  );
}
