import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { PreciarioMateriales, type MaterialPreciario } from "@/components/presupuestos/PreciarioMateriales";
import { cargarMadre, todasLasFilas } from "@/lib/presupuestos/datos";
import type { RubroMaterial } from "@/lib/presupuestos/rubrosMateriales";

export const maxDuration = 60; // la sugerencia de tareas con IA puede tardar

type Fila = Omit<MaterialPreciario, "tareas" | "consumos"> & { pres_consumos: MaterialPreciario["consumos"] };

export default async function PreciarioPage({ searchParams }: { searchParams: Promise<{ material?: string }> }) {
  const [{ supabase }, { material }] = await Promise.all([requerirAdmin(), searchParams]);
  const [filas, { data: rubros, error }, madre] = await Promise.all([
    todasLasFilas<Fila>((a, b) =>
      supabase
        .from("pres_materiales")
        .select("id, codigo, nombre, unidad, precio, proveedor, presentacion, fecha_precio, rubro_id, updated_at, pres_consumos(id, tarea_id, consumo, desperdicio)")
        .order("codigo", { nullsFirst: false })
        .order("nombre")
        .order("id")
        .range(a, b),
    ),
    supabase.from("pres_rubros_materiales").select("id, prefijo, nombre, orden").order("orden").order("nombre").returns<RubroMaterial[]>(),
    cargarMadre(supabase),
  ]);
  if (error) throw new Error(error.message);
  const tareas = madre.flatMap((r) => r.tareas.map((t) => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, rubro: r.nombre })));
  const activas = new Set(tareas.map((t) => t.id));
  const materiales = filas.map(({ pres_consumos, ...m }) => ({
    ...m,
    consumos: pres_consumos,
    tareas: pres_consumos.map((c) => c.tarea_id).filter((id) => activas.has(id)),
  }));

  return <PreciarioMateriales materiales={materiales} rubros={rubros ?? []} tareas={tareas} abrir={material} />;
}
