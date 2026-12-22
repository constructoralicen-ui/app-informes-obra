import Link from "next/link";
import { puedeBackPresupuestos, requerirSector, requerirSesion } from "@/lib/auth";
import { cargarConsumos, cargarMadre, todasLasFilas } from "@/lib/presupuestos/datos";
import { sumarIva } from "@/lib/presupuestos/iva";
import { pesos } from "@/lib/presupuestos/formato";
import { EdicionBase, EditarBase } from "@/components/presupuestos/EditarBase";
import { claveTexto } from "@/lib/presupuestos/texto";

type Vista = "mdo" | "materiales" | "ambos";
const VISTAS: Record<Vista, { nombre: string; titulo: string; buscar: string }> = {
  mdo: { nombre: "Mano de obra", titulo: "Costo de mano de obra", buscar: "Buscar tarea o rubro (ej. mampostería, pintura)" },
  materiales: { nombre: "Materiales", titulo: "Costo de materiales", buscar: "Buscar tarea, rubro o material (ej. mampostería, cemento)" },
  ambos: { nombre: "Ambos", titulo: "Consulta de precios", buscar: "Buscar tarea, rubro o material (ej. mampostería, pintura, cemento)" },
};

export default async function ConsultarPreciosPage({ searchParams }: PageProps<"/presupuestos/precios">) {
  const { supabase } = await requerirSesion();
  const parametros = await searchParams;
  const q = String(parametros.q ?? "").trim();
  const vista: Vista = parametros.ver === "mdo" || parametros.ver === "materiales" ? parametros.ver : "ambos";
  const conMateriales = vista !== "mdo";
  const conManoDeObra = vista !== "materiales";
  const enlace = (v: Vista, texto = q) => {
    const p = new URLSearchParams({ ...(v !== "ambos" && { ver: v }), ...(texto && { q: texto }) }).toString();
    return `/presupuestos/precios${p && `?${p}`}`;
  };
  const [{ perfil }, rubros, consumos, preciario] = await Promise.all([
    requerirSector("precios"),
    cargarMadre(supabase),
    conMateriales ? cargarConsumos(supabase) : [],
    !conMateriales ? [] : todasLasFilas<{ id: string; nombre: string; unidad: string; precio: number | null; proveedor: string | null; pres_rubros_materiales: { prefijo: string; nombre: string; orden: number } | null }>((a, b) =>
      supabase.from("pres_materiales").select("id, nombre, unidad, precio, proveedor, pres_rubros_materiales(prefijo, nombre, orden)").eq("activo", true).order("nombre").order("id").range(a, b),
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
  // En la vista de materiales el preciario se ve entero aunque no se busque nada
  const materiales =
    buscado || vista === "materiales"
      ? preciario.filter(({ pres_rubros_materiales: r, ...m }) => claveTexto(`${m.nombre} ${m.proveedor ?? ""} ${r?.nombre ?? ""} ${r?.prefijo ?? ""}`).includes(buscado))
      : [];
  const porRubro = new Map<string, { prefijo: string; nombre: string; orden: number; lista: typeof materiales }>();
  for (const m of materiales) {
    const r = m.pres_rubros_materiales ?? { prefijo: "", nombre: "SIN RUBRO", orden: Infinity };
    const grupo = porRubro.get(r.prefijo);
    if (grupo) grupo.lista.push(m);
    else porRubro.set(r.prefijo, { ...r, lista: [m] });
  }
  const rubrosMateriales = [...porRubro.values()].sort((a, b) => (a.orden === b.orden ? a.prefijo.localeCompare(b.prefijo) : a.orden - b.orden));

  const precio = `px-3 py-2 text-right ${vista === "ambos" ? "max-sm:px-0 max-sm:py-1 max-sm:text-left" : ""}`;
  /** Nombre de la columna arriba de cada precio, solo donde no se ven los títulos de la tabla. */
  const rotulo = (nombre: string) => vista === "ambos" && <span className="block text-xs font-normal text-slate-500 sm:hidden">{nombre}</span>;

  return (
    <EdicionBase permitida={puedeBackPresupuestos(perfil)}>
    <div className="space-y-5">
      <div>
        <Link href="/" className="text-sm text-slate-500 hover:text-slate-800">
          ← Inicio
        </Link>
        <h1 className="text-2xl font-bold">{VISTAS[vista].titulo}</h1>
        <p className="text-sm text-slate-500">Precios vigentes de la planilla madre, por unidad. Materiales y mano de obra están <b>sin IVA</b>{conMateriales && "; en el preciario de materiales figura también el precio con IVA (21 %)"}.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(VISTAS) as Vista[]).map((v) => (
          <Link key={v} href={enlace(v)} aria-current={v === vista ? "page" : undefined} className={v === vista ? "btn bg-teal-600 text-white" : "btn-secondary"}>
            {VISTAS[v].nombre}
          </Link>
        ))}
      </div>

      <form className="flex gap-2">
        {vista !== "ambos" && <input type="hidden" name="ver" value={vista} />}
        <input key={q} name="q" defaultValue={q} autoFocus className="input" placeholder={VISTAS[vista].buscar} />
        <button className="btn-primary">Buscar</button>
        {q && <Link href={enlace(vista, "")} className="btn-secondary">Limpiar</Link>}
      </form>

      {q && <p className="text-sm text-slate-500">Encontré {cantidad} tareas{conMateriales && ` y ${materiales.length} materiales`}.</p>}

      {materiales.length > 0 && <h2 className="text-lg font-semibold">Preciario de materiales</h2>}
      {rubrosMateriales.map((r) => (
        <details key={r.prefijo} open={!!q} className="card overflow-x-auto p-0">
          <summary className="cursor-pointer px-5 py-3 font-semibold">
            <span className="mr-2 text-celeste">{r.prefijo}</span>
            {r.nombre}
            <span className="ml-2 text-xs font-normal text-slate-500">{r.lista.length} {r.lista.length === 1 ? "material" : "materiales"}</span>
          </summary>
          <table className="w-full border-t border-slate-200 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-slate-500">
                <th className="px-5 py-2">Material</th>
                <th className="hidden px-3 py-2 sm:table-cell">Unidad</th>
                <th className="hidden px-3 py-2 sm:table-cell">Proveedor</th>
                <th className="px-3 py-2 text-right max-sm:px-1">Sin IVA</th>
                <th className="px-5 py-2 text-right max-sm:pl-1 max-sm:pr-3">Con IVA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {r.lista.map((m) => (
                <tr key={m.id}>
                  <td className="px-5 py-2">
                    {m.nombre}
                    <span className="text-slate-500 sm:hidden"> · <EditarBase tipo="material" id={m.id}>{m.unidad}</EditarBase></span>
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-2 text-slate-500 sm:table-cell"><EditarBase tipo="material" id={m.id}>{m.unidad}</EditarBase></td>
                  <td className="hidden px-3 py-2 text-slate-500 sm:table-cell">{m.proveedor ?? ""}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right font-semibold max-sm:px-1">{m.precio == null ? <span className="font-normal text-slate-500">sin precio</span> : pesos(m.precio)}</td>
                  <td className="whitespace-nowrap px-5 py-2 text-right text-slate-500 max-sm:pl-1 max-sm:pr-3">{m.precio == null ? "—" : pesos(sumarIva(m.precio))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ))}
      {!resultados.length && !materiales.length && <p className="card text-sm text-slate-500">{q ? `No encontré ${conMateriales ? "tareas ni materiales" : "tareas"} con "${q}".` : "Todavía no hay precios cargados."}</p>}

      {materiales.length > 0 && resultados.length > 0 && <h2 className="text-lg font-semibold">{vista === "materiales" ? "Costo de materiales por tarea" : "Costo por tarea"}</h2>}
      {resultados.map(({ r, tareas }) => (
        <details key={r.id} open={!!q} className="card p-0">
          <summary className="cursor-pointer px-5 py-3 font-semibold">
            <span className="mr-2 text-celeste">{r.codigo}</span>
            {r.nombre}
            <span className="ml-2 text-xs font-normal text-slate-500">{tareas.length} tareas</span>
          </summary>
          <div className="overflow-x-auto border-t border-slate-200">
            {/* En el celular, con los tres precios juntos, cada tarea va en dos renglones: el nombre y abajo los precios */}
            <table className={`w-full text-sm ${vista === "ambos" ? "max-sm:block" : ""}`}>
              <thead className={vista === "ambos" ? "max-sm:hidden" : ""}>
                <tr className="text-left text-xs uppercase text-slate-500">
                  <th className="px-5 py-2">Tarea</th>
                  <th className="px-3 py-2">Unidad</th>
                  {conMateriales && <th className="px-3 py-2 text-right">Materiales sin IVA</th>}
                  {conManoDeObra && <th className="px-3 py-2 text-right">Mano de obra sin IVA</th>}
                  {vista === "ambos" && <th className="px-5 py-2 text-right">Total sin IVA</th>}
                </tr>
              </thead>
              <tbody className={`divide-y divide-slate-200 ${vista === "ambos" ? "max-sm:block" : ""}`}>
                {tareas.map((t) => {
                  const mats = materialesDe(t.id);
                  return (
                    <tr key={t.id} className={`align-top ${vista === "ambos" ? "max-sm:grid max-sm:grid-cols-3 max-sm:gap-x-2 max-sm:px-4 max-sm:py-2" : ""}`}>
                      <td className={`px-5 py-2 ${vista === "ambos" ? "max-sm:col-span-3 max-sm:px-0 max-sm:py-1" : ""}`}>
                        {t.nombre}
                        {vista === "ambos" && <span className="text-slate-500 sm:hidden"> · <EditarBase tipo="tarea" id={t.id}>{t.unidad}</EditarBase></span>}
                        {mats.length > 0 && (
                          <details className="mt-1 text-xs text-slate-500">
                            <summary className="cursor-pointer">Materiales por {t.unidad}</summary>
                            <ul className="mt-1 space-y-0.5 pl-3">
                              {mats.map((m) => (
                                <li key={m.material}>
                                  {m.material}: {m.consumo.toLocaleString("es-AR", { maximumFractionDigits: 4 })} <EditarBase tipo="material" id={m.material_id}>{m.unidad}</EditarBase>
                                  {m.desperdicio > 0 && ` (+${Math.round(m.desperdicio * 100)} % desperdicio)`}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </td>
                      <td className={`px-3 py-2 text-slate-500 ${vista === "ambos" ? "max-sm:hidden" : ""}`}><EditarBase tipo="tarea" id={t.id}>{t.unidad}</EditarBase></td>
                      {conMateriales && <td className={precio}>{rotulo("Materiales")}{pesos(t.precio_material)}</td>}
                      {conManoDeObra && <td className={precio}>{rotulo("Mano de obra")}{pesos(t.precio_mano_obra)}</td>}
                      {vista === "ambos" && <td className="px-5 py-2 text-right font-semibold max-sm:px-0 max-sm:py-1">{rotulo("Total")}{pesos(t.precio_material + t.precio_mano_obra)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </details>
      ))}
    </div>
    </EdicionBase>
  );
}
