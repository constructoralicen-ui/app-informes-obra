import Link from "next/link";
import { gruposConfiguracion } from "@/lib/configuracion";
import { pendientesPorAprobar } from "@/lib/pendientes";
import { Numero } from "@/components/Numero";

/** En el inicio: lo que espera aprobación, con un acceso a cada cosa. Si no hay nada, no se muestra. */
export async function PorAprobar() {
  const pendientes = await pendientesPorAprobar();
  const secciones = gruposConfiguracion(true).filter((g) => g.nombre === "Por aprobar").flatMap((g) => g.secciones).filter((s) => s.aviso && pendientes[s.aviso]);
  if (!secciones.length) return null;
  return (
    <section className="card flex flex-wrap items-center gap-2 py-3 text-sm">
      <h2 className="mr-2 text-base font-semibold">Por aprobar</h2>
      {secciones.map((s) => (
        <Link key={s.href} href={s.href} className="btn-secondary flex items-center gap-2 px-3 py-1.5">
          {s.texto} <Numero n={pendientes[s.aviso!]} />
        </Link>
      ))}
    </section>
  );
}
