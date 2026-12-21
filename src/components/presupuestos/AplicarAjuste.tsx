"use client";

import { useActionState } from "react";
import { aplicarAjuste, type ResultadoAjuste } from "@/app/presupuestos/admin/acciones";

/** Formulario del ajuste del mes, separado para materiales y mano de obra. */
export function AplicarAjuste({ sugeridoMaterial, sugeridoManoObra }: { sugeridoMaterial: string; sugeridoManoObra: string }) {
  const [estado, accion, cargando] = useActionState<ResultadoAjuste, FormData>(aplicarAjuste, null);
  return (
    <form
      action={accion}
      onSubmit={(e) => {
        if (!confirm("¿Aplicar el ajuste a todos los precios de la planilla madre?")) e.preventDefault();
      }}
      className="card grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end"
    >
      <h2 className="text-lg font-semibold sm:col-span-4">Aplicar ajuste</h2>
      <div>
        <label className="label">Materiales %</label>
        <input name="pct_material" defaultValue={sugeridoMaterial} inputMode="decimal" className="input" placeholder="0" />
      </div>
      <div>
        <label className="label">Mano de obra %</label>
        <input name="pct_mano_obra" defaultValue={sugeridoManoObra} inputMode="decimal" className="input" placeholder="0" />
      </div>
      <div>
        <label className="label">Observaciones</label>
        <input name="observaciones" className="input" placeholder="Ej. Ajuste diciembre según CAC y UOCRA" />
      </div>
      <button className="btn-primary" disabled={cargando}>{cargando ? "Aplicando..." : "Aplicar"}</button>
      <p className="text-xs text-slate-500 sm:col-span-4">
        Se aplica a los precios unitarios de todas las tareas activas. Los presupuestos ya guardados no cambian.
        Si te equivocás, podés deshacer el último ajuste desde el historial.
      </p>
      {estado && (
        <p className={`rounded-xl p-3 text-sm sm:col-span-4 ${estado.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          {estado.mensaje}
        </p>
      )}
    </form>
  );
}
