"use client";

import { useEffect, useState } from "react";
import { leerCamposEnvio } from "@/app/comparativas/acciones";
import { CamposFicha, valoresDe } from "@/components/CamposFicha";
import { Ventana } from "@/components/presupuestos/Ventana";
import type { CamposEnvio } from "@/lib/comparativas/clickup";

/** Antes de enviar a ClickUp: hay que completar Presupuesto y Pago, que van en la tarea principal. */
export function EnviarClickUp({ id, resumen, actualizar, onCerrar, onEnviar }: {
  id: string;
  resumen: string;
  actualizar: boolean;
  onCerrar: () => void;
  onEnviar: (campos: Record<string, string>) => void;
}) {
  const [datos, setDatos] = useState<CamposEnvio | { error: string } | null>(null);
  useEffect(() => {
    let vigente = true;
    leerCamposEnvio(id)
      .catch(() => ({ error: "No hubo respuesta. Cerrá esta ventana y probá de nuevo." }))
      .then((d) => { if (vigente) setDatos(d); });
    return () => { vigente = false; };
  }, [id]);

  return (
    <Ventana titulo={actualizar ? "Actualizar en ClickUp" : "Enviar a ClickUp"} onCerrar={onCerrar}>
      {!datos ? (
        <p className="text-sm text-slate-500">Leyendo los campos de ClickUp…</p>
      ) : "error" in datos ? (
        <p className="text-sm text-red-600">{datos.error}</p>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onEnviar(valoresDe(datos.campos, new FormData(e.currentTarget))); }}>
          <p className="text-sm text-slate-600">{resumen}</p>
          {datos.campos.length > 0 && <p className="text-sm text-slate-600">Completá estos datos para seguir. Se cargan en la tarea principal, no en las subtareas.</p>}
          <CamposFicha campos={datos.campos} valores={datos.valores} obligatorios />
          {datos.avisos.map((a) => <p key={a} className="text-sm text-amber-700">⚠ {a}</p>)}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={onCerrar}>Cancelar</button>
            <button className="btn-primary">{actualizar ? "Actualizar en ClickUp" : "Enviar a ClickUp"}</button>
          </div>
        </form>
      )}
    </Ventana>
  );
}
