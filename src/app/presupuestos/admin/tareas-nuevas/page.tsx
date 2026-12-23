import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { AltasClickUp } from "@/components/comparativas/AltasClickUp";
import { pesos } from "@/lib/presupuestos/formato";
import { sectorDeOrigen, type TareaNueva } from "@/lib/presupuestos/tareasNuevas";
import { BotonReabrir } from "@/components/presupuestos/BotonReabrir";
import { TareasNuevasPendientes } from "@/components/presupuestos/TareasNuevas";
import { resolverTareaNueva } from "../acciones";

// La redacción sugerida se pide a la IA desde esta página
export const maxDuration = 120;

const fecha = (f: string) =>
  new Date(f).toLocaleDateString("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

export default async function TareasNuevasPage() {
  const { supabase } = await requerirAdmin();
  const [{ data: tareas }, { data: rubros }, { data: rubrosMateriales }] = await Promise.all([
    supabase
      .from("pres_tareas_nuevas")
      .select("*, profiles(nombre, email)")
      .order("created_at", { ascending: false })
      .limit(300)
      .returns<TareaNueva[]>(),
    supabase.from("pres_rubros").select("id, codigo, nombre").eq("activo", true).order("orden"),
    supabase.from("pres_rubros_materiales").select("id, codigo:prefijo, nombre").order("orden").order("nombre"),
  ]);
  const pendientes = tareas?.filter((t) => t.estado === "pendiente") ?? [];
  const resueltas = tareas?.filter((t) => t.estado !== "pendiente") ?? [];
  const rubro = (id: string | null) => rubros?.find((r) => r.id === id);

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600">
        Acá llegan las tareas que no estaban en la planilla madre, tal como se escribieron o se dijeron en el audio, con una
        redacción sugerida. Al aprobarla se agrega a la planilla madre o al preciario de materiales, con los precios que cargues, <b>sin IVA</b>.
      </p>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Pendientes ({pendientes.length})</h2>
        {pendientes.length ? (
          <TareasNuevasPendientes tareas={pendientes} rubros={rubros ?? []} rubrosMateriales={rubrosMateriales ?? []} />
        ) : (
          <p className="card text-sm text-slate-500">No hay tareas nuevas para revisar.</p>
        )}
      </section>

      {resueltas.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">Resueltas</h2>
          <div className="card divide-y divide-slate-200 p-0">
            {resueltas.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                <span className={t.estado === "aprobada" ? "text-emerald-700" : "text-red-600"}>
                  {t.estado === "aprobada" ? "✓ Aprobada" : "✕ Rechazada"}
                </span>
                <span className="min-w-0 flex-1">
                  {t.nombre}
                  <span className="ml-2 text-xs text-slate-500">
                    {t.material_id ? "Preciario de materiales" : (rubro(t.rubro_id)?.nombre ?? "")} {t.unidad ?? ""}
                    {t.estado === "aprobada" && ` · ${pesos(Number(t.precio_material ?? 0) + Number(t.precio_mano_obra ?? 0))} sin IVA`}
                    {t.observaciones && ` · ${t.observaciones}`}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {sectorDeOrigen(t.origen)} · Cargada por {t.cargada_por ?? t.profiles?.nombre ?? t.profiles?.email ?? "un usuario que ya no está"}
                    {t.texto_original && t.texto_original !== t.nombre && ` · Original: «${t.texto_original}»`}
                  </span>
                </span>
                <span className="text-xs text-slate-500">{t.revisada_at && fecha(t.revisada_at)}</span>
                {t.estado === "rechazada" && <BotonReabrir id={t.id} accion={resolverTareaNueva} />}
              </div>
            ))}
          </div>
        </section>
      )}

      <AltasClickUp />
    </div>
  );
}
