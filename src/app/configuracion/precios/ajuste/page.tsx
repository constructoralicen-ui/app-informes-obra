import Link from "next/link";
import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { deshacerAjuste, guardarIndicadores } from "../acciones";
import { AplicarAjuste, type Recomendado } from "@/components/presupuestos/AplicarAjuste";
import { numeroCampo } from "@/lib/presupuestos/formato";
import { detalleAjuste } from "@/lib/presupuestos/ajuste";
import { Fragment } from "react";
import { PAGINA_CAC, combinar, obtenerCac } from "@/lib/presupuestos/cac";
import { PAGINA_ICC, PAGINA_IPC, obtenerIcc, obtenerIpc } from "@/lib/presupuestos/indec";
import {
  FAMILIAS,
  INDICADORES,
  NOMBRE_GRUPO,
  mesAnterior,
  nombreMes,
  pct,
  recomendacion,
  variacionDe,
  type FilaIndicador,
  type Grupo,
} from "@/lib/presupuestos/indicadores";

interface Ajuste {
  id: number;
  created_at: string;
  pct_material: number;
  pct_mano_obra: number;
  tareas_afectadas: number;
  estado: "aplicado" | "deshecho";
  deshecho_at: string | null;
  observaciones: string | null;
  profiles: { nombre: string | null } | null;
}

const ZONA = "America/Argentina/Buenos_Aires";
const fechaHora = (f: string) => new Date(f).toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short", timeZone: ZONA });

export default async function AjustesPage({ searchParams }: PageProps<"/configuracion/precios/ajuste">) {
  const { supabase } = await requerirAdmin();
  const sp = await searchParams;
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: ZONA }).slice(0, 7);
  const mes = /^\d{4}-\d{2}$/.test(String(sp.mes ?? "")) ? String(sp.mes) : hoy;
  const periodo = `${mes}-01`;

  // Últimos 7 meses (más uno anterior para calcular variaciones)
  const meses: string[] = [periodo];
  for (let i = 0; i < 7; i++) meses.push(mesAnterior(meses[meses.length - 1]));
  const [{ data: filas }, { data: ajustes }, { data: alcances }, cac, icc, ipc] = await Promise.all([
    supabase.from("pres_indicadores").select("periodo, indicador, valor, variacion").in("periodo", meses).returns<FilaIndicador[]>(),
    supabase
      .from("pres_ajustes")
      .select("id, created_at, pct_material, pct_mano_obra, tareas_afectadas, estado, deshecho_at, observaciones, profiles(nombre)")
      .order("id", { ascending: false })
      .limit(50)
      .returns<Ajuste[]>(),
    // Aparte, para que la página ande aunque falte la migración 027
    supabase.from("pres_ajustes").select("id, materiales_afectados, tareas_recalculadas, tareas_afectadas").order("id", { ascending: false }).limit(50),
    obtenerCac(),
    obtenerIcc(),
    obtenerIpc(),
  ]);
  const publicados = [...cac, ...icc, ...ipc];
  const datos = combinar(filas ?? [], publicados.filter((f) => meses.includes(f.periodo)));
  const publicadoDelMes = (clave: string) => publicados.find((f) => f.periodo === periodo && f.indicador === clave)?.valor;
  const fuentes = [
    { nombre: "CAC", sitio: "iKiwi", pagina: PAGINA_CAC, filas: cac },
    { nombre: "ICC", sitio: "INDEC", pagina: PAGINA_ICC, filas: icc },
    { nombre: "IPC", sitio: "INDEC", pagina: PAGINA_IPC, filas: ipc },
  ].map((f) => ({ ...f, ultimo: f.filas.reduce((max, x) => (x.periodo > max ? x.periodo : max), "") }));
  const delMes = (clave: string) => datos.find((f) => f.periodo === periodo && f.indicador === clave);
  // Recomendación del mes elegido o, si todavía no hay índices publicados, la del último mes que sí tiene
  const recomendado = (grupo: Grupo): Recomendado | null => {
    const m = meses.find((x) => recomendacion(datos, x, grupo));
    const rec = m && recomendacion(datos, m, grupo);
    if (!rec) return null;
    const detalle = INDICADORES.filter((i) => i.grupo === grupo).flatMap((i) => {
      const v = variacionDe(datos, m, i.clave);
      return v == null ? [] : [`${FAMILIAS.find((f) => f.clave === i.familia)?.nombre} ${pct(v)}`];
    });
    return {
      texto: pct(rec.promedio),
      campo: numeroCampo(rec.promedio * 100, 2),
      mes: nombreMes(m),
      detalle: `${detalle.length > 1 ? "Promedio de " : "Según "}${detalle.join(" · ")}`,
      esDelMes: m === periodo,
    };
  };
  const alcance = new Map(alcances?.map((a) => [a.id, a]));
  const ultimoAplicado = ajustes?.find((a) => a.estado === "aplicado")?.id;
  const columnas = meses.slice(0, 6).reverse();
  const grupos: Grupo[] = ["material", "mano_obra", "referencia"];
  const indicadorDe = (familia: string, grupo: Grupo) => INDICADORES.find((i) => i.familia === familia && i.grupo === grupo);

  return (
    <div className="space-y-6">
      {/* ---------- Ajuste del mes, con su recomendación ---------- */}
      <AplicarAjuste key={periodo} mes={nombreMes(periodo)} material={recomendado("material")} manoObra={recomendado("mano_obra")} />

      {/* ---------- Carga de indicadores del mes ---------- */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-semibold">Indicadores de {nombreMes(periodo)}</h2>
          <form className="flex items-end gap-2">
            <div><label className="label">Mes</label><input type="month" name="mes" defaultValue={mes} className="input" /></div>
            <button className="btn-secondary">Ver</button>
          </form>
        </div>
        <form action={guardarIndicadores} className="card space-y-4">
          <input type="hidden" name="periodo" value={mes} />
          <p className="text-sm text-slate-600">
            Cargá el <b>valor</b> del índice (o el valor hora de UOCRA) y la variación se calcula sola contra el mes
            anterior. Si ya tenés el porcentaje publicado, escribilo directo en <b>Variación %</b>.
          </p>
          <div className="space-y-1 text-sm text-slate-600">
            <p>
              El CAC, el ICC y el IPC se completan solos; UOCRA se carga a mano. Si escribís otro valor, vale el tuyo; si lo
              borrás, vuelve el publicado.
            </p>
            <ul className="flex flex-wrap gap-x-6 gap-y-1">
              {fuentes.map((f) => (
                <li key={f.nombre}>
                  <b>{f.nombre}</b> (<a href={f.pagina} target="_blank" rel="noreferrer" className="underline">{f.sitio}</a>):{" "}
                  {f.ultimo ? (
                    <>último mes <Link href={`?mes=${f.ultimo.slice(0, 7)}`} className="underline">{nombreMes(f.ultimo)}</Link></>
                  ) : (
                    <span className="text-amber-600">no se pudo traer, podés cargarlo a mano</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm">
              <thead className="text-xs uppercase text-slate-500">
                <tr>
                  <th rowSpan={2} className="py-1 pr-3 text-left align-bottom">Indicador</th>
                  {grupos.map((g) => <th key={g} colSpan={2} className="border-l border-slate-200 px-3 py-1">{NOMBRE_GRUPO[g]}</th>)}
                </tr>
                <tr>
                  {grupos.map((g) => (
                    <Fragment key={g}>
                      <th className="border-l border-slate-200 px-3 py-1 text-left">Valor</th>
                      <th className="px-3 py-1 text-left">Variación %</th>
                    </Fragment>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {FAMILIAS.map((fam) => (
                  <tr key={fam.clave} className="align-top">
                    <td className="py-2 pr-3">
                      <p className="font-medium">{fam.nombre}</p>
                      <p className="text-xs text-slate-500">{fam.detalle}</p>
                    </td>
                    {grupos.map((g) => {
                      const i = indicadorDe(fam.clave, g);
                      if (!i) return <td key={g} colSpan={2} className="border-l border-slate-200 px-3 py-4 text-center text-slate-400">—</td>;
                      const f = delMes(i.clave);
                      const publicado = numeroCampo(publicadoDelMes(i.clave), 4);
                      const valor = numeroCampo(f?.valor, 4);
                      return (
                        // La key incluye el mes para que los campos se renueven al cambiarlo
                        <Fragment key={`${g}-${mes}`}>
                          <td className="border-l border-slate-200 px-3 py-2">
                            <input type="hidden" name={`publicado_${i.clave}`} value={publicado} />
                            <input name={`valor_${i.clave}`} defaultValue={valor} inputMode="decimal" className="input" placeholder={i.valor} aria-label={`${i.nombre} valor`} />
                            {publicado && valor !== publicado && <p className="mt-1 text-xs text-amber-600">Publicado: {publicado}</p>}
                          </td>
                          <td className="px-3 py-2">
                            <input name={`var_${i.clave}`} defaultValue={f?.variacion != null ? numeroCampo(Number(f.variacion) * 100, 2) : ""} inputMode="decimal" className="input" placeholder="%" aria-label={`${i.nombre} variación`} />
                            <p className="mt-1 text-xs font-semibold text-slate-700">{pct(variacionDe(datos, periodo, i.clave))}</p>
                          </td>
                        </Fragment>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn-primary">Guardar indicadores</button>
        </form>
      </section>

      {/* ---------- Evolución ---------- */}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Evolución mensual</h2>
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-slate-500">
                <th className="px-4 py-2">Indicador</th>
                {columnas.map((m) => (
                  <th key={m} className="px-3 py-2 text-right">
                    <Link href={`?mes=${m.slice(0, 7)}`} className="hover:text-slate-800">
                      {new Date(`${m}T12:00:00`).toLocaleDateString("es-AR", { month: "short", year: "2-digit" })}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {FAMILIAS.map((fam) => (
                <Fragment key={fam.clave}>
                  <tr className="bg-slate-100">
                    <th colSpan={columnas.length + 1} className="px-4 py-1.5 text-left text-xs font-bold uppercase tracking-wide text-slate-600">{fam.nombre}</th>
                  </tr>
                  {grupos.map((g) => {
                    const i = indicadorDe(fam.clave, g);
                    return i && (
                      <tr key={g}>
                        <td className="py-2 pl-8 pr-4">{NOMBRE_GRUPO[g]}</td>
                        {columnas.map((m) => <td key={m} className="px-3 py-2 text-right">{pct(variacionDe(datos, m, i.clave))}</td>)}
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
              {(["material", "mano_obra"] as const).map((g) => (
                <tr key={g} className="font-semibold text-celeste">
                  <td className="px-4 py-2">Recomendado {NOMBRE_GRUPO[g].toLowerCase()}</td>
                  {columnas.map((m) => <td key={m} className="px-3 py-2 text-right">{pct(recomendacion(datos, m, g)?.promedio)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ---------- Historial ---------- */}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Historial de ajustes</h2>
        {!ajustes?.length && <p className="card text-sm text-slate-500">Todavía no se aplicó ningún ajuste.</p>}
        {!!ajustes?.length && (
          <div className="card divide-y divide-slate-200 p-0">
            {ajustes.map((a) => (
              <div key={a.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm ${a.estado === "deshecho" ? "opacity-60" : ""}`}>
                <span className="w-8 text-slate-500">#{a.id}</span>
                <span className="w-40">{fechaHora(a.created_at)}</span>
                <span>Materiales <b>{pct(Number(a.pct_material))}</b></span>
                <span>Mano de obra <b>{pct(Number(a.pct_mano_obra))}</b></span>
                <span className="text-slate-500">{alcance.has(a.id) ? detalleAjuste(alcance.get(a.id)!) : `${a.tareas_afectadas} tareas`}</span>
                <span className="flex-1 text-slate-500">{a.observaciones}</span>
                {a.estado === "deshecho" ? (
                  <span className="text-xs text-amber-600">Deshecho {a.deshecho_at && fechaHora(a.deshecho_at)}</span>
                ) : a.id === ultimoAplicado ? (
                  <form action={deshacerAjuste}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className="btn-secondary px-3 py-1.5 text-xs" title="Vuelve los precios a como estaban antes de este ajuste">
                      ↺ Deshacer
                    </button>
                  </form>
                ) : (
                  <span className="text-xs text-emerald-700">Aplicado</span>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-500">
          Solo se puede deshacer el último ajuste aplicado. Al deshacer, los precios vuelven exactamente a como estaban
          antes de ese ajuste (también se pierden los cambios manuales hechos después).
        </p>
      </section>
    </div>
  );
}
