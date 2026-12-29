"use client";

import { useState } from "react";
import { ajustado, mesCorto, nombreMes, type Mes, type Recomendacion } from "../_lib/calculo";
import { guardarAjuste } from "../acciones";
import { CampoImporte, pct as verPct, pesos, Salida, TD, TH, useAccion } from "./campos";

interface Fila {
  id: string;
  nombre: string;
  puesto: string | null;
  ajusta: boolean;
  anterior: { periodo: string; base: number } | null;
  guardado: number | null;
}

/** Ajuste del mes: el porcentaje, el recomendado y el honorario base que queda para cada uno. */
export function AjusteMes({ periodo, mes, filas, redondeo, recomendacion: r }: { periodo: string; mes: Mes | null; filas: Fila[]; redondeo: number; recomendacion: Recomendacion | null }) {
  const [pct, setPct] = useState(mes?.pct ?? r?.sugerido ?? 0);
  // Los que se escribieron a mano (o ya estaban guardados) no cambian solos al mover el porcentaje
  const [aMano, setAMano] = useState<Record<string, number | null>>(() => Object.fromEntries(filas.flatMap((f) => (f.guardado == null ? [] : [[f.id, f.guardado]]))));
  const { ocupado, resultado, correr } = useAccion();
  const cerrado = mes?.estado === "confirmado";
  const calculado = (f: Fila) => (f.anterior ? ajustado(f.anterior.base, f.ajusta ? pct : 0, redondeo) : null);
  const base = (f: Fila) => (f.id in aMano ? aMano[f.id] : calculado(f));
  const total = (de: (f: Fila) => number | null | undefined) => filas.reduce((a, f) => a + (de(f) ?? 0), 0);

  if (!filas.length) return <p className="card text-slate-600">Todavía no hay colaboradores. Cargalos en Configuración o importá tu planilla de Excel.</p>;
  return (
    <div className="space-y-4">
      <div className="card grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <label className="label" htmlFor="pct">Ajuste de {nombreMes(periodo).toLowerCase()}</label>
          <div className="flex items-center gap-2">
            <CampoImporte id="pct" className="input w-28 text-right text-lg font-bold" disabled={cerrado} valor={Math.round(pct * 10000) / 100} onCambio={(n) => setPct((n ?? 0) / 100)} />
            <span className="text-lg font-bold">%</span>
          </div>
          <p className="text-sm text-slate-500">
            Se aplica al último honorario base de cada uno{redondeo > 0 && ` y se redondea a ${pesos(redondeo)}`}.
          </p>
        </div>
        <div className="space-y-1 text-sm text-slate-600">
          <p className="label">Ajuste recomendado</p>
          {r ? (
            <>
              <p className="flex flex-wrap items-center gap-3">
                <span className="text-lg font-bold text-slate-900">{verPct(r.sugerido)}</span>
                {!cerrado && r.sugerido !== pct && <button type="button" className="btn-secondary px-3 py-1" onClick={() => setPct(r.sugerido)}>Usar este</button>}
              </p>
              <p>
                {r.publicado ? `IPC del INDEC de este mes: ${verPct(r.estimado)}.` : `Promedio de los últimos IPC publicados: ${verPct(r.estimado, 2)} (${r.referencias.map((x) => `${mesCorto(x.periodo)}: ${verPct(x.ipc)}`).join(", ")}).`}
              </p>
              {r.balance !== 0 && <p>En los últimos 12 meses se ajustó {verPct(Math.abs(r.balance))} de {r.balance > 0 ? "más" : "menos"} que el IPC real, y se compensa.</p>}
              <p className="text-xs text-slate-500">Es una estimación provisoria: después se suman las referencias que elijas.</p>
            </>
          ) : (
            <p>No se pudo leer el IPC del INDEC. Cargá el porcentaje a mano.</p>
          )}
        </div>
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200">
            <tr><th className={TH}>Colaborador</th><th className={TH}>Base anterior</th><th className={TH}>Con ajuste</th><th className={TH}>Honorario base</th><th className={TH}>Ajuste real</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filas.map((f) => {
              const [b, c] = [base(f), calculado(f)];
              return (
                <tr key={f.id}>
                  <td className={TD}>
                    <span className="font-semibold">{f.nombre}</span>
                    <span className="ml-2 text-xs text-slate-500">{f.puesto}{!f.ajusta && " · sin ajuste mensual"}</span>
                  </td>
                  <td className={TD}>{f.anterior ? <span title={nombreMes(f.anterior.periodo)}>{pesos(f.anterior.base)}</span> : "—"}</td>
                  <td className={TD}>{c == null ? "—" : pesos(c)}</td>
                  <td className={TD}>
                    <span className="inline-flex items-center gap-2">
                      {!cerrado && c != null && f.id in aMano && b !== c && (
                        <button type="button" className="text-xs text-celeste hover:underline" onClick={() => setAMano((m) => Object.fromEntries(Object.entries(m).filter(([id]) => id !== f.id)))}>usar el calculado</button>
                      )}
                      <CampoImporte aria-label={`Honorario base de ${f.nombre}`} className="input w-36 px-2 py-1.5 text-right" disabled={cerrado} valor={b} onCambio={(n) => setAMano((m) => ({ ...m, [f.id]: n }))} />
                    </span>
                  </td>
                  <td className={TD}>{f.anterior?.base && b != null ? verPct(b / f.anterior.base - 1) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t border-slate-300 font-bold">
            <tr><td className={TD}>Total</td><td className={TD}>{pesos(total((f) => f.anterior?.base))}</td><td className={TD}>{pesos(total(calculado))}</td><td className={TD}>{pesos(total(base))}</td><td /></tr>
          </tfoot>
        </table>
      </div>

      <Salida r={resultado} />
      {cerrado ? (
        <p className="text-sm text-slate-500">Este mes está confirmado. Para modificarlo, reabrilo desde la planilla de obras.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button" className="btn-primary" disabled={ocupado}
            onClick={() => correr(() => guardarAjuste(periodo, pct, filas.map((f) => ({ colaborador_id: f.id, base: base(f) ?? 0 }))))}
          >
            {ocupado ? "Guardando…" : "Guardar honorarios base"}
          </button>
          {Object.keys(aMano).length > 0 && <button type="button" className="btn-secondary" onClick={() => setAMano((m) => Object.fromEntries(Object.entries(m).filter(([id]) => !filas.find((f) => f.id === id)?.anterior)))}>Recalcular todos con {verPct(pct)}</button>}
        </div>
      )}
    </div>
  );
}
