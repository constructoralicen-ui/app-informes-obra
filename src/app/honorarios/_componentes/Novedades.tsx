"use client";

import { useState } from "react";
import { mesCorto, nombreMes, TIPOS_NOVEDAD, type Novedad, type TipoNovedad, type TotalColaborador } from "../_lib/calculo";
import { borrarNovedad, copiarViaticos, guardarNovedad } from "../acciones";
import { CampoImporte, miles, pesos, Salida, TD, TH, useAccion } from "./campos";

const nombreTipo = (t: TipoNovedad) => TIPOS_NOVEDAD.find((x) => x.clave === t)!.nombre;
const dia = (f: string | null) => (f ? f.split("-").reverse().join("/") : "");

interface Persona { id: string; nombre: string; total: TotalColaborador }

export function NovedadesMes({ periodo, cerrado, valorDia, novedades, personas }: { periodo: string; cerrado: boolean; valorDia: number; novedades: Novedad[]; personas: Persona[] }) {
  const { ocupado, resultado, correr } = useAccion();
  const inicial = (tipo: TipoNovedad) => ({ colaborador: "", tipo, fecha: "", cantidad: 1 as number | null, unitario: (tipo === "dia" && valorDia ? valorDia : null) as number | null, detalle: "" });
  const [n, setN] = useState(() => inicial("adelanto"));
  const cambiar = (x: Partial<typeof n>) => setN((a) => ({ ...a, ...x }));
  if (!personas.length) return <p className="card text-slate-600">Primero guardá los honorarios base de {nombreMes(periodo).toLowerCase()} en la pestaña 1.</p>;
  const suma = (f: (t: TotalColaborador) => number) => personas.reduce((a, p) => a + f(p.total), 0);

  return (
    <div className="space-y-4">
      {cerrado ? (
        <p className="text-sm text-slate-500">Este mes está confirmado. Para modificarlo, reabrilo desde la planilla de obras.</p>
      ) : (
        <form
          className="card space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            correr(() => guardarNovedad(periodo, { ...n, colaboradores: n.colaborador ? [n.colaborador] : [], cantidad: n.cantidad ?? 0, unitario: n.unitario ?? 0 }), () => setN(inicial(n.tipo)));
          }}
        >
          <h2 className="text-lg font-semibold">Agregar novedad</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label><span className="label">Colaborador</span>
              <select className="input" required value={n.colaborador} onChange={(e) => cambiar({ colaborador: e.target.value })}>
                <option value="">Elegir…</option>
                {personas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </label>
            <label><span className="label">Novedad</span>
              <select className="input" value={n.tipo} onChange={(e) => setN({ ...inicial(e.target.value as TipoNovedad), colaborador: n.colaborador, fecha: n.fecha, detalle: n.detalle })}>
                {TIPOS_NOVEDAD.map((t) => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}
              </select>
            </label>
            {n.tipo === "dia" && <label><span className="label">Días</span><CampoImporte className="input text-right" valor={n.cantidad} onCambio={(v) => cambiar({ cantidad: v })} /></label>}
            <label><span className="label">{n.tipo === "dia" ? "Valor por día ($)" : "Importe ($)"}</span><CampoImporte className="input text-right" valor={n.unitario} onCambio={(v) => cambiar({ unitario: v })} /></label>
            <label><span className="label">Fecha (opcional)</span><input type="date" className="input" value={n.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} /></label>
            <label className="sm:col-span-2 lg:col-span-3"><span className="label">Detalle (opcional)</span><input className="input" value={n.detalle} onChange={(e) => cambiar({ detalle: e.target.value })} placeholder={n.tipo === "dia" ? "Ej. sábados 14 y 21, feriado 23" : ""} /></label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={ocupado}>Agregar</button>
            <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => correr(() => copiarViaticos(periodo))}>Copiar viáticos del mes anterior</button>
          </div>
        </form>
      )}
      <Salida r={resultado} />

      <section className="card overflow-x-auto p-0">
        <h2 className="px-4 pt-4 text-lg font-semibold">Honorarios a pagar de {nombreMes(periodo).toLowerCase()}</h2>
        <table className="mt-2 w-full text-sm">
          <thead className="border-b border-slate-200">
            <tr>
              <th className={TH}>Colaborador</th><th className={TH}>Base</th>
              {TIPOS_NOVEDAD.map((t) => <th key={t.clave} className={TH}>{t.plural}</th>)}
              <th className={TH}>Total</th><th className={TH}>IVA</th><th className={TH}>A pagar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {personas.map(({ id, nombre, total: t }) => (
              <tr key={id}>
                <td className={`${TD} font-semibold`}>{nombre}</td><td className={TD}>{miles(t.base)}</td>
                {TIPOS_NOVEDAD.map(({ clave }) => <td key={clave} className={`${TD} ${clave === "adelanto" && t.porTipo[clave] ? "text-red-700" : ""}`}>{t.porTipo[clave] ? `${clave === "adelanto" ? "−" : ""}${miles(t.porTipo[clave])}` : "—"}</td>)}
                <td className={TD}>{miles(t.neto)}</td><td className={TD}>{t.iva ? miles(t.iva) : "—"}</td><td className={`${TD} font-bold`}>{pesos(t.neto + t.iva)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-slate-300 font-bold">
            <tr>
              <td className={TD}>Total</td><td className={TD}>{miles(suma((t) => t.base))}</td>
              {TIPOS_NOVEDAD.map(({ clave }) => <td key={clave} className={TD}>{clave === "adelanto" && suma((t) => t.porTipo[clave]) ? "−" : ""}{miles(suma((t) => t.porTipo[clave]))}</td>)}
              <td className={TD}>{miles(suma((t) => t.neto))}</td><td className={TD}>{miles(suma((t) => t.iva))}</td><td className={TD}>{pesos(suma((t) => t.neto + t.iva))}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      <section className="card space-y-2">
        <h2 className="text-lg font-semibold">Novedades cargadas ({novedades.length})</h2>
        {!novedades.length && <p className="text-sm text-slate-500">Sin novedades en este mes.</p>}
        <ul className="divide-y divide-slate-200 text-sm">
          {novedades.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="font-semibold">{personas.find((p) => p.id === x.colaborador_id)?.nombre ?? "—"}</span>
              <span>{nombreTipo(x.tipo)}{x.cantidad !== 1 && ` · ${miles(x.cantidad)} × ${pesos(x.unitario)}`}</span>
              <span className="min-w-0 flex-1 text-slate-500">{[dia(x.fecha), x.detalle].filter(Boolean).join(" · ")}</span>
              <span className="font-semibold tabular-nums">{pesos(x.importe)}</span>
              {!cerrado && <button type="button" className="text-red-700 hover:underline" disabled={ocupado} onClick={() => correr(() => borrarNovedad(x.id))}>Borrar</button>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function HistoricoNovedades({ novedades, nombres }: { novedades: Novedad[]; nombres: Record<string, string> }) {
  const [quien, setQuien] = useState("");
  const [tipo, setTipo] = useState("");
  const lista = novedades.filter((n) => (!quien || n.colaborador_id === quien) && (!tipo || n.tipo === tipo)).reverse();
  const conNovedades = [...new Set(novedades.map((n) => n.colaborador_id))].sort((a, b) => (nombres[a] ?? "").localeCompare(nombres[b] ?? "", "es"));
  if (!novedades.length) return <p className="card text-slate-600">Todavía no hay novedades cargadas.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Colaborador" className="input w-auto" value={quien} onChange={(e) => setQuien(e.target.value)}>
          <option value="">Todos los colaboradores</option>
          {conNovedades.map((id) => <option key={id} value={id}>{nombres[id]}</option>)}
        </select>
        <select aria-label="Tipo" className="input w-auto" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todas las novedades</option>
          {TIPOS_NOVEDAD.map((t) => <option key={t.clave} value={t.clave}>{t.plural}</option>)}
        </select>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200"><tr><th className={TH}>Mes</th><th className={`${TH} text-left`}>Colaborador</th><th className={`${TH} text-left`}>Novedad</th><th className={`${TH} text-left`}>Detalle</th><th className={TH}>Importe</th></tr></thead>
          <tbody className="divide-y divide-slate-200">
            {lista.map((n) => (
              <tr key={n.id}>
                <td className={TD}>{mesCorto(n.periodo)}</td><td className={`${TD} text-left font-semibold`}>{nombres[n.colaborador_id]}</td>
                <td className={`${TD} text-left`}>{nombreTipo(n.tipo)}{n.cantidad !== 1 && ` (${miles(n.cantidad)})`}</td>
                <td className="px-3 py-1.5 text-slate-500">{[dia(n.fecha), n.detalle].filter(Boolean).join(" · ")}</td><td className={TD}>{pesos(n.importe)}</td>
              </tr>
            ))}
          </tbody>
          {tipo && <tfoot className="border-t border-slate-300 font-bold"><tr><td className={TD} colSpan={4}>Total</td><td className={TD}>{pesos(lista.reduce((a, n) => a + n.importe, 0))}</td></tr></tfoot>}
        </table>
      </div>
    </div>
  );
}
