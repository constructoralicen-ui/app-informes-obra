"use client";

import { FUENTES_IPC, nombreMes, type Estimacion } from "../_lib/calculo";
import { guardarEstimacion, traerEstimaciones } from "../acciones";
import { CampoImporte, Salida, useAccion } from "./campos";

/** Lo que estima cada referencia para el mes: se busca solo o se escribe a mano. */
export function ReferenciasIpc({ periodo, estimaciones, publicado }: { periodo: string; estimaciones: Estimacion[]; publicado: boolean }) {
  const { ocupado, resultado, correr } = useAccion();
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
      {publicado && <p className="text-sm text-slate-600">El INDEC ya publicó el IPC de este mes, así que la recomendación usa ese dato y no las estimaciones.</p>}
      <Salida r={resultado} />
      <ul className="divide-y divide-slate-200 text-sm">
        {FUENTES_IPC.map((f) => {
          const e = estimaciones.find((x) => x.fuente === f.clave);
          return (
            <li key={f.clave} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span className="w-36 font-semibold">{f.nombre}</span>
              <span className="flex items-center gap-1">
                <CampoImporte aria-label={`Estimación de ${f.nombre}`} className="input w-20 px-2 py-1 text-right" disabled={ocupado} valor={e ? Math.round(e.valor * 10000) / 100 : null} onCambio={(n) => correr(() => guardarEstimacion(periodo, f.clave, n == null ? null : n / 100))} />%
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
