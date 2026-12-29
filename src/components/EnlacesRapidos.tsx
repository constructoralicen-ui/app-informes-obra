import { requerirSesion } from "@/lib/auth";
import { cargarEnlaces } from "@/lib/enlaces";

/** Recuadro del inicio con los formularios y páginas de afuera. Se cargan en Configuración; sin ninguno, no se muestra. */
export async function EnlacesRapidos() {
  const { supabase } = await requerirSesion();
  const enlaces = await cargarEnlaces(supabase);
  if (!enlaces.length) return null;
  return (
    <nav aria-labelledby="enlaces-rapidos" className="card col-span-full space-y-3">
      <h3 id="enlaces-rapidos" className="text-base font-semibold">Enlaces rápidos</h3>
      <div className="grid gap-2 sm:grid-cols-3">
        {enlaces.map((e) => (
          <a key={e.href} href={e.href} target="_blank" rel="noreferrer" className="btn-secondary min-w-0 justify-between">
            <span className="min-w-0 break-words">{e.nombre}</span>
            <span aria-hidden>↗</span>
          </a>
        ))}
      </div>
    </nav>
  );
}
