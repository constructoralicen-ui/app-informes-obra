import { requerirBackPresupuestos } from "@/lib/auth";
import { ARCHIVOS } from "@/lib/archivos";
import { AnchoCompleto } from "@/components/AnchoCompleto";
import { Pestanas } from "@/components/Pestanas";

/** Todos los Excel que la app usa como base de datos, con una pestaña para cada uno. */
export default async function ImportarLayout({ children }: LayoutProps<"/importar">) {
  const { perfil } = await requerirBackPresupuestos();
  // La guía crea usuarios y vincula obras: es solo para administradores
  const archivos = [ARCHIVOS.madre, ARCHIVOS.preciario, ...(perfil.rol === "admin" ? [ARCHIVOS.guia] : [])];
  return (
    <AnchoCompleto>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-celeste">Base de datos de la app</p>
          <h1 className="text-2xl font-bold">Importar archivos</h1>
          <p className="text-sm text-slate-500">Elegí la pestaña del Excel que querés subir.</p>
        </div>
        <Pestanas pestanas={archivos.map((a) => ({ href: a.href, texto: a.nombre }))} />
        {children}
      </div>
    </AnchoCompleto>
  );
}
