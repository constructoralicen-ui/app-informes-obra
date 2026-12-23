import { requerirAdmin } from "@/lib/auth";
import { AnchoCompleto } from "@/components/AnchoCompleto";
import { Pestanas } from "@/components/Pestanas";

/** Administración de la app, organizada en pestañas igual que el back de presupuestos. */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requerirAdmin();
  return (
    <AnchoCompleto>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-celeste">Obras y usuarios</p>
          <h1 className="text-2xl font-bold">Administración</h1>
        </div>
        <Pestanas
          pestanas={[
            { href: "/admin", texto: "Obras" },
            { href: "/admin/usuarios", texto: "Usuarios y permisos" },
            { href: "/admin/ia", texto: "Indicaciones para la IA" },
            { href: "/admin/clickup", texto: "ClickUp" },
            { href: "/admin/drive", texto: "Google Drive" },
            { href: "/admin/consumo", texto: "Consumo y espacio" },
          ]}
        />
        {children}
      </div>
    </AnchoCompleto>
  );
}
