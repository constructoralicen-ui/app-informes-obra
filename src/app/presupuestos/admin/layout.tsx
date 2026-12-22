import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { EdicionBase } from "@/components/presupuestos/EditarBase";
import { PestanasAdmin } from "@/components/presupuestos/PestanasAdmin";

/** Back de Presupuestos: separado de la Administración de informes, solo para administradores. */
export default async function PresupuestosAdminLayout({ children }: LayoutProps<"/presupuestos/admin">) {
  const { supabase } = await requerirAdmin();
  const { count } = await supabase
    .from("pres_tareas_nuevas")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente");
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-celeste">Presupuestos · Administración</p>
        <h1 className="text-2xl font-bold">Back de presupuestos</h1>
      </div>
      <PestanasAdmin pendientes={count ?? 0} />
      <EdicionBase permitida>{children}</EdicionBase>
    </div>
  );
}
