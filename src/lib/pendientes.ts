import { cache } from "react";
import { after } from "next/server";
import { sesionActual } from "@/lib/auth";
import { actualizarObrasNuevas, cargarObrasNuevas, vencido } from "@/lib/obrasNuevas";
import { createClient } from "@/lib/supabase/server";

/** Obras de ClickUp que faltan en la app, solo para el administrador. Cada 10 minutos se vuelve a leer ClickUp, sin demorar la pantalla. */
async function contarObrasNuevas() {
  const { supabase, perfil } = await sesionActual();
  if (perfil?.rol !== "admin") return 0;
  try {
    const { leido, nuevas, porConfirmar } = await cargarObrasNuevas(supabase);
    if (vencido(leido, 10)) after(() => actualizarObrasNuevas().catch((e) => console.error("Obras nuevas de ClickUp", e)));
    return nuevas.length + porConfirmar.length;
  } catch (e) {
    console.error("No se pudieron contar las obras nuevas", e);
    return 0;
  }
}

/** Lo que espera aprobación en Configuración. Si a una tabla le falta su migración, cuenta 0. */
export const pendientesPorAprobar = cache(async () => {
  const supabase = await createClient();
  const contar = async (tabla: string) =>
    (await supabase.from(tabla).select("id", { count: "exact", head: true }).eq("estado", "pendiente")).count ?? 0;
  const [obras, tareas, precios, altas, ia] = await Promise.all([
    contarObrasNuevas(),
    ...["pres_tareas_nuevas", "pres_sugerencias_precio", "comp_altas_clickup", "ia_sugerencias"].map(contar),
  ]);
  return { obras, tareas, precios, altas, ia };
});
export type Pendientes = Awaited<ReturnType<typeof pendientesPorAprobar>>;
