import { requerirBackPresupuestos } from "@/lib/auth";
import { gruposConfiguracion } from "@/lib/configuracion";
import { pendientesPorAprobar } from "@/lib/pendientes";
import { AnchoCompleto } from "@/components/AnchoCompleto";
import { MenuConfiguracion, TituloConfiguracion } from "@/components/MenuConfiguracion";
import { EdicionBase } from "@/components/presupuestos/EditarBase";

/** Todo lo que se configura en la app, con el menú fijo a la izquierda. Las pantallas de administrador lo verifican cada una. */
export default async function ConfiguracionLayout({ children }: LayoutProps<"/configuracion">) {
  const [{ perfil }, pendientes] = await Promise.all([requerirBackPresupuestos(), pendientesPorAprobar()]);
  const grupos = gruposConfiguracion(perfil.rol === "admin");
  return (
    <AnchoCompleto>
      <div className="gap-6 space-y-4 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:space-y-0">
        <MenuConfiguracion grupos={grupos} pendientes={pendientes} />
        <div className="min-w-0 space-y-4">
          <TituloConfiguracion grupos={grupos} />
          <EdicionBase permitida>{children}</EdicionBase>
        </div>
      </div>
    </AnchoCompleto>
  );
}
