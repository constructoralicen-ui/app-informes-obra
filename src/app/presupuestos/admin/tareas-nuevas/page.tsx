import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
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
        Al aprobarla se agrega a la madre en el rubro que elijas, con los precios que cargues.
      </p>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Pendientes ({pendientes.length})</h2>
        {!pendientes.length && <p className="card text-sm text-slate-500">No hay tareas nuevas para revisar.</p>}
        {pendientes.map((t) => (
          <form key={t.id} action={resolverTareaNueva} className="card grid gap-3 md:grid-cols-4">
            <input type="hidden" name="id" value={t.id} />
            <p className="text-xs text-slate-500 md:col-span-4">
              {fecha(t.created_at)} · {t.profiles?.nombre ?? t.profiles?.email ?? "Usuario"}
              {t.origen && ` · ${t.origen}`}
              {t.ubicaciones && ` · Ubicación: ${t.ubicaciones}`}
            </p>
            <div className="md:col-span-2"><label className="label">Tarea</label><input name="nombre" defaultValue={t.nombre} className="input" /></div>
            <div className="md:col-span-2">
              <label className="label">Rubro</label>
              <select name="rubro_id" defaultValue={t.rubro_id ?? ""} className="input">
                <option value="">— Elegí el rubro —</option>
                {rubros?.map((r) => <option key={r.id} value={r.id}>{r.codigo} - {r.nombre}</option>)}
              </select>
            </div>
            <div><label className="label">Unidad</label><input name="unidad" defaultValue={t.unidad ?? ""} list="unidades-tn" className="input" /></div>
            <div><label className="label">$ Materiales</label><input name="precio_material" defaultValue={numeroCampo(t.precio_material)} inputMode="decimal" className="input" /></div>
            <div><label className="label">$ Mano de obra</label><input name="precio_mano_obra" defaultValue={numeroCampo(t.precio_mano_obra)} inputMode="decimal" className="input" /></div>
            <div><label className="label">Observaciones</label><input name="observaciones" defaultValue={t.observaciones ?? ""} className="input" /></div>
            <div className="flex flex-wrap gap-2 md:col-span-4">
              <button name="accion" value="aprobar" className="btn-primary">✓ Aprobar e incluir en la madre</button>
              <button name="accion" value="rechazar" className="btn-secondary text-red-600">Rechazar</button>
            </div>
          </form>
        ))}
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
                    {t.estado === "aprobada" && ` · ${pesos(Number(t.precio_material ?? 0) + Number(t.precio_mano_obra ?? 0))}`}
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
    </div>
  );
}
