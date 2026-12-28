import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { MaterialesPorTarea, type ConsumoTarea } from "@/components/presupuestos/MaterialesPorTarea";
import type { MaterialOpcion } from "@/components/presupuestos/ElegirMaterial";
import { cargarMadre, todasLasFilas } from "@/lib/presupuestos/datos";
import type { RubroMaterial } from "@/lib/presupuestos/rubrosMateriales";

export default async function MaterialesPorTareaPage({ searchParams }: { searchParams: Promise<{ tarea?: string }> }) {
  const [{ supabase }, { tarea }] = await Promise.all([requerirAdmin(), searchParams]);
  const [rubros, consumos, materiales, { data: rubrosMateriales }] = await Promise.all([
    cargarMadre(supabase),
    todasLasFilas<ConsumoTarea>((a, b) =>
      supabase
        .from("pres_consumos")
        .select("id, tarea_id, material_id, consumo, desperdicio, observaciones")
        .order("orden")
        .order("id")
        .range(a, b),
    ),
    todasLasFilas<MaterialOpcion>((a, b) => supabase.from("pres_materiales").select("id, codigo, nombre, unidad, rubro_id").order("nombre").order("id").range(a, b)),
    supabase.from("pres_rubros_materiales").select("id, prefijo, nombre, orden").order("orden").returns<RubroMaterial[]>(),
  ]);
  return (
    <MaterialesPorTarea
      rubros={rubros.map((r) => ({
        id: r.id,
        codigo: r.codigo,
        nombre: r.nombre,
        tareas: r.tareas.map((t) => ({ id: t.id, nombre: t.nombre, unidad: t.unidad, subtitulo: t.subtitulo })),
      }))}
      consumos={consumos}
      materiales={materiales}
      rubrosMateriales={rubrosMateriales ?? []}
      abrir={tarea}
    />
  );
}
