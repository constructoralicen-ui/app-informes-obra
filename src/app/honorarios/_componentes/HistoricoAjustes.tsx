"use client";

import { mesCorto, type Colaborador, type Honorario, type Mes } from "../_lib/calculo";
import { guardarIpcReal } from "../acciones";
import { CampoImporte, pct, pesos, Salida, TD, TH, useAccion } from "./campos";

/** Ajustes de los meses anteriores: lo aplicado contra el IPC real, y el honorario base de cada uno. */
export function HistoricoAjustes({ meses, colaboradores, honorarios, ipc }: { meses: Mes[]; colaboradores: Colaborador[]; honorarios: Honorario[]; ipc: Record<string, number> }) {
  const { resultado, correr } = useAccion();
  if (!meses.length) return <p className="card text-slate-600">Todavía no hay meses cargados.</p>;
  const conDatos = colaboradores.filter((c) => honorarios.some((h) => h.colaborador_id === c.id));
  const base = new Map(honorarios.map((h) => [`${h.periodo}|${h.colaborador_id}`, h.base]));
  const real = (m: Mes) => m.ipc_real ?? ipc[m.periodo] ?? null;
  const diferencia = (m: Mes) => (m.pct != null && real(m) != null ? m.pct - real(m)! : null);
  const balance = meses.reduce((a, m) => a + (diferencia(m) ?? 0), 0);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Balance entre lo ajustado y el IPC real: <strong className="text-slate-900">{pct(balance)}</strong>. El IPC sale del INDEC; si escribís otro, vale el tuyo, y si lo borrás vuelve el del INDEC.
      </p>
      <Salida r={resultado} />
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200">
            <tr>
              <th className={TH}>Mes</th><th className={TH}>Aplicado</th><th className={TH}>IPC real %</th><th className={TH}>Diferencia</th><th className={TH}>Total</th>
              {conDatos.map((c) => <th key={c.id} className={TH}>{c.nombre}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {[...meses].reverse().map((m) => {
              const d = diferencia(m);
              const r = real(m);
              return (
                <tr key={m.periodo}>
                  <td className={`${TD} font-semibold`}>{mesCorto(m.periodo)}</td>
                  <td className={TD}>{pct(m.pct)}</td>
                  <td className={TD}>
                    <CampoImporte aria-label={`IPC real de ${mesCorto(m.periodo)}`} className="input w-20 px-2 py-1 text-right" valor={r == null ? null : Math.round(r * 10000) / 100} onCambio={(n) => correr(() => guardarIpcReal(m.periodo, n == null ? null : n / 100))} />
                  </td>
                  <td className={`${TD} ${d == null || Math.abs(d) < 0.00005 ? "" : d < 0 ? "text-red-700" : "text-emerald-700"}`}>{pct(d)}</td>
                  <td className={`${TD} font-semibold`}>{pesos(conDatos.reduce((a, c) => a + (base.get(`${m.periodo}|${c.id}`) ?? 0), 0))}</td>
                  {conDatos.map((c) => <td key={c.id} className={TD}>{base.has(`${m.periodo}|${c.id}`) ? pesos(base.get(`${m.periodo}|${c.id}`)!) : "—"}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
