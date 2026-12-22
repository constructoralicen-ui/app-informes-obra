import Link from "next/link";
import { BuscadorPrecios, type Sugerencia } from "@/components/presupuestos/BuscadorPrecios";
import { puedeBackPresupuestos, requerirSector, requerirSesion } from "@/lib/auth";
import { coincide } from "@/lib/presupuestos/busqueda";
import { cargarConsumos, cargarMadre, todasLasFilas } from "@/lib/presupuestos/datos";
import { sumarIva } from "@/lib/presupuestos/iva";
import { pesos } from "@/lib/presupuestos/formato";
import { EdicionBase, EditarBase } from "@/components/presupuestos/EditarBase";
import { claveTexto } from "@/lib/presupuestos/texto";

type Vista = "mdo" | "materiales" | "ambos";
const VISTAS: Record<Vista, { nombre: string; titulo: string; buscar: string }> = {
  mdo: { nombre: "Mano de obra", titulo: "Costo de mano de obra", buscar: "Buscar tarea o rubro (ej. mampostería, pintura)" },
  materiales: { nombre: "Materiales", titulo: "Costo de materiales", buscar: "Buscar material, rubro o proveedor (ej. cemento, albañilería)" },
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
    vista === "ambos" ? cargarConsumos(supabase) : [],
    !conMateriales ? [] : todasLasFilas<{ id: string; nombre: string; unidad: string; precio: number | null; proveedor: string | null; pres_rubros_materiales: { prefijo: string; nombre: string; orden: number } | null }>((a, b) =>
      supabase.from("pres_materiales").select("id, nombre, unidad, precio, proveedor, pres_rubros_materiales(prefijo, nombre, orden)").eq("activo", true).order("nombre").order("id").range(a, b),
    ),
  ]);
  const yaSugeridos = new Set<string>();
  const sugerencias: Sugerencia[] = [];
  const sugerir = (tipo: Sugerencia["tipo"], texto: string) => {
    const clave = `${tipo}|${claveTexto(texto)}`;
    if (yaSugeridos.has(clave)) return;
    yaSugeridos.add(clave);
    sugerencias.push({ tipo, texto });
  };

  // Cada opción muestra solo lo suyo: las tareas no van en Materiales, y en Mano de obra no van las que son solo la compra
  // de un material ("Provisión de bañeras"). "Ambos" muestra todo.
  const materialesDe = (tareaId: string) => consumos.filter((c) => c.tarea_id === tareaId);
  type Rubro = (typeof rubros)[number];
  const corresponde = (t: Rubro["tareas"][number]) => vista === "ambos" || t.precio_mano_obra > 0 || !/^provisión de /i.test(t.nombre);
  const encontrada = (r: Rubro, t: Rubro["tareas"][number]) =>
    !q || coincide(`${t.nombre} ${t.subtitulo ?? ""} ${r.nombre} ${r.codigo}`, q) || materialesDe(t.id).some((c) => coincide(c.material, q));
  const visibles = conManoDeObra ? rubros.map((r) => ({ r, tareas: r.tareas.filter(corresponde) })).filter((x) => x.tareas.length) : [];
  for (const { r, tareas } of visibles) {
    sugerir("Rubro", r.nombre);
    for (const t of tareas) sugerir("Tarea", t.nombre);
  }
  const resultados = visibles.map(({ r, tareas }) => ({ r, tareas: tareas.filter((t) => encontrada(r, t)) })).filter((x) => x.tareas.length);
  const cantidad = resultados.reduce((a, x) => a + x.tareas.length, 0);

  // En la vista de materiales el preciario se ve entero aunque no se busque nada
  for (const m of preciario) {
    if (m.pres_rubros_materiales) sugerir("Rubro", m.pres_rubros_materiales.nombre);
    sugerir("Material", m.nombre);
  }
  const materiales =
    q || vista === "materiales"
      ? preciario.filter(({ pres_rubros_materiales: r, ...m }) => !q || coincide(`${m.nombre} ${m.proveedor ?? ""} ${r?.nombre ?? ""} ${r?.prefijo ?? ""}`, q))
      : [];
  const encontrados = [conManoDeObra && `${cantidad} ${cantidad === 1 ? "tarea" : "tareas"}`, conMateriales && `${materiales.length} ${materiales.length === 1 ? "material" : "materiales"}`].filter(Boolean).join(" y ");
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
        <p className="text-sm text-slate-500">
          Precios vigentes, por unidad.{" "}
          {vista === "mdo" && <>La mano de obra está <b>sin IVA</b>.</>}
          {vista === "materiales" && <>Los materiales figuran <b>sin IVA</b> y con IVA (21 %).</>}
          {vista === "ambos" && <>Materiales y mano de obra están <b>sin IVA</b>; en el preciario de materiales figura también el precio con IVA (21 %).</>}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(VISTAS) as Vista[]).map((v) => (
          <Link key={v} href={enlace(v)} aria-current={v === vista ? "page" : undefined} className={v === vista ? "btn bg-teal-600 text-white" : "btn-secondary"}>
            {VISTAS[v].nombre}
          </Link>
        ))}
      </div>

      <BuscadorPrecios key={`${vista}|${q}`} inicial={q} ver={vista === "ambos" ? null : vista} placeholder={VISTAS[vista].buscar} sugerencias={sugerencias} />

      {q && <p className="text-sm text-slate-500">Encontré {encontrados}.</p>}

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
      {!resultados.length && !materiales.length && <p className="card text-sm text-slate-500">{q ? `No encontré ${{ mdo: "tareas", materiales: "materiales", ambos: "tareas ni materiales" }[vista]} con "${q}".` : "Todavía no hay precios cargados."}</p>}

      {materiales.length > 0 && resultados.length > 0 && <h2 className="text-lg font-semibold">Costo por tarea</h2>}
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
