import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { Pestanas } from "@/components/Pestanas";
import { EdicionBase } from "@/components/presupuestos/EditarBase";

/** Back de Presupuestos: separado de la Administración de informes, solo para administradores. */
export default async function PresupuestosAdminLayout({ children }: LayoutProps<"/presupuestos/admin">) {
  const { supabase } = await requerirAdmin();
  const pendientes = (tabla: string) => supabase.from(tabla).select("id", { count: "exact", head: true }).eq("estado", "pendiente");
  const [{ count: tareas }, { count: precios }] = await Promise.all([pendientes("pres_tareas_nuevas"), pendientes("pres_sugerencias_precio")]);
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-celeste">Presupuestos · Administración</p>
        <h1 className="text-2xl font-bold">Back de presupuestos</h1>
      </div>
      <Pestanas
        pestanas={[
          { href: "/presupuestos/admin", texto: "Planilla madre" },
          { href: "/presupuestos/admin/materiales", texto: "Materiales por tarea" },
          { href: "/presupuestos/admin/preciario", texto: "Preciario de materiales" },
          { href: "/presupuestos/admin/tareas-nuevas", texto: "Tareas nuevas", aviso: tareas ?? 0 },
          { href: "/presupuestos/admin/precios-sugeridos", texto: "Precios sugeridos", aviso: precios ?? 0 },
          { href: "/presupuestos/admin/ajustes", texto: "Ajustes e indicadores" },
        ]}
      />
      <EdicionBase permitida>{children}</EdicionBase>
    </div>
  );
}
