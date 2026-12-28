import { requerirBackPresupuestos } from "@/lib/auth";
import { ArchivoEsperado } from "@/components/importar/ArchivoEsperado";
import { ImportarMadre } from "@/components/presupuestos/ImportarMadre";
import { DESCARGAS_PLANILLA } from "@/lib/presupuestos/planillaDatos";
import { fechaHora } from "@/lib/titulos";

export default async function ImportarMadrePage() {
  const { supabase } = await requerirBackPresupuestos();
  const [{ data: importacion }, { count: consumos }] = await Promise.all([
    supabase.from("pres_importaciones").select("created_at, archivo").order("id", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("pres_consumos").select("id", { count: "exact", head: true }),
  ]);
  return (
    <div className="space-y-4">
      <ArchivoEsperado
        resumen="El Excel con todos los rubros y tareas para presupuestar (.xlsx o .xlsm)."
        contiene={[
          { nombre: "Hoja LISTA MADRE", detalle: "rubros, tareas, unidad, precio de materiales y de mano de obra" },
          { nombre: "Hoja MATERIALES POR TAREAS", detalle: "cuánto material lleva cada tarea" },
          { nombre: "Hoja PRECIARIO", detalle: "precio de cada material" },
        ]}
        actualiza="Las tareas y precios para armar presupuestos, la consulta de precios, los materiales por tarea y el preciario. Las tareas que ya no estén en el Excel no se borran: quedan desactivadas."
        ultima={importacion ? `${fechaHora(importacion.created_at)} (${importacion.archivo})` : null}
        modelos={DESCARGAS_PLANILLA}
      />
      <ImportarMadre tieneConsumos={!!consumos} />
    </div>
  );
}
