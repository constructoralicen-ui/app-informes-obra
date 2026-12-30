"use client";

import { useState, useTransition } from "react";
import type { Resultado } from "@/app/acciones";
import { tomarNombres } from "@/app/configuracion/aprobar/obras-nuevas/acciones";
import type { ObraAsociada } from "@/lib/obrasNuevas";
import { Aviso } from "./Aviso";

/** Obras que se llaman distinto que su lista de ClickUp: se cambian todas juntas, viendo antes cómo queda cada una. */
export function TomarNombres({ obras }: { obras: ObraAsociada[] }) {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ocupado, iniciar] = useTransition();
  if (!obras.length) return resultado && <Aviso {...resultado} />;

  function cambiar() {
    setResultado(null);
    iniciar(async () => {
      try {
        setResultado(await tomarNombres());
      } catch {
        setResultado({ ok: false, mensaje: "No se pudo guardar. Revisá la conexión y probá de nuevo." });
      }
    });
  }

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">{obras.length === 1 ? "1 obra se llama" : `${obras.length} obras se llaman`} distinto que su lista de ClickUp</h2>
      <div className="max-h-96 overflow-auto">
        <table className="w-full min-w-[40rem] text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr><th className="py-1 pr-3">Hoy en la app</th><th className="py-1 pr-3">Pasa a llamarse</th><th className="py-1">En las tareas, Obra es</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {obras.map((o) => (
              <tr key={o.id}>
                <td className="py-1.5 pr-3">{o.nombre}</td>
                <td className="py-1.5 pr-3 font-semibold">{o.nombreLista}</td>
                <td className="py-1.5">{o.opcion ?? <span className="text-amber-600">sin opción: elegila abajo</span>}{o.opcion && !o.confirmada && <span className="text-amber-600"> (sugerida)</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" disabled={ocupado} onClick={cambiar} className="btn-primary">{ocupado ? "Cambiando…" : "Tomar los nombres de ClickUp"}</button>
      {resultado && <Aviso {...resultado} />}
    </div>
  );
}
