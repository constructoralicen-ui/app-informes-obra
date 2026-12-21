"use client";

import { useState } from "react";

/** Selector de obra: una obra de la app, una obra nueva (solo nombre) o sin obra. */
export function ElegirObra({
  obras,
  obrasNuevas,
  nombre = "obra",
  valor = "",
  nombreNueva = "",
}: {
  obras: { id: string; nombre: string }[];
  obrasNuevas: string[];
  nombre?: string;
  valor?: string;
  nombreNueva?: string;
}) {
  const [eleccion, setEleccion] = useState(valor);
  return (
    <div className="space-y-2">
      <label className="label">Obra</label>
      <select name={nombre} value={eleccion} onChange={(e) => setEleccion(e.target.value)} className="input">
        <option value="">Sin obra (documento sin nombre)</option>
        <option value="nueva">+ Obra nueva…</option>
        {obras.length > 0 && (
          <optgroup label="Obras de la app">
            {obras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </optgroup>
        )}
        {obrasNuevas.length > 0 && (
          <optgroup label="Obras nuevas de otros presupuestos">
            {obrasNuevas.map((n) => <option key={n} value={`nombre:${n}`}>{n}</option>)}
          </optgroup>
        )}
      </select>
      {eleccion === "nueva" && (
        <input name={`${nombre}_nombre`} defaultValue={nombreNueva} required className="input" placeholder="Nombre de la obra nueva" autoFocus />
      )}
    </div>
  );
}
