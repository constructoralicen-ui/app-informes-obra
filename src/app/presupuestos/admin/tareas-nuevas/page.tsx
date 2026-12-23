import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { AltasClickUp } from "@/components/comparativas/AltasClickUp";
import { resolverTareaNueva } from "../acciones";
import { numeroCampo, pesos, UNIDADES } from "@/lib/presupuestos/formato";

interface TareaNueva {
  id: string;
  created_at: string;
  origen: string | null;
  rubro_id: string | null;
  nombre: string;
  unidad: string | null;
  ubicaciones: string | null;
  precio_material: number | null;
  precio_mano_obra: number | null;
  estado: "pendiente" | "aprobada" | "rechazada";
  observaciones: string | null;
  revisada_at: string | null;
  profiles: { nombre: string | null; email: string } | null;
}

const FILA =
  "grid grid-cols-2 items-center gap-2 sm:grid-cols-4 xl:grid-cols-[9rem_minmax(16rem,1fr)_12rem_4.5rem_7rem_7rem_10rem_7.5rem]";
const CAMPO = "input min-w-0 px-2 py-1.5";

const fecha = (f: string) =>
  new Date(f).toLocaleDateString("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" });

export default async function TareasNuevasPage() {
  const { supabase } = await requerirAdmin();
  const [{ data: tareas }, { data: rubros }] = await Promise.all([
    supabase
      .from("pres_tareas_nuevas")
      .select("*, profiles(nombre, email)")
      .order("created_at", { ascending: false })
      .limit(300)
      .returns<TareaNueva[]>(),
    supabase.from("pres_rubros").select("id, codigo, nombre").eq("activo", true).order("orden"),
  ]);
  const pendientes = tareas?.filter((t) => t.estado === "pendiente") ?? [];
  const resueltas = tareas?.filter((t) => t.estado !== "pendiente") ?? [];
  const rubro = (id: string | null) => rubros?.find((r) => r.id === id);

  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600">
        Acá llegan las tareas que los usuarios crean al armar un presupuesto porque no estaban en la planilla madre.
        Al aprobarla se agrega a la madre en el rubro que elijas, con los precios que cargues, <b>sin IVA</b>.
      </p>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Pendientes ({pendientes.length})</h2>
        {!pendientes.length && <p className="card text-sm text-slate-500">No hay tareas nuevas para revisar.</p>}
        {pendientes.length > 0 && (
          <div className="card space-y-1 p-3">
            <div className={`${FILA} hidden px-1 text-xs font-semibold uppercase text-slate-500 xl:grid`}>
              <span>Origen</span><span>Tarea</span><span>Rubro</span><span>Unidad</span><span>$ Mat. s/IVA</span><span>$ M.O. s/IVA</span><span>Observaciones</span><span />
            </div>
            {pendientes.map((t) => {
              const autor = t.profiles?.nombre ?? t.profiles?.email ?? "Usuario";
              const detalle = [fecha(t.created_at), autor, t.origen, t.ubicaciones && `Ubicación: ${t.ubicaciones}`].filter(Boolean).join(" · ");
              return (
                <form key={t.id} action={resolverTareaNueva} className={`${FILA} rounded-xl p-1 hover:bg-slate-50`}>
                  <input type="hidden" name="id" value={t.id} />
                  <span className="col-span-2 truncate text-xs text-slate-500 sm:col-span-4 xl:col-span-1" title={detalle}>{detalle}</span>
                  <input name="nombre" defaultValue={t.nombre} className={`${CAMPO} col-span-2 xl:col-span-1`} aria-label="Tarea" title={t.nombre} />
                  <select name="rubro_id" defaultValue={t.rubro_id ?? ""} className={`${CAMPO} col-span-2 xl:col-span-1`} aria-label="Rubro">
                    <option value="">Elegí el rubro</option>
                    {rubros?.map((r) => <option key={r.id} value={r.id}>{r.codigo} - {r.nombre}</option>)}
                  </select>
                  <input name="unidad" defaultValue={t.unidad ?? ""} list="unidades-tn" className={CAMPO} placeholder="Unidad" aria-label="Unidad" />
                  <input name="precio_material" defaultValue={numeroCampo(t.precio_material)} inputMode="decimal" className={CAMPO} placeholder="$ Mat. s/IVA" aria-label="Precio materiales sin IVA" />
                  <input name="precio_mano_obra" defaultValue={numeroCampo(t.precio_mano_obra)} inputMode="decimal" className={CAMPO} placeholder="$ M.O. s/IVA" aria-label="Precio mano de obra sin IVA" />
                  <input name="observaciones" defaultValue={t.observaciones ?? ""} className={CAMPO} placeholder="Observaciones" aria-label="Observaciones" />
                  <div className="col-span-2 flex justify-end gap-1 sm:col-span-4 xl:col-span-1">
                    <button name="accion" value="aprobar" className="btn-primary px-2 py-1.5 text-xs" title="Aprobar e incluir en la planilla madre">✓ Aprobar</button>
                    <button name="accion" value="rechazar" className="btn-secondary px-2 py-1.5 text-xs text-red-600" title="Rechazar">✕</button>
                  </div>
                </form>
              );
            })}
          </div>
        )}
        <datalist id="unidades-tn">{UNIDADES.map((u) => <option key={u} value={u} />)}</datalist>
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
                <span className="flex-1">
                  {t.nombre}
                  <span className="ml-2 text-xs text-slate-500">
                    {rubro(t.rubro_id)?.nombre ?? ""} {t.unidad ?? ""}
                    {t.estado === "aprobada" && ` · ${pesos(Number(t.precio_material ?? 0) + Number(t.precio_mano_obra ?? 0))} sin IVA`}
                    {t.observaciones && ` · ${t.observaciones}`}
                  </span>
                </span>
                <span className="text-xs text-slate-500">{t.revisada_at && fecha(t.revisada_at)}</span>
                {t.estado === "rechazada" && (
                  <form action={resolverTareaNueva}>
                    <input type="hidden" name="id" value={t.id} />
                    <button name="accion" value="reabrir" className="text-xs text-celeste">Volver a pendiente</button>
                  </form>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <AltasClickUp />
    </div>
  );
}
