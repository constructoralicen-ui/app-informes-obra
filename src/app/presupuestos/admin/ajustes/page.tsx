import Link from "next/link";
import { requerirBackPresupuestos as requerirAdmin } from "@/lib/auth";
import { deshacerAjuste, guardarIndicadores } from "../acciones";
import { AplicarAjuste } from "@/components/presupuestos/AplicarAjuste";
import { numeroCampo } from "@/lib/presupuestos/formato";
import {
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

export default async function AjustesPage({ searchParams }: PageProps<"/presupuestos/admin/ajustes">) {
  const { supabase } = await requerirAdmin();
  const sp = await searchParams;
  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: ZONA }).slice(0, 7);
  const mes = /^\d{4}-\d{2}$/.test(String(sp.mes ?? "")) ? String(sp.mes) : hoy;
  const periodo = `${mes}-01`;

  // Últimos 7 meses (más uno anterior para calcular variaciones)
  const meses: string[] = [periodo];
  for (let i = 0; i < 7; i++) meses.push(mesAnterior(meses[meses.length - 1]));
  const [{ data: filas }, { data: ajustes }] = await Promise.all([
    supabase.from("pres_indicadores").select("periodo, indicador, valor, variacion").in("periodo", meses).returns<FilaIndicador[]>(),
    supabase
      .from("pres_ajustes")
      .select("id, created_at, pct_material, pct_mano_obra, tareas_afectadas, estado, deshecho_at, observaciones, profiles(nombre)")
      .order("id", { ascending: false })
      .limit(50)
      .returns<Ajuste[]>(),
  ]);
  const datos = filas ?? [];
  const delMes = (clave: string) => datos.find((f) => f.periodo === periodo && f.indicador === clave);
  const recMat = recomendacion(datos, periodo, "material");
  const recMo = recomendacion(datos, periodo, "mano_obra");
  const ultimoAplicado = ajustes?.find((a) => a.estado === "aplicado")?.id;
  const sugerido = (v: number | null | undefined) => (v == null ? "" : numeroCampo(v * 100, 2));
  const columnas = meses.slice(0, 6).reverse();
  const grupos: Grupo[] = ["material", "mano_obra", "referencia"];

  return (
    <div className="space-y-6">
      {/* ---------- Recomendación ---------- */}
      <section className="grid gap-3 sm:grid-cols-2">
        {([["Materiales", recMat], ["Mano de obra", recMo]] as const).map(([titulo, rec]) => (
          <div key={titulo} className="card">
            <p className="label">Ajuste recomendado · {titulo}</p>
            <p className="text-3xl font-bold text-celeste">{rec ? pct(rec.promedio) : "—"}</p>
            <p className="text-xs text-slate-500">
              {rec
                ? `Promedio de ${rec.cantidad} indicador${rec.cantidad === 1 ? "" : "es"} de ${nombreMes(periodo)}.`
                : `Cargá indicadores de ${nombreMes(periodo)} para calcularlo.`}
            </p>
          </div>
        ))}
      </section>

      <AplicarAjuste sugeridoMaterial={sugerido(recMat?.promedio)} sugeridoManoObra={sugerido(recMo?.promedio)} />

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
          {grupos.map((g) => (
            <div key={g} className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{NOMBRE_GRUPO[g]}</p>
              {INDICADORES.filter((i) => i.grupo === g).map((i) => {
                const f = delMes(i.clave);
                const calculada = variacionDe(datos, periodo, i.clave);
                return (
                  <div key={i.clave} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[1fr_9rem_8rem_7rem]">
                    <div className="col-span-2 sm:col-span-1">
                      <p className="text-sm font-medium">{i.nombre}</p>
                      <p className="text-xs text-slate-500">{i.fuente}</p>
                    </div>
                    <input name={`valor_${i.clave}`} defaultValue={numeroCampo(f?.valor, 4)} inputMode="decimal" className="input" placeholder={i.valor} aria-label={`${i.nombre} valor`} />
                    <input name={`var_${i.clave}`} defaultValue={f?.variacion != null ? numeroCampo(Number(f.variacion) * 100, 2) : ""} inputMode="decimal" className="input" placeholder="Variación %" aria-label={`${i.nombre} variación`} />
                    <span className="text-right text-sm font-semibold text-slate-700">{pct(calculada)}</span>
                  </div>
                );
              })}
            </div>
          ))}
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
              {INDICADORES.map((i) => (
                <tr key={i.clave}>
                  <td className="px-4 py-2">{i.nombre}</td>
                  {columnas.map((m) => <td key={m} className="px-3 py-2 text-right">{pct(variacionDe(datos, m, i.clave))}</td>)}
                </tr>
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
                <span className="text-slate-500">{a.tareas_afectadas} tareas</span>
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
