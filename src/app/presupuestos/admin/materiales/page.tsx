import Link from "next/link";
import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { eliminarConsumo, guardarConsumo } from "../acciones";
import { claveTexto } from "@/lib/presupuestos/texto";
import { numeroCampo, UNIDADES } from "@/lib/presupuestos/formato";

interface TareaFila { id: string; nombre: string; unidad: string; rubro_id: string; pres_consumos: { count: number }[] }
interface Consumo {
  id: string;
  consumo: number;
  desperdicio: number;
  observaciones: string | null;
  material_id: string;
  pres_materiales: { nombre: string; unidad: string };
}

export default async function MaterialesPorTareaPage({ searchParams }: PageProps<"/presupuestos/admin/materiales">) {
  const { supabase } = await requerirAdmin();
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim();
  const tareaId = String(sp.tarea ?? "");
  const soloConConsumos = sp.todas !== "1";

  const tareas: TareaFila[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data } = await supabase
      .from("pres_tareas")
      .select("id, nombre, unidad, rubro_id, pres_consumos(count)")
      .eq("activa", true)
      .order("orden")
      .range(desde, desde + 999);
    tareas.push(...((data ?? []) as TareaFila[]));
    if (!data || data.length < 1000) break;
  }
  const [{ data: rubros }, { data: materiales }, { data: consumos }] = await Promise.all([
    supabase.from("pres_rubros").select("id, codigo, nombre").order("orden"),
    supabase.from("pres_materiales").select("id, nombre, unidad").order("nombre"),
    tareaId
      ? supabase
          .from("pres_consumos")
          .select("id, consumo, desperdicio, observaciones, material_id, pres_materiales(nombre, unidad)")
          .eq("tarea_id", tareaId)
          .order("orden")
          .returns<Consumo[]>()
      : Promise.resolve({ data: null }),
  ]);

  const cantidad = (t: TareaFila) => t.pres_consumos?.[0]?.count ?? 0;
  const buscado = claveTexto(q);
  const lista = tareas.filter((t) => (buscado ? claveTexto(t.nombre).includes(buscado) : !soloConConsumos || cantidad(t) > 0));
  const conConsumos = tareas.filter((t) => cantidad(t) > 0).length;
  const elegida = tareas.find((t) => t.id === tareaId);
  const rubroDe = (id: string) => rubros?.find((r) => r.id === id);
  const enlace = (extra: Record<string, string>) =>
    `/presupuestos/admin/materiales?${new URLSearchParams({ ...(q ? { q } : {}), ...(!soloConConsumos ? { todas: "1" } : {}), ...extra })}`;

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <aside className="space-y-3">
        <p className="text-sm text-slate-500">
          {conConsumos} de {tareas.length} tareas tienen materiales cargados.
        </p>
        <form className="flex gap-2">
          <input name="q" defaultValue={q} placeholder="Buscar tarea…" className="input" />
          {tareaId && <input type="hidden" name="tarea" value={tareaId} />}
          <button className="btn-secondary">🔍</button>
        </form>
        {!q && (
          <Link href={soloConConsumos ? `/presupuestos/admin/materiales?todas=1` : `/presupuestos/admin/materiales`} className="text-sm text-celeste">
            {soloConConsumos ? "Ver también las tareas sin materiales" : "Ver solo las que tienen materiales"}
          </Link>
        )}
        <div className="card max-h-[70vh] space-y-0.5 overflow-y-auto p-2">
          {lista.length === 0 && <p className="p-2 text-sm text-slate-500">No hay tareas para mostrar.</p>}
          {lista.map((t) => (
            <Link
              key={t.id}
              href={enlace({ tarea: t.id })}
              className={`flex items-start justify-between gap-2 rounded-lg px-2 py-1.5 text-sm ${t.id === tareaId ? "bg-slate-200 text-slate-900" : "text-slate-700 hover:bg-slate-100"}`}
            >
              <span>
                <span className="mr-1 text-xs text-celeste">{rubroDe(t.rubro_id)?.codigo}</span>
                {t.nombre}
              </span>
              {cantidad(t) > 0 && <span className="shrink-0 text-xs text-slate-500">{cantidad(t)}</span>}
            </Link>
          ))}
        </div>
      </aside>

      <section className="space-y-4">
        {!elegida ? (
          <div className="card text-sm text-slate-600">
            Elegí una tarea para ver y editar cuánto material lleva por unidad. Con esto se arma solo el listado de
            materiales de cada presupuesto: cantidad de la tarea × consumo × (1 + desperdicio).
          </div>
        ) : (
          <>
            <div>
              <p className="text-xs text-slate-500">{rubroDe(elegida.rubro_id)?.nombre}</p>
              <h2 className="text-lg font-semibold">{elegida.nombre}</h2>
              <p className="text-sm text-slate-500">Consumo por cada {elegida.unidad} de la tarea</p>
            </div>

            <div className="card space-y-2">
              <div className="hidden grid-cols-[1fr_7rem_6rem_1fr_5.5rem] gap-2 px-1 text-xs font-semibold uppercase text-slate-500 md:grid">
                <span>Material</span><span>Consumo</span><span>Desperd. %</span><span>Observaciones</span><span />
              </div>
              {!consumos?.length && <p className="text-sm text-slate-500">Esta tarea todavía no tiene materiales.</p>}
              {consumos?.map((c) => (
                <div key={c.id} className="grid grid-cols-2 items-center gap-2 md:grid-cols-[1fr_7rem_6rem_1fr_5.5rem]">
                  <form action={guardarConsumo} id={`c-${c.id}`} className="contents">
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="tarea_id" value={elegida.id} />
                    <input type="hidden" name="material_id" value={c.material_id} />
                    <span className="col-span-2 text-sm md:col-span-1">
                      {c.pres_materiales?.nombre} <span className="text-slate-500">({c.pres_materiales?.unidad})</span>
                    </span>
                    <input name="consumo" defaultValue={numeroCampo(c.consumo, 4)} inputMode="decimal" className="input" aria-label="Consumo" />
                    <input name="desperdicio" defaultValue={numeroCampo(Number(c.desperdicio) * 100, 2)} inputMode="decimal" className="input" aria-label="Desperdicio %" />
                    <input name="observaciones" defaultValue={c.observaciones ?? ""} className="input col-span-2 md:col-span-1" aria-label="Observaciones" />
                  </form>
                  <div className="flex gap-1">
                    <button form={`c-${c.id}`} className="btn-secondary px-2 py-1.5" title="Guardar">💾</button>
                    <form action={eliminarConsumo}>
                      <input type="hidden" name="id" value={c.id} />
                      <button className="btn-secondary px-2 py-1.5 text-red-600" title="Quitar material">✕</button>
                    </form>
                  </div>
                </div>
              ))}
            </div>

            <form action={guardarConsumo} className="card grid gap-3 md:grid-cols-2">
              <input type="hidden" name="tarea_id" value={elegida.id} />
              <h3 className="font-semibold md:col-span-2">Agregar material</h3>
              <div className="md:col-span-2">
                <label className="label">Material existente</label>
                <select name="material_id" className="input" defaultValue="">
                  <option value="">— Elegí uno o cargá uno nuevo abajo —</option>
                  {materiales?.map((m) => (
                    <option key={m.id} value={m.id}>{m.nombre} ({m.unidad})</option>
                  ))}
                </select>
              </div>
              <div><label className="label">…o material nuevo</label><input name="material_nuevo" className="input" placeholder="Ej. Ladrillo hueco 18x18x33" /></div>
              <div>
                <label className="label">Unidad del material nuevo</label>
                <input name="unidad_material" list="unidades-mat" className="input" placeholder="U, BOLSA, M3…" />
              </div>
              <div><label className="label">Consumo por {elegida.unidad}</label><input name="consumo" required inputMode="decimal" className="input" placeholder="Ej. 16 o 0,036" /></div>
              <div><label className="label">Desperdicio %</label><input name="desperdicio" defaultValue="5" inputMode="decimal" className="input" /></div>
              <div className="md:col-span-2"><label className="label">Observaciones</label><input name="observaciones" className="input" placeholder="Ej. Mortero 1/4:1:4" /></div>
              <div><button className="btn-primary">+ Agregar material</button></div>
              <datalist id="unidades-mat">{UNIDADES.map((u) => <option key={u} value={u} />)}</datalist>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
