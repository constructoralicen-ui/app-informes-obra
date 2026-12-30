import { requerirBackPresupuestos } from "@/lib/auth";
import { pesos } from "@/lib/presupuestos/formato";
import { errorMigracion024, NOMBRE_SECTOR, type SectorSugerencia } from "@/lib/presupuestos/sugerenciasPrecio";
import { BotonReabrir } from "@/components/presupuestos/BotonReabrir";
import { PrecioSugerido, type FilaSugerencia } from "@/components/presupuestos/PrecioSugerido";
import { resolverSugerencia } from "@/app/configuracion/precios/acciones";

interface Fila {
  id: string;
  created_at: string;
  autor_nombre: string | null;
  sector: SectorSugerencia;
  origen: string | null;
  tarea_id: string | null;
  material_id: string | null;
  nombre: string;
  unidad: string;
  actual_material: number | null;
  actual_mano_obra: number | null;
  precio_material: number | null;
  precio_mano_obra: number | null;
  motivo: string | null;
  estado: "pendiente" | "aprobada" | "rechazada";
  observaciones: string | null;
  revisada_at: string | null;
}

const fecha = (f: string) =>
  new Date(f).toLocaleDateString("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

export default async function PreciosSugeridosPage() {
  const { supabase } = await requerirBackPresupuestos();
  const { data, error } = await supabase
    .from("pres_sugerencias_precio")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(300)
    .returns<Fila[]>();
  if (error) return <p className="card text-sm text-amber-700">{errorMigracion024(error)}</p>;
  const pendientes = data.filter((s) => s.estado === "pendiente");
  const resueltas = data.filter((s) => s.estado !== "pendiente");

  // Precio, nombre y unidad de hoy: pudieron cambiar desde que se sugirió
  const ids = (k: "tarea_id" | "material_id") => [...new Set(pendientes.map((s) => s[k]).filter((x): x is string => !!x))];
  const [{ data: tareas }, { data: materiales }] = await Promise.all([
    supabase.from("pres_tareas").select("*").in("id", ids("tarea_id")),
    supabase.from("pres_materiales").select("id, nombre, unidad, precio").in("id", ids("material_id")),
  ]);
  const filas: FilaSugerencia[] = pendientes.map((s) => {
    const t = tareas?.find((x) => x.id === s.tarea_id);
    const m = materiales?.find((x) => x.id === s.material_id);
    return {
      id: s.id,
      tipo: s.actual_mano_obra != null ? "tarea" : "material",
      existe: !!(t ?? m),
      nombre: t?.nombre ?? m?.nombre ?? s.nombre,
      unidad: t?.unidad ?? m?.unidad ?? s.unidad,
      unidadSugerida: s.unidad,
      actualMaterial: t ? Number(t.precio_material) : m?.precio == null ? null : Number(m.precio),
      actualManoObra: t ? Number(t.precio_mano_obra) : null,
      material: s.precio_material,
      manoObra: s.precio_mano_obra,
      motivo: s.motivo,
      autor: s.autor_nombre ?? "un usuario que ya no está",
      detalle: [fecha(s.created_at), NOMBRE_SECTOR[s.sector], s.origen].filter(Boolean).join(" · "),
      // Columna de la migración 027; sin ella no hay tareas vinculadas
      delPreciario: !!t?.material_del_preciario,
    };
  });

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600">
        Precios que sugirieron los usuarios desde presupuestos, informes y comparativas, y los que la app propone al finalizar una comparativa si el
        ganador cotizó 10 % o más por arriba o por debajo de Licen. Al aprobar uno se actualiza la planilla madre o el
        preciario de materiales; podés corregirlo antes. Todos están <b>sin IVA</b>. Los presupuestos ya armados no cambian.
      </p>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Pendientes ({filas.length})</h2>
        {!filas.length && <p className="card text-sm text-slate-500">No hay precios sugeridos para revisar.</p>}
        {filas.map((f) => <PrecioSugerido key={f.id} s={f} />)}
      </section>

      {resueltas.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Resueltas</h2>
          <div className="card divide-y divide-slate-200 p-0">
            {resueltas.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <span className={s.estado === "aprobada" ? "text-emerald-700" : "text-red-600"}>{s.estado === "aprobada" ? "✓ Aprobada" : "✕ Rechazada"}</span>
                <span className="min-w-0 flex-1">
                  {s.nombre} <span className="text-slate-500">({s.unidad})</span>
                  <span className="block text-xs text-slate-500">
                    {[
                      s.precio_material != null && `Material: ${pesos(s.actual_material)} → ${pesos(s.precio_material)}`,
                      s.precio_mano_obra != null && `Mano de obra: ${pesos(s.actual_mano_obra)} → ${pesos(s.precio_mano_obra)}`,
                      `Sugerida por ${s.autor_nombre ?? "un usuario que ya no está"}`,
                      s.observaciones,
                    ].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="text-xs text-slate-500">{s.revisada_at && fecha(s.revisada_at)}</span>
                {s.estado === "rechazada" && <BotonReabrir id={s.id} accion={resolverSugerencia} />}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
