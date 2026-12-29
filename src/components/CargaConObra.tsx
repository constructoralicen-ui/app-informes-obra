"use client";

import { useState } from "react";
import { CargaInforme } from "@/components/CargaInforme";
import type { TipoInforme } from "@/lib/tipoInforme";

/** Carga de un informe o parte eligiendo la obra en la misma pantalla. Lo cargado no se pierde al cambiarla. */
export function CargaConObra({ obras, tipo }: { obras: { id: string; nombre: string }[]; tipo: TipoInforme }) {
  const [obra, setObra] = useState("");
  return (
    <>
      <div className="card">
        <label className="label" htmlFor="obra">Obra</label>
        <select id="obra" value={obra} onChange={(e) => setObra(e.target.value)} className="input">
          <option value="">Sin obra (se puede elegir después)</option>
          {obras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
        </select>
        {!obra && <p className="mt-1 text-xs text-slate-500">Al elegir la obra aparecen sus subobras en cada foto.</p>}
        {!obra && tipo === "visita" && <p className="mt-1 text-xs text-slate-500">Sin obra, las tareas no se mandan a ClickUp hasta que la elijas.</p>}
      </div>
      <CargaInforme obraId={obra || null} tipo={tipo} borrador="nuevo" />
    </>
  );
}
