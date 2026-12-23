import Link from "next/link";
import { requerirBackPresupuestos } from "@/lib/auth";
import { gruposConfiguracion } from "@/lib/configuracion";
import { pendientesPorAprobar } from "@/lib/pendientes";
import { Numero } from "@/components/Numero";

export default async function ConfiguracionPage() {
  const [{ perfil }, pendientes] = await Promise.all([requerirBackPresupuestos(), pendientesPorAprobar()]);
  return (
    <div className="space-y-6">
      {gruposConfiguracion(perfil.rol === "admin").map((g) => (
        <section key={g.nombre} className="space-y-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-celeste"><span aria-hidden>{g.icono}</span>{g.nombre}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {g.secciones.map((s) => (
              <Link key={s.href} href={s.href} className="card flex items-start justify-between gap-2 py-4 hover:border-celeste">
                <span>
                  <span className="block font-semibold">{s.texto}</span>
                  <span className="text-sm text-slate-500">{s.detalle}</span>
                </span>
                {s.aviso && <Numero n={pendientes[s.aviso]} />}
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
