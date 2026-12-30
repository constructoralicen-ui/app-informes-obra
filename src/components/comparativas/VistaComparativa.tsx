"use client";

import { useState } from "react";
import {
  COSTO_FINAL,
  FILAS_CONDICIONES,
  generalesDe,
  masBaratos,
  nombreProveedor,
  observacionesDe,
  porcentaje,
  precioTotal,
  proveedoresCargados,
  textoCondicion,
  textoTotalConIva,
  totalesDe,
  type TareaComparada,
} from "@/lib/comparativas/calculo";
import type { ComparativaDB } from "@/lib/comparativas/datos";
import { pesos } from "@/lib/presupuestos/formato";
import { AnchosColumnas, BotonCondiciones, BotonUnitario, BotonUnitarios, EncabezadoPrecios, ZoomTabla } from "./ColumnasPrecio";
import { useColumnas } from "./useColumnas";

/** Ancho de unidad y cantidad. */
const FIJAS = [52, 88];

/** Comparativa en modo lectura: la tabla en la web; en el celular, un recuadro por proveedor. */
export function VistaComparativa({ comparativa: c, tareas: todas }: { comparativa: ComparativaDB; tareas: TareaComparada[] }) {
  const tareas = todas.filter((t) => t.nombre.trim());
  const proveedores = proveedoresCargados(c.proveedores, tareas);
  const [columnas, medir] = useColumnas(proveedores.map((p) => p.id), FIJAS.reduce((a, b) => a + b));
  const [verCondiciones, setVerCondiciones] = useState(false);
  const totales = new Map(proveedores.map((p) => [p.id, totalesDe(tareas, p)]));
  const nombre = (id: string) => nombreProveedor(c.proveedores.find((p) => p.id === id)!, c.proveedores.findIndex((p) => p.id === id));
  /** Un total con tareas sin cotizar no se puede comparar con los demás. */
  const faltan = (id: string) => {
    const n = totales.get(id)!.faltan;
    return n > 0 && <span className="block text-xs font-normal text-amber-700">Falta el precio de {n} {n === 1 ? "tarea" : "tareas"}</span>;
  };
  const ganador = c.proveedores.find((p) => p.id === c.ganador_id);
  const condiciones = FILAS_CONDICIONES.filter((f) => proveedores.some((p) => p[f.clave]));
  const observaciones = observacionesDe(c);
  const generales = ([["Rubro", "rubro"], ["SubObra", "subobra"]] as const).map(([texto, campo]) => ({ texto, valor: generalesDe(tareas, campo).join(", ") })).filter((g) => g.valor);
  const totalConIva = textoTotalConIva(proveedores);
  if (!tareas.length) return <p className="card text-sm text-slate-500">Todavía no tiene tareas cargadas.</p>;

  return (
    <div className="space-y-4">
      {!!generales.length && <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm">{generales.map((g) => <span key={g.texto}><span className="text-slate-500">{g.texto}:</span> <b>{g.valor}</b></span>)}</p>}
      {ganador && <p className="card border-emerald-700/40 bg-emerald-50 py-3 text-emerald-800">🏆 Proveedor ganador: <b>{nombre(ganador.id)}</b></p>}

      <div className="space-y-3 sm:hidden">
        {proveedores.map((p) => {
          const tot = totales.get(p.id)!;
          return (
            <details key={p.id} className={`card p-0 ${p.id === c.ganador_id ? "border-emerald-700/40" : ""}`}>
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1 break-words font-semibold">{p.id === c.ganador_id && "🏆 "}{nombre(p.id)}</span>
                <span className="text-right"><span className="block font-semibold">{pesos(tot.total)}</span><span className="text-xs text-slate-500">con IVA</span>{faltan(p.id)}</span>
              </summary>
              <div className="divide-y divide-slate-200 border-t border-slate-200 px-4 text-sm">
                {tareas.map((t) => (
                  <div key={t.id} className="flex gap-3 py-2">
                    <span className="min-w-0 flex-1">{t.nombre}<span className="block text-xs text-slate-500">{t.cantidad ?? "—"} {t.unidad} × {t.precios[p.id] ? pesos(t.precios[p.id]) : "sin precio"}</span></span>
                    <span>{pesos(precioTotal(t, p.id))}</span>
                  </div>
                ))}
                {condiciones.filter((f) => p[f.clave]).map((f) => <p key={f.clave} className="flex justify-between gap-3 py-1.5 text-xs text-slate-600"><span>{f.texto}</span><span className="text-right">{textoCondicion(p, f.clave)}</span></p>)}
                <p className="flex justify-between py-2 font-semibold"><span>TOTAL SIN IMPUESTOS</span><span>{pesos(tot.neto)}</span></p>
                {p.costo_final != null && <p className="flex justify-between py-2 font-semibold"><span>{COSTO_FINAL}</span><span>{pesos(p.costo_final)}</span></p>}
              </div>
            </details>
          );
        })}
      </div>

      <div className="hidden space-y-3 sm:block"><BotonUnitarios columnas={columnas} /><ZoomTabla columnas={columnas} /></div>
      <div ref={medir} className="card hidden overflow-x-auto p-0 sm:block">
        <table className="w-full table-fixed text-sm" style={{ zoom: columnas.zoom }}>
          <AnchosColumnas columnas={columnas} fijas={FIJAS} proveedores={proveedores.map((p) => p.id)} />
          <thead>
            <tr className="bg-slate-100">
              <th colSpan={3} />
              {proveedores.map((p) => (
                <th key={p.id} colSpan={columnas.columnas(p.id)} className={`border-l-2 border-slate-400/70 px-3 py-2 ${p.id === c.ganador_id ? "bg-emerald-100 text-emerald-800" : p.licen ? "text-celeste" : ""}`}>
                  {p.id === c.ganador_id && "🏆 "}{nombre(p.id)}
                </th>
              ))}
            </tr>
            <tr className="bg-slate-100">
              <th colSpan={3} />
              {proveedores.map((p) => <th key={p.id} colSpan={columnas.columnas(p.id)} className={`border-l-2 border-slate-400/70 px-2 pb-2 ${p.id === c.ganador_id ? "bg-emerald-100" : ""}`}><BotonUnitario columnas={columnas} id={p.id} nombre={nombre(p.id)} /></th>)}
            </tr>
            <tr className="text-left align-bottom text-[0.65rem] uppercase tracking-wide text-slate-500">
              <th className="px-3 py-2">Tareas</th>
              <th className="px-2 py-2">U</th>
              <th className="px-2 py-2 text-right">Cantidad</th>
              {proveedores.map((p) => <EncabezadoPrecios key={p.id} columnas={columnas} id={p.id} />)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {tareas.map((t) => {
              const baratos = masBaratos(proveedores, (p) => t.precios[p.id]);
              return (
                <tr key={t.id}>
                  <td className="px-3 py-2.5">{t.nombre}</td>
                  <td className="px-2">{t.unidad}</td>
                  <td className="px-2 text-right">{t.cantidad?.toLocaleString("es-AR") ?? "—"}</td>
                  {proveedores.map((p) => [
                    columnas.abierto(p.id) && <td key={`${p.id}u`} className={`whitespace-nowrap border-l-2 border-slate-400/70 px-3 text-right ${baratos.has(p.id) ? "text-emerald-700" : "text-slate-600"}`}>{t.precios[p.id] ? pesos(t.precios[p.id]) : "—"}</td>,
                    <td key={`${p.id}t`} className={`whitespace-nowrap px-3 text-right ${columnas.abierto(p.id) ? "border-l border-slate-300" : `border-l-2 border-slate-400/70 ${baratos.has(p.id) ? "text-emerald-700" : ""}`}`}>{t.precios[p.id] ? pesos(precioTotal(t, p.id)) : "—"}</td>,
                  ])}
                </tr>
              );
            })}
          </tbody>
          <tbody className="divide-y divide-slate-200 border-t-2 border-slate-300 text-slate-600">
            <tr>
              <td colSpan={3}><BotonCondiciones abiertas={verCondiciones} onCambio={setVerCondiciones} /></td>
              {proveedores.map((p) => <td key={p.id} colSpan={columnas.columnas(p.id)} className="border-l-2 border-slate-400/70" />)}
            </tr>
            {verCondiciones && <tr>
              <td colSpan={3} className="px-3 py-2.5">IVA</td>
              {proveedores.map((p) => <td key={p.id} colSpan={columnas.columnas(p.id)} className="border-l-2 border-slate-400/70 px-3 text-right">{porcentaje(p.iva * 100)}</td>)}
            </tr>}
            {verCondiciones && condiciones.map((f) => (
              <tr key={f.clave}>
                <td colSpan={3} className="px-3 py-2.5">{f.texto}</td>
                {proveedores.map((p) => <td key={p.id} colSpan={columnas.columnas(p.id)} className="border-l-2 border-slate-400/70 px-3 text-right">{textoCondicion(p, f.clave) || "—"}</td>)}
              </tr>
            ))}
            {([["TOTAL SIN IMPUESTOS", "neto"], [totalConIva, "total"]] as const).map(([texto, clave]) => (
              <tr key={clave} className="bg-slate-100 font-semibold text-slate-900">
                <td colSpan={3} className="px-3 py-2">{texto}</td>
                {proveedores.map((p) => (
                  <td key={p.id} colSpan={columnas.columnas(p.id)} className={`whitespace-nowrap border-l-2 border-slate-400/70 px-3 text-right ${p.id === c.ganador_id ? "bg-emerald-100 text-emerald-800" : ""}`}>{pesos(totales.get(p.id)![clave])}{clave === "total" && faltan(p.id)}</td>
                ))}
              </tr>
            ))}
            <tr className="font-semibold text-slate-900">
              <td colSpan={3} className="px-3 py-2">PROVEEDOR GANADOR</td>
              {proveedores.map((p) => <td key={p.id} colSpan={columnas.columnas(p.id)} className="border-l-2 border-slate-400/70 px-3 text-right">{p.id === c.ganador_id && "🏆 Ganador"}</td>)}
            </tr>
            <tr className="font-semibold text-slate-900">
              <td colSpan={3} className="px-3 py-2">{COSTO_FINAL}</td>
              {proveedores.map((p) => <td key={p.id} colSpan={columnas.columnas(p.id)} className="whitespace-nowrap border-l-2 border-slate-400/70 px-3 text-right">{!p.licen && pesos(p.costo_final)}</td>)}
            </tr>
          </tbody>
        </table>
      </div>

      {observaciones && (
        <div className="card">
          <h2 className="mb-1 font-semibold">Observaciones</h2>
          <p className="whitespace-pre-wrap text-sm text-slate-700">{observaciones}</p>
        </div>
      )}
    </div>
  );
}
