import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** Lo que espera aprobación en Configuración. Si a una tabla le falta su migración, cuenta 0. */
export const pendientesPorAprobar = cache(async () => {
  const supabase = await createClient();
  const contar = async (tabla: string) =>
    (await supabase.from(tabla).select("id", { count: "exact", head: true }).eq("estado", "pendiente")).count ?? 0;
  const [tareas, precios, altas, ia] = await Promise.all(
    ["pres_tareas_nuevas", "pres_sugerencias_precio", "comp_altas_clickup", "ia_sugerencias"].map(contar),
  );
  return { tareas, precios, altas, ia };
});
export type Pendientes = Awaited<ReturnType<typeof pendientesPorAprobar>>;
