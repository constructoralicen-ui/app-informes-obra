"use client";

import { useState } from "react";
import { ajustado, ajusteExacto, mesCorto, nombreMes, type Estimacion, type Mes, type Recomendacion } from "../_lib/calculo";
import { guardarAjuste } from "../acciones";
import { CampoImporte, pct as verPct, pesos, Salida, TD, TH, useAccion } from "./campos";
import { ReferenciasIpc } from "./ReferenciasIpc";

interface Fila {
  id: string;
  nombre: string;
  puesto: string | null;
  ajusta: boolean;
  anterior: { periodo: string; base: number } | null;
  guardado: number | null;
}

/** Ajuste del mes: el porcentaje, el recomendado y el honorario base que queda para cada uno. */
export function AjusteMes({ periodo, mes, filas, estimaciones, redondeo, recomendacion: r, oficial }: { periodo: string; mes: Mes | null; filas: Fila[]; estimaciones: Estimacion[]; redondeo: number; recomendacion: Recomendacion | null; oficial: { periodo: string; ipc: number } | null }) {
  // Mientras no se elija otro, vale el recomendado, que cambia al sumar estimaciones
  const [elegido, setPct] = useState(mes?.pct ?? null);
  const pct = elegido ?? r?.sugerido ?? 0;
  // Los que se escribieron a mano (o ya estaban guardados) no cambian solos al mover el porcentaje
  const [aMano, setAMano] = useState<Record<string, number | null>>(() => Object.fromEntries(filas.flatMap((f) => (f.guardado == null ? [] : [[f.id, f.guardado]]))));
  const { ocupado, resultado, correr } = useAccion();
  const cerrado = mes?.estado === "confirmado";
  const calculado = (f: Fila) => (f.anterior ? ajustado(f.anterior.base, f.ajusta ? pct : 0, redondeo) : null);
  const exacto = (f: Fila) => (f.anterior ? ajusteExacto(f.anterior.base, f.ajusta ? pct : 0) : null);
  const base = (f: Fila) => (f.id in aMano ? aMano[f.id] : calculado(f));
  const mesAnterior = filas.flatMap((f) => (f.anterior ? [f.anterior.periodo] : [])).sort().at(-1);
  const primero = !filas.some((f) => f.anterior);
  const total = (de: (f: Fila) => number | null | undefined) => filas.reduce((a, f) => a + (de(f) ?? 0), 0);

  if (!filas.length) return <p className="card text-slate-600">Todavía no hay colaboradores. Cargalos en Configuración.</p>;
  return (
    <div className="space-y-4">
      {primero && <p className="card text-slate-600">Es el primer mes que cargás: escribí el honorario base de cada uno y guardá. Desde el mes siguiente se calcula el ajuste.</p>}
      {!primero && <div className="card grid gap-6 md:grid-cols-2">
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
                {r.origen === "indec" ? `IPC del INDEC de este mes: ${verPct(r.estimado)}.` : `${r.origen === "referencias" ? "Promedio de tus referencias" : "Todavía sin estimaciones: promedio de los últimos IPC publicados"}: ${verPct(r.estimado, 2)} (${r.referencias.map((x) => `${x.nombre}: ${verPct(x.ipc)}`).join(", ")}).`}
              </p>
              {r.balance !== 0 && <p>En los últimos 12 meses se ajustó {verPct(Math.abs(r.balance))} de {r.balance > 0 ? "más" : "menos"} que el IPC real, y se compensa.</p>}
            </>
          ) : (
            <p>No se pudo leer el IPC del INDEC. Cargá el porcentaje a mano.</p>
          )}
        </div>
      </div>}
      {!primero && <ReferenciasIpc periodo={periodo} estimaciones={estimaciones} publicado={r?.origen === "indec"} oficial={oficial} />}

      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200">
            <tr><th className={TH}>Colaborador</th><th className={TH}>Base anterior{mesAnterior && <span className="block normal-case text-celeste">{nombreMes(mesAnterior)}</span>}</th><th className={TH}>Ajuste exacto<span className="block normal-case">sin redondear</span></th><th className={TH}>Con ajuste<span className="block normal-case text-celeste">{nombreMes(periodo)}</span></th><th className={TH}>Honorario base</th><th className={TH}>Ajuste real</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filas.map((f) => {
              const [b, c, x] = [base(f), calculado(f), exacto(f)];
              return (
                <tr key={f.id}>
                  <td className={TD}>
                    <span className="font-semibold">{f.nombre}</span>
                    <span className="ml-2 text-xs text-slate-500">{f.puesto}{!f.ajusta && " · sin ajuste mensual"}</span>
                  </td>
                  <td className={TD}>{f.anterior ? <>{f.anterior.periodo !== mesAnterior && <span className="mr-2 text-xs text-amber-700">de {mesCorto(f.anterior.periodo)}</span>}{pesos(f.anterior.base)}</> : "—"}</td>
                  <td className={`${TD} text-slate-500`}>{x == null ? "—" : pesos(x)}</td>
                  <td className={TD}>{c == null ? "—" : pesos(c)}</td>
                  <td className={TD}>
                    <span className="inline-flex items-center gap-2">
                      {!cerrado && c != null && f.id in aMano && b !== c && (
                        <button type="button" className="text-xs text-celeste hover:underline" onClick={() => setAMano((m) => Object.fromEntries(Object.entries(m).filter(([id]) => id !== f.id)))}>usar el calculado</button>
                      )}
                      <CampoImporte aria-label={`Honorario base de ${f.nombre}`} className="input w-36 px-2 py-1.5 text-right" disabled={cerrado} moneda valor={b} onCambio={(n) => setAMano((m) => ({ ...m, [f.id]: n }))} />
                    </span>
                  </td>
                  <td className={TD}>{f.anterior?.base && b != null ? verPct(b / f.anterior.base - 1) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t border-slate-300 font-bold">
            <tr><td className={TD}>Total</td><td className={TD}>{pesos(total((f) => f.anterior?.base))}</td><td className={TD}>{pesos(total(exacto))}</td><td className={TD}>{pesos(total(calculado))}</td><td className={TD}>{pesos(total(base))}</td><td /></tr>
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
            onClick={() => correr(() => guardarAjuste(periodo, primero ? null : pct, filas.flatMap((f) => (base(f) == null && f.guardado == null ? [] : [{ colaborador_id: f.id, base: base(f) ?? 0 }]))))}
          >
            {ocupado ? "Guardando…" : "Guardar honorarios base"}
          </button>
          {!primero && Object.keys(aMano).length > 0 && <button type="button" className="btn-secondary" onClick={() => setAMano((m) => Object.fromEntries(Object.entries(m).filter(([id]) => !filas.find((f) => f.id === id)?.anterior)))}>Recalcular todos con {verPct(pct)}</button>}
        </div>
      )}
    </div>
  );
}
