import Link from "next/link";
import { requerirUsuario } from "@/lib/auth";
import { cargarConsumos, cargarMadre, todasLasFilas } from "@/lib/presupuestos/datos";
import { pesos } from "@/lib/presupuestos/formato";
import { claveTexto } from "@/lib/presupuestos/texto";

export default async function ConsultarPreciosPage({ searchParams }: PageProps<"/presupuestos/precios">) {
  const { supabase } = await requerirUsuario();
  const q = String((await searchParams).q ?? "").trim();
  const [rubros, consumos, preciario] = await Promise.all([
    cargarMadre(supabase),
    cargarConsumos(supabase),
    todasLasFilas<{ id: string; nombre: string; unidad: string; precio: number | null; proveedor: string | null }>((a, b) =>
      supabase.from("pres_materiales").select("id, nombre, unidad, precio, proveedor").eq("activo", true).order("nombre").range(a, b),
    ),
  ]);
  const buscado = claveTexto(q);

  const materialesDe = (tareaId: string) => consumos.filter((c) => c.tarea_id === tareaId);
  const coincide = (r: (typeof rubros)[number], t: (typeof rubros)[number]["tareas"][number]) =>
    !buscado ||
    claveTexto(`${t.nombre} ${t.subtitulo ?? ""} ${r.nombre} ${r.codigo}`).includes(buscado) ||
    materialesDe(t.id).some((c) => claveTexto(c.material).includes(buscado));
  const resultados = rubros.map((r) => ({ r, tareas: r.tareas.filter((t) => coincide(r, t)) })).filter((x) => x.tareas.length);
  const cantidad = resultados.reduce((a, x) => a + x.tareas.length, 0);
  const materiales = buscado ? preciario.filter((m) => claveTexto(`${m.nombre} ${m.proveedor ?? ""}`).includes(buscado)) : [];

  return (
    <div className="space-y-5">
      <div>
        <Link href="/presupuestos" className="text-sm text-slate-500 hover:text-slate-800">← Presupuestos</Link>
        <h1 className="text-2xl font-bold">Consultar precios</h1>
        <p className="text-sm text-slate-500">Precios vigentes de la planilla madre, por unidad, sin IVA.</p>
      </div>

      <form className="flex gap-2">
        <input name="q" defaultValue={q} autoFocus className="input" placeholder="Buscar tarea, rubro o material (ej. mampostería, pintura, cemento)" />
        <button className="btn-primary">Buscar</button>
        {q && <Link href="/presupuestos/precios" className="btn-secondary">Limpiar</Link>}
      </form>

      {q && <p className="text-sm text-slate-500">{cantidad} tareas y {materiales.length} materiales encontrados.</p>}

      {materiales.length > 0 && (
        <section className="card overflow-x-auto p-0">
          <p className="px-5 py-3 font-semibold">Materiales</p>
          <table className="w-full min-w-[32rem] border-t border-slate-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-slate-500">
                <th className="px-5 py-2">Material</th>
                <th className="px-3 py-2">Unidad</th>
                <th className="px-3 py-2">Proveedor</th>
                <th className="px-5 py-2 text-right">Precio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {materiales.map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-2">{m.nombre}</td>
                  <td className="px-3 py-2 text-slate-500">{m.unidad}</td>
                  <td className="px-3 py-2 text-slate-500">{m.proveedor ?? ""}</td>
                  <td className="px-5 py-2 text-right font-semibold">{m.precio == null ? <span className="font-normal text-slate-500">sin precio</span> : pesos(m.precio)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {!resultados.length && !materiales.length && <p className="card text-sm text-slate-500">No encontré tareas ni materiales con &quot;{q}&quot;.</p>}

      {resultados.map(({ r, tareas }) => (
        <details key={r.id} open={!!q} className="card p-0">
          <summary className="cursor-pointer px-5 py-3 font-semibold">
            <span className="mr-2 text-celeste">{r.codigo}</span>
            {r.nombre}
            <span className="ml-2 text-xs font-normal text-slate-500">{tareas.length} tareas</span>
          </summary>
          <div className="overflow-x-auto border-t border-slate-200">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase text-slate-500">
                  <th className="px-5 py-2">Tarea</th>
                  <th className="px-3 py-2">Unidad</th>
                  <th className="px-3 py-2 text-right">Materiales</th>
                  <th className="px-3 py-2 text-right">Mano de obra</th>
                  <th className="px-5 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tareas.map((t) => {
                  const mats = materialesDe(t.id);
                  return (
                    <tr key={t.id} className="align-top">
                      <td className="px-5 py-2">
                        {t.nombre}
                        {mats.length > 0 && (
                          <details className="mt-1 text-xs text-slate-500">
                            <summary className="cursor-pointer">Materiales por {t.unidad}</summary>
                            <ul className="mt-1 space-y-0.5 pl-3">
                              {mats.map((m) => (
                                <li key={m.material}>
                                  {m.material}: {m.consumo.toLocaleString("es-AR", { maximumFractionDigits: 4 })} {m.unidad}
                                  {m.desperdicio > 0 && ` (+${Math.round(m.desperdicio * 100)} % desperdicio)`}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-500">{t.unidad}</td>
                      <td className="px-3 py-2 text-right">{pesos(t.precio_material)}</td>
                      <td className="px-3 py-2 text-right">{pesos(t.precio_mano_obra)}</td>
                      <td className="px-5 py-2 text-right font-semibold">{pesos(t.precio_material + t.precio_mano_obra)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      ))}
    </div>
  );
}
