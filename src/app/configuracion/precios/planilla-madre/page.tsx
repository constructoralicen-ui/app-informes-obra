import Link from "next/link";
import { requerirBackPresupuestos as requerirAdmin, requerirSesion } from "@/lib/auth";
import { guardarRubro, guardarTarea, usarPrecioDelPreciario } from "../acciones";
import { EditarBase } from "@/components/presupuestos/EditarBase";
import { numeroCampo, pesos, UNIDADES } from "@/lib/presupuestos/formato";
import { todasLasFilas } from "@/lib/presupuestos/datos";
import { DESCARGAS_PLANILLA } from "@/lib/presupuestos/planillaDatos";
import { claveTexto } from "@/lib/presupuestos/texto";

interface Rubro { id: string; codigo: string; nombre: string; orden: number; activo: boolean }
interface Tarea {
  id: string;
  rubro_id: string;
  subtitulo: string | null;
  nombre: string;
  unidad: string;
  precio_material: number;
  precio_mano_obra: number;
  activa: boolean;
  /** Migración 027: el precio de materiales se calcula con el preciario. */
  material_del_preciario?: boolean;
}

interface Consumo { tarea_id: string; consumo: number; desperdicio: number; pres_materiales: { precio: number | null } | null }

export default async function PlanillaMadrePage({ searchParams }: PageProps<"/configuracion/precios/planilla-madre">) {
  const { supabase } = await requerirSesion();
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim();
  const verInactivas = sp.inactivas === "1";

  const [, tareas, { data: rubros }, consumos] = await Promise.all([
    requerirAdmin(),
    todasLasFilas<Tarea>((a, b) =>
      supabase
        .from("pres_tareas")
        .select("*")
        .order("orden")
        .order("id")
        .range(a, b),
    ),
    supabase.from("pres_rubros").select("*").order("orden").returns<Rubro[]>(),
    todasLasFilas<Consumo>((a, b) =>
      supabase.from("pres_consumos").select("tarea_id, consumo, desperdicio, pres_materiales(precio)").order("id").range(a, b),
    ),
  ]);

  // Lo que cuestan los materiales de cada tarea según el preciario
  const costo = new Map<string, number>();
  const incompletas = new Set<string>(); // con algún material sin precio: el costo queda corto
  for (const c of consumos) {
    costo.set(c.tarea_id, (costo.get(c.tarea_id) ?? 0) + Number(c.consumo) * (1 + Number(c.desperdicio)) * Number(c.pres_materiales?.precio ?? 0));
    if (!Number(c.pres_materiales?.precio)) incompletas.add(c.tarea_id);
  }

  const buscado = claveTexto(q);
  const visibles = tareas.filter(
    (t) => (verInactivas || t.activa) && (!buscado || claveTexto(`${t.nombre} ${t.subtitulo ?? ""}`).includes(buscado)),
  );
  const activas = tareas.filter((t) => t.activa);
  const sinPrecio = activas.filter((t) => !Number(t.precio_material) && !Number(t.precio_mano_obra)).length;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">
              {rubros?.filter((r) => r.activo).length ?? 0} rubros · {activas.length} tareas activas
              {sinPrecio > 0 && <span className="text-amber-600"> · {sinPrecio} sin precio</span>}
            </p>
            <p className="text-sm text-slate-500">Los precios de materiales y de mano de obra están <b>sin IVA</b>. El IVA se suma al final de cada presupuesto.</p>
            <p className="text-sm text-slate-500">En las tareas que dicen <b>Del preciario</b>, el precio de materiales cambia solo cuando cambia el preciario.</p>
            <p className="text-sm text-slate-500">
              <b>Excel simplificado:</b> los precios actuales, para revisar o cargar. <b>Excel con macros:</b> los mismos precios en tu planilla original, con sus
              fórmulas y macros para presupuestar y ajustar.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/configuracion/importar/planilla-madre" className="btn-secondary">⬆ Importar Excel</Link>
            {DESCARGAS_PLANILLA.map((d) => <a key={d.href} href={d.href} className="btn-secondary">⬇ {d.texto}</a>)}
          </div>
        </div>

        <form className="flex flex-wrap gap-2">
          <input name="q" defaultValue={q} placeholder="Buscar tarea…" className="input max-w-sm" />
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" name="inactivas" value="1" defaultChecked={verInactivas} /> Ver desactivadas
          </label>
          <button className="btn-secondary">Buscar</button>
          {(q || verInactivas) && <Link href="/configuracion/precios/planilla-madre" className="btn-secondary">Limpiar</Link>}
        </form>

        {!rubros?.length && (
          <p className="card text-sm text-slate-600">Todavía no hay rubros. Importá el Excel madre o creá un rubro abajo.</p>
        )}

        {rubros?.map((rubro) => {
          const suyas = visibles.filter((t) => t.rubro_id === rubro.id);
          if ((q && !suyas.length) || (!rubro.activo && !verInactivas)) return null;
          let sub: string | null = null;
          return (
            <details key={rubro.id} open={!!q} className="card p-0">
              <summary className="cursor-pointer px-5 py-3 font-semibold">
                <span className="mr-2 text-celeste">{rubro.codigo}</span>
                {rubro.nombre}
                <span className="ml-2 text-xs font-normal text-slate-500">{suyas.length} tareas</span>
                {!rubro.activo && <span className="ml-2 text-xs font-normal text-amber-600">desactivado</span>}
              </summary>
              <div className="space-y-2 border-t border-slate-200 px-3 py-3 sm:px-5">
                <div className="hidden grid-cols-[1fr_5rem_8rem_8rem_7rem_5.5rem] gap-2 px-1 text-xs font-semibold uppercase text-slate-500 xl:grid">
                  <span>Tarea</span><span>Unidad</span><span>$ Mat. sin IVA</span><span>$ M.O. sin IVA</span><span>Total s/IVA</span><span />
                </div>
                {suyas.map((t) => {
                  const titulo = t.subtitulo !== sub ? (sub = t.subtitulo) : null;
                  return (
                    <div key={t.id}>
                      {titulo && <p className="mt-3 px-1 text-xs font-bold uppercase tracking-wide text-slate-500">{titulo}</p>}
                      {/* La clave cambia al guardar, así los campos toman los precios convertidos */}
                      <form
                        key={`${t.unidad}|${t.precio_material}|${t.precio_mano_obra}|${t.material_del_preciario}`}
                        action={guardarTarea}
                        className={`grid grid-cols-2 items-center gap-2 rounded-xl p-1 hover:bg-slate-50 xl:grid-cols-[1fr_5rem_8rem_8rem_7rem_5.5rem] ${t.activa ? "" : "opacity-50"}`}
                      >
                        <input type="hidden" name="id" value={t.id} />
                        <input type="hidden" name="rubro_id" value={rubro.id} />
                        <input type="hidden" name="subtitulo" value={t.subtitulo ?? ""} />
                        <input name="nombre" defaultValue={t.nombre} className="input col-span-2 xl:col-span-1" aria-label="Tarea" />
                        <input type="hidden" name="unidad" value={t.unidad} />
                        <EditarBase tipo="tarea" id={t.id} className="input">{t.unidad}</EditarBase>
                        <div>
                          <input name="precio_material" defaultValue={numeroCampo(t.precio_material)} inputMode="decimal" className="input" aria-label="Precio materiales sin IVA" />
                          {t.material_del_preciario != null && costo.has(t.id) && (t.material_del_preciario ? (
                            <span className="px-1 text-xs text-slate-500" title="Se calcula con el preciario y los materiales de la tarea. Si escribís otro precio, queda el tuyo.">Del preciario</span>
                          ) : incompletas.has(t.id) ? (
                            <span className="px-1 text-xs text-slate-500" title="Alguno de sus materiales no tiene precio en el preciario.">Precio propio</span>
                          ) : (
                            <button formAction={usarPrecioDelPreciario} className="px-1 text-left text-xs text-celeste hover:underline" title="Tiene un precio propio. Tocá para calcularlo con el preciario.">
                              Usar preciario: {pesos(costo.get(t.id))}
                            </button>
                          ))}
                        </div>
                        <input name="precio_mano_obra" defaultValue={numeroCampo(t.precio_mano_obra)} inputMode="decimal" className="input" aria-label="Precio mano de obra sin IVA" />
                        <span className="text-right text-sm text-slate-700">{pesos(Number(t.precio_material) + Number(t.precio_mano_obra))}</span>
                        <div className="flex gap-1">
                          <button className="btn-secondary px-2 py-1.5" title="Guardar">💾</button>
                          <button
                            name="activa"
                            value={t.activa ? "false" : "true"}
                            className="btn-secondary px-2 py-1.5"
                            title={t.activa ? "Desactivar (no aparece para presupuestar)" : "Volver a activar"}
                          >
                            {t.activa ? "🚫" : "↺"}
                          </button>
                        </div>
                      </form>
                    </div>
                  );
                })}

                <form action={guardarTarea} className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-dashed border-slate-300 p-2 xl:grid-cols-[1fr_5rem_8rem_8rem_auto]">
                  <input type="hidden" name="rubro_id" value={rubro.id} />
                  <input name="nombre" required placeholder="Nueva tarea en este rubro" className="input col-span-2 xl:col-span-1" />
                  <input name="unidad" required placeholder="Unidad" list="unidades" className="input" />
                  <input name="precio_material" placeholder="$ Mat. sin IVA" inputMode="decimal" className="input" />
                  <input name="precio_mano_obra" placeholder="$ M.O. sin IVA" inputMode="decimal" className="input" />
                  <button className="btn-primary">+ Agregar</button>
                </form>

                <form action={guardarRubro} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <input type="hidden" name="id" value={rubro.id} />
                  <span className="text-slate-500">Rubro:</span>
                  <input name="codigo" defaultValue={rubro.codigo} className="input w-16" aria-label="Código" />
                  <input name="nombre" defaultValue={rubro.nombre} className="input max-w-xs" aria-label="Nombre del rubro" />
                  <button className="btn-secondary px-3 py-1.5">Guardar rubro</button>
                  <button name="activo" value={rubro.activo ? "false" : "true"} className="btn-secondary px-3 py-1.5">
                    {rubro.activo ? "Desactivar rubro" : "Activar rubro"}
                  </button>
                </form>
              </div>
            </details>
          );
        })}

        <form action={guardarRubro} className="card flex flex-wrap items-end gap-2">
          <div><label className="label">Código</label><input name="codigo" placeholder="41" className="input w-20" /></div>
          <div className="flex-1"><label className="label">Nuevo rubro</label><input name="nombre" required className="input" /></div>
          <button className="btn-primary">+ Crear rubro</button>
        </form>
        <datalist id="unidades">{UNIDADES.map((u) => <option key={u} value={u} />)}</datalist>
      </section>
    </div>
  );
}
