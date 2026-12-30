import { requerirAdmin } from "@/lib/auth";
import { cargarEnlaces, type Enlace } from "@/lib/enlaces";
import { guardarEnlaces } from "./acciones";

/** Los que pidió Licen: aparecen con el nombre puesto hasta que se guarda la primera lista. */
const INICIALES = ["Gastos de caja", "Facturas a pagar", "Pedido de materiales"].map((nombre): Enlace => ({ nombre, href: "" }));
const LIBRES = 3;

export default async function EnlacesPage({ searchParams }: PageProps<"/configuracion/enlaces">) {
  const [{ supabase }, { guardado }] = await Promise.all([requerirAdmin(), searchParams]);
  const enlaces = await cargarEnlaces(supabase);
  const filas = [...(enlaces.length ? enlaces : INICIALES), ...Array.from({ length: LIBRES }, (): Enlace => ({ nombre: "", href: "" }))];
  return (
    <form key={JSON.stringify(enlaces)} action={guardarEnlaces} className="card space-y-4">
      <p className="text-sm text-slate-600">Aparecen en el inicio, en un recuadro dentro de Oficina técnica, para todos los usuarios. Para sacar uno, borrá su dirección y guardá.</p>
      {filas.map((e, n) => (
        <div key={n} className="grid gap-2 sm:grid-cols-[14rem_minmax(0,1fr)]">
          <input name="nombre" defaultValue={e.nombre} aria-label={`Nombre del enlace ${n + 1}`} placeholder="Nombre" className="input" />
          <input name="href" type="url" defaultValue={e.href} aria-label={`Dirección del enlace ${n + 1}`} placeholder="https://…" className="input" />
        </div>
      ))}
      <div className="flex items-center gap-3">
        <button className="btn-primary">Guardar</button>
        {guardado && <span role="status" className="text-sm text-celeste">Guardado. Ya están en el inicio.</span>}
      </div>
    </form>
  );
}
