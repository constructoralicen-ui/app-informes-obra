"use client";

import { FUENTES_IPC, moverMes, nombreMes, type Estimacion } from "../_lib/calculo";
import { guardarEstimacion, traerEstimaciones } from "../acciones";
import { CampoImporte, pct, Salida, useAccion } from "./campos";

/** Lo que estima cada referencia para el mes: se busca solo o se escribe a mano. */
export function ReferenciasIpc({ periodo, estimaciones, publicado, oficial }: { periodo: string; estimaciones: Estimacion[]; publicado: boolean; oficial: { periodo: string; ipc: number } | null }) {
  const { ocupado, resultado, correr } = useAccion();
  // Aparte de la búsqueda y sin bloquear los demás campos: si no, se pierde lo que se escribe mientras se guarda el anterior
  const { ocupado: guardando, resultado: guardado, correr: guardar } = useAccion();
  const propias = estimaciones.filter((e) => FUENTES_IPC.some((f) => f.clave === e.fuente));
  const anterior = moverMes(periodo, -1);
  return (
    <section className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Inflación estimada de {nombreMes(periodo).toLowerCase()}</h2>
        {!publicado && (
          <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => correr(() => traerEstimaciones(periodo))}>
            {ocupado ? "Buscando… puede tardar un par de minutos" : "Buscar estimaciones"}
          </button>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 px-4 py-3">
          <p className="label">Promedio de las estimaciones</p>
          <p className="text-2xl font-bold">{propias.length ? pct(propias.reduce((a, e) => a + e.valor, 0) / propias.length, 2) : "—"}</p>
          <p className="text-sm text-slate-500">{propias.length ? `${propias.length} de ${FUENTES_IPC.length} referencias con dato` : "Todavía sin estimaciones"}</p>
        </div>
        <div className="rounded-xl border border-slate-200 px-4 py-3">
          <p className="label">IPC oficial de {nombreMes(oficial?.periodo ?? anterior).toLowerCase()}</p>
          <p className="text-2xl font-bold">{pct(oficial?.ipc)}</p>
          <p className="text-sm text-slate-500">
            {!oficial ? "No se pudo leer el dato del INDEC" : oficial.periodo === anterior ? "INDEC, mes anterior" : `INDEC, último publicado: el de ${nombreMes(anterior).toLowerCase()} todavía no salió`}
          </p>
        </div>
      </div>
      {publicado && <p className="text-sm text-slate-600">El INDEC ya publicó el IPC de este mes, así que la recomendación usa ese dato y no las estimaciones.</p>}
      <Salida r={resultado} />
      {guardando ? <p role="status" className="text-sm text-slate-500">Guardando…</p> : <Salida r={guardado} />}
      <ul className="divide-y divide-slate-200 text-sm">
        {FUENTES_IPC.map((f) => {
          const e = estimaciones.find((x) => x.fuente === f.clave);
          return (
            <li key={f.clave} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="w-36 font-semibold">{f.nombre}</span>
              <span className="flex items-center gap-1">
                <CampoImporte aria-label={`Estimación de ${f.nombre}`} className="input w-20 px-2 py-1 text-right" disabled={ocupado} valor={e ? Math.round(e.valor * 10000) / 100 : null} onCambio={(n) => guardar(() => guardarEstimacion(periodo, f.clave, n == null ? null : n / 100))} />%
              </span>
              <span className="min-w-0 flex-1 text-slate-500">
                {!e ? "Sin estimación" : e.a_mano ? "Escrita a mano" : e.detalle}
                {e?.url && <> · <a href={e.url} target="_blank" rel="noreferrer" className="text-celeste hover:underline">Ver la fuente</a></>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
