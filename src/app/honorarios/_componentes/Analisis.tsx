"use client";

import { useState } from "react";
import { acumulado, mesCorto } from "../_lib/calculo";
import { cruzar, DIMENSIONES, etiqueta, type Dimension, type Hecho } from "../_lib/analisis";
import { miles, pct, pesos, TD, TH } from "./campos";

type Fuente = "ganado" | "costo";
interface Consulta { titulo: string; fuente: Fuente; filas: Dimension; columnas: Dimension | "" }

const CONSULTAS: Consulta[] = [
  { titulo: "Honorarios de cada colaborador", fuente: "ganado", filas: "colaborador", columnas: "mes" },
  { titulo: "Costo de cada obra", fuente: "costo", filas: "obra", columnas: "razon" },
  { titulo: "Costo de cada obra por mes", fuente: "costo", filas: "obra", columnas: "mes" },
  { titulo: "Quién trabajó en cada obra", fuente: "costo", filas: "obra", columnas: "colaborador" },
  { titulo: "Gasto por razón social", fuente: "costo", filas: "mes", columnas: "razon" },
];
const DE: Record<Fuente, Dimension[]> = {
  ganado: ["colaborador", "razon", "concepto", "mes", "anio"],
  costo: ["obra", "cliente", "colaborador", "razon", "concepto", "mes", "anio"],
};
const EXPLICACION: Record<Fuente, string> = {
  ganado: "Honorario base más viáticos, días trabajados y extras, sin IVA. Los adelantos no cambian el total: son parte del honorario.",
  costo: "Lo repartido en las planillas de obra, con IVA. Llevan el honorario completo, aunque una parte se haya pagado antes como adelanto. Solo cuenta los meses que tienen planilla.",
};
const AJUSTES = "Ajustes acumulados";

export function Analisis({ ganado, costo, bases, ajustes }: { ganado: Hecho[]; costo: Hecho[]; bases: { periodo: string; colaborador: string; base: number }[]; ajustes: { periodo: string; pct: number | null; ipc: number | null }[] }) {
  const meses = ajustes.map((a) => a.periodo);
  const [desde, setDesde] = useState(meses[0]);
  const [hasta, setHasta] = useState(meses[meses.length - 1]);
  const [c, setC] = useState<Consulta>(CONSULTAS[0]);
  const [solo, setSolo] = useState<{ d: Dimension; v: string }>({ d: "colaborador", v: "" });

  const dentro = (p: string) => p >= desde && p <= hasta;
  const enPeriodo = (c.fuente === "ganado" ? ganado : costo).filter((h) => dentro(h.periodo));
  const valores = [...new Set(enPeriodo.map((h) => String(h[solo.d as keyof Hecho] ?? "")))].filter(Boolean).sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const filtro = valores.includes(solo.v) ? solo.v : "";
  const hechos = filtro ? enPeriodo.filter((h) => h[solo.d as keyof Hecho] === filtro) : enPeriodo;
  const t = cruzar(hechos, c.filas, c.columnas || null);
  const mayor = Math.max(1, ...t.totalFila.values());
  const anios = [...new Set(meses.map((m) => m.slice(0, 4)))];
  const cambiar = (x: Partial<Consulta>) => setC((a) => ({ ...a, titulo: "", ...x }));

  return (
    <div className="space-y-4">
      <div className="card space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Consultas">
          {[...CONSULTAS.map((x) => x.titulo), AJUSTES].map((titulo) => (
            <button
              key={titulo} type="button" aria-pressed={c.titulo === titulo}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ${c.titulo === titulo ? "bg-navy text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
              onClick={() => { setC(CONSULTAS.find((x) => x.titulo === titulo) ?? { ...CONSULTAS[0], titulo }); setSolo({ d: "colaborador", v: "" }); }}
            >
              {titulo}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label><span className="label">Desde</span><select className="input" value={desde} onChange={(e) => { setDesde(e.target.value); if (e.target.value > hasta) setHasta(e.target.value); }}>{meses.map((m) => <option key={m} value={m}>{mesCorto(m)}</option>)}</select></label>
          <label><span className="label">Hasta</span><select className="input" value={hasta} onChange={(e) => { setHasta(e.target.value); if (e.target.value < desde) setDesde(e.target.value); }}>{meses.map((m) => <option key={m} value={m}>{mesCorto(m)}</option>)}</select></label>
          {anios.map((a) => {
            const del = meses.filter((m) => m.startsWith(a));
            return <button key={a} type="button" className="btn-secondary px-3 py-2" onClick={() => { setDesde(del[0]); setHasta(del[del.length - 1]); }}>Año {a}</button>;
          })}
          {c.titulo !== AJUSTES && (
            <>
              <label><span className="label">Qué sumar</span>
                <select className="input" value={c.fuente} onChange={(e) => {
                  const fuente = e.target.value as Fuente;
                  const vale = (d: Dimension | "") => d === "" || DE[fuente].includes(d);
                  cambiar({ fuente, filas: vale(c.filas) ? c.filas : "colaborador", columnas: vale(c.columnas) ? c.columnas : "" });
                  if (!vale(solo.d)) setSolo({ d: "colaborador", v: "" });
                }}>
                  <option value="ganado">Honorarios de colaboradores</option><option value="costo">Costo de las obras</option>
                </select>
              </label>
              <label><span className="label">Una fila por</span><select className="input" value={c.filas} onChange={(e) => cambiar({ filas: e.target.value as Dimension, ...(e.target.value === c.columnas ? { columnas: "" as const } : {}) })}>{DE[c.fuente].map((d) => <option key={d} value={d}>{DIMENSIONES[d]}</option>)}</select></label>
              <label><span className="label">Una columna por</span><select className="input" value={c.columnas} onChange={(e) => cambiar({ columnas: e.target.value as Dimension | "" })}><option value="">Solo el total</option>{DE[c.fuente].filter((d) => d !== c.filas).map((d) => <option key={d} value={d}>{DIMENSIONES[d]}</option>)}</select></label>
              <label><span className="label">Ver solo</span>
                <span className="flex gap-1">
                  <select aria-label="Filtrar por" className="input w-auto" value={solo.d} onChange={(e) => setSolo({ d: e.target.value as Dimension, v: "" })}>{DE[c.fuente].filter((d) => d !== "mes" && d !== "anio").map((d) => <option key={d} value={d}>{DIMENSIONES[d]}</option>)}</select>
                  <select aria-label="Valor del filtro" className="input w-48" value={filtro} onChange={(e) => setSolo({ ...solo, v: e.target.value })}><option value="">Todos</option>{valores.map((v) => <option key={v}>{v}</option>)}</select>
                </span>
              </label>
            </>
          )}
        </div>
      </div>

      {c.titulo === AJUSTES ? (
        <Ajustes bases={bases.filter((b) => dentro(b.periodo))} ajustes={ajustes.filter((a) => dentro(a.periodo))} />
      ) : (
        <>
          <p className="text-sm text-slate-600"><strong className="text-lg text-slate-900">{pesos(t.total)}</strong> entre {mesCorto(desde)} y {mesCorto(hasta)}{filtro && `, solo ${filtro}`}. {EXPLICACION[c.fuente]}</p>
          {!t.filas.length ? <p className="card text-slate-600">No hay datos en ese período.</p> : (
            <div className="card max-h-[75vh] overflow-auto p-0">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-panel shadow-[0_1px_0_var(--color-slate-300)]">
                  <tr><th className={TH}>{DIMENSIONES[c.filas]}</th><th className={TH}>Total</th>{t.columnas.map((x) => <th key={x} className={TH}>{etiqueta(c.columnas as Dimension, x)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {t.filas.map((f) => (
                    <tr key={f}>
                      <td className={`${TD} font-semibold`}>
                        {etiqueta(c.filas, f)}
                        <span aria-hidden className="mt-0.5 block h-1 rounded bg-celeste" style={{ width: `${Math.max(0, (t.totalFila.get(f)! / mayor) * 100)}%` }} />
                      </td>
                      <td className={`${TD} font-semibold`}>{miles(t.totalFila.get(f)!)}</td>
                      {t.columnas.map((x) => <td key={x} className={TD}>{t.celda(f, x) ? miles(t.celda(f, x)) : "—"}</td>)}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-slate-300 font-bold"><tr><td className={TD}>Total</td><td className={TD}>{miles(t.total)}</td>{t.columnas.map((x) => <td key={x} className={TD}>{miles(t.totalColumna.get(x)!)}</td>)}</tr></tfoot>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Cuánto subió cada honorario base en el período, contra el IPC acumulado de los mismos meses. */
function Ajustes({ bases, ajustes }: { bases: { periodo: string; colaborador: string; base: number }[]; ajustes: { periodo: string; pct: number | null; ipc: number | null }[] }) {
  // El primer mes es el punto de partida: su ajuste ya está dentro de la base de ese mes
  const despues = ajustes.slice(1);
  // Se comparan solo los meses que ya tienen IPC: si no, el ajuste del último parecería de más
  const conIpc = despues.filter((a) => a.ipc != null);
  const aplicado = acumulado(conIpc.map((a) => a.pct ?? 0));
  const ipc = acumulado(conIpc.map((a) => a.ipc!));
  const sinIpc = despues.filter((a) => a.ipc == null).map((a) => mesCorto(a.periodo));
  const filas = [...new Set(bases.map((b) => b.colaborador))].map((colaborador) => {
    const suyas = bases.filter((b) => b.colaborador === colaborador && b.base > 0).sort((a, b) => a.periodo.localeCompare(b.periodo));
    return { colaborador, primera: suyas[0], ultima: suyas[suyas.length - 1] };
  }).filter((f) => f.primera);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {[["Ajuste general aplicado", aplicado], ["IPC real", ipc], ["Diferencia", aplicado - ipc]].map(([n, v]) => (
          <div key={n as string} className="card"><p className="label">{n}</p><p className="text-2xl font-bold">{pct(v as number, 2)}</p></div>
        ))}
      </div>
      <p className="text-sm text-slate-600">
        Acumulado desde el honorario base del primer mes elegido hasta el del último.{sinIpc.length > 0 && ` Todavía sin IPC real, y por eso fuera de la comparación de arriba: ${sinIpc.join(", ")}.`}
      </p>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200"><tr><th className={TH}>Colaborador</th><th className={TH}>Base inicial</th><th className={TH}>Base final</th><th className={TH}>Aumento</th><th className={TH}>Aumento %</th></tr></thead>
          <tbody className="divide-y divide-slate-200">
            {filas.map((f) => (
              <tr key={f.colaborador}>
                <td className={`${TD} font-semibold`}>{f.colaborador}</td>
                <td className={TD}>{miles(f.primera.base)} <span className="text-xs text-slate-500">{mesCorto(f.primera.periodo)}</span></td>
                <td className={TD}>{miles(f.ultima.base)} <span className="text-xs text-slate-500">{mesCorto(f.ultima.periodo)}</span></td>
                <td className={TD}>{miles(f.ultima.base - f.primera.base)}</td>
                <td className={`${TD} font-semibold`}>{pct(f.ultima.base / f.primera.base - 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
