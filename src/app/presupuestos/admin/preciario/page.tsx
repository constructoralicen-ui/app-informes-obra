import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { ImportarPreciario } from "@/components/presupuestos/ImportarPreciario";
import { PreciarioMateriales, type MaterialPreciario } from "@/components/presupuestos/PreciarioMateriales";
import { cargarMadre, todasLasFilas } from "@/lib/presupuestos/datos";
import type { RubroMaterial } from "@/lib/presupuestos/rubrosMateriales";

export const maxDuration = 60; // la sugerencia de tareas con IA puede tardar

type Fila = Omit<MaterialPreciario, "tareas"> & { pres_consumos: { tarea_id: string }[] };

export default async function PreciarioPage() {
  const { supabase } = await requerirAdmin();
  const [filas, { data: rubros, error }, madre] = await Promise.all([
    todasLasFilas<Fila>((a, b) =>
      supabase
        .from("pres_materiales")
        .select("id, codigo, nombre, unidad, precio, proveedor, presentacion, fecha_precio, rubro_id, updated_at, pres_consumos(tarea_id)")
        .order("codigo", { nullsFirst: false })
        .order("nombre")
        .order("id")
        .range(a, b),
    ),
    supabase.from("pres_rubros_materiales").select("id, prefijo, nombre, orden").order("orden").order("nombre").returns<RubroMaterial[]>(),
    cargarMadre(supabase),
  ]);
  if (error) throw new Error(error.message);
  const materiales = filas.map(({ pres_consumos, ...m }) => ({ ...m, tareas: pres_consumos.map((c) => c.tarea_id) }));
  const tareas = madre.flatMap((r) => r.tareas.map((t) => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, rubro: r.nombre })));

  return (
    <div className="space-y-6">
      <PreciarioMateriales materiales={materiales} rubros={rubros ?? []} tareas={tareas} />
      <ImportarPreciario />
    </div>
  );
}
