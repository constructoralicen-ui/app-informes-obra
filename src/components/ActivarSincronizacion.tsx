"use client";

import { useState, useTransition } from "react";
import { activarSincronizacion } from "@/app/acciones";

export function ActivarSincronizacion({ activado }: { activado: string | null }) {
  const [cargando, start] = useTransition();
  const [estado, setEstado] = useState<{ ok: boolean; mensaje: string } | null>(null);
  return (
    <div className="card space-y-3">
      <h3 className="font-semibold">Cambios desde ClickUp</h3>
      <p className="text-sm text-slate-600">
        Al activarlo, si cambiás una tarea en ClickUp (nombre, descripción, prioridad, fecha límite o campos), el cambio
        aparece solo en el informe de la app. Se activa una sola vez.
        {activado && ` Activado el ${new Date(activado).toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short" })}.`}
      </p>
      <button className="btn-primary" disabled={cargando} onClick={() => start(async () => setEstado(await activarSincronizacion()))}>
        {cargando ? "Activando..." : activado ? "Volver a activar" : "Activar sincronización con ClickUp"}
      </button>
      {estado && (
        <p className={`rounded-xl p-3 text-sm ${estado.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          {estado.mensaje}
        </p>
      )}
    </div>
  );
}
