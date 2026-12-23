"use client";

import { useActionState } from "react";
import { aplicarAjuste, type ResultadoAjuste } from "@/app/configuracion/precios/acciones";

export interface Recomendado {
  /** Porcentaje para mostrar ("1,21 %") y para el campo ("1,21"). */
  texto: string;
  campo: string;
  mes: string;
  /** De dónde sale: "CAC 0,91 % · ICC 1,51 %". */
  detalle: string;
  /** false cuando el mes elegido todavía no tiene índices y se muestra el último que sí tiene. */
  esDelMes: boolean;
}

function CampoAjuste({ titulo, nombre, mes, rec }: { titulo: string; nombre: string; mes: string; rec: Recomendado | null }) {
  return (
    <div>
      <label className="label" htmlFor={nombre}>{titulo} %</label>
      {/* Solo se completa con la recomendación del mes elegido, para no repetir sin querer el ajuste de un mes anterior */}
      <input id={nombre} name={nombre} defaultValue={rec?.esDelMes ? rec.campo : ""} inputMode="decimal" className="input" placeholder="0" />
      {rec ? (
        <div className="mt-2">
          <p className="text-sm">
            Recomendado {rec.mes}: <b className="text-lg text-celeste">{rec.texto}</b>
          </p>
          <p className="text-xs text-slate-500">{rec.detalle}</p>
          {!rec.esDelMes && <p className="text-xs text-amber-600">Todavía no hay índices de {titulo.toLowerCase()} de {mes}. Este es el último mes disponible.</p>}
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-500">Sin recomendación: no hay índices de {titulo.toLowerCase()} de {mes} ni de los meses anteriores.</p>
      )}
    </div>
  );
}

/** Formulario del ajuste del mes, separado para materiales y mano de obra, con la recomendación debajo de cada campo. */
export function AplicarAjuste({ mes, material, manoObra }: { mes: string; material: Recomendado | null; manoObra: Recomendado | null }) {
  const [estado, accion, cargando] = useActionState<ResultadoAjuste, FormData>(aplicarAjuste, null);
  return (
    <form
      action={accion}
      onSubmit={(e) => {
        if (!confirm("¿Aplicar el ajuste a los precios del preciario de materiales y de la planilla madre?")) e.preventDefault();
      }}
      className="card grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.5fr_auto]"
    >
      <h2 className="text-lg font-semibold sm:col-span-full">Aplicar ajuste de {mes}</h2>
      <CampoAjuste titulo="Materiales" nombre="pct_material" mes={mes} rec={material} />
      <CampoAjuste titulo="Mano de obra" nombre="pct_mano_obra" mes={mes} rec={manoObra} />
      <div>
        <label className="label" htmlFor="observaciones">Observaciones</label>
        <input id="observaciones" name="observaciones" className="input" placeholder="Ej. Ajuste diciembre según CAC y UOCRA" />
      </div>
      <button className="btn-primary self-start lg:mt-5" disabled={cargando}>{cargando ? "Aplicando..." : "Aplicar"}</button>
      <p className="text-xs text-slate-500 sm:col-span-full">
        <b>Materiales:</b> se ajusta el preciario y ese precio pasa a las tareas que lo usan, sin ajustarlas otra vez. Las tareas
        con precio de materiales propio se ajustan directo. <b>Mano de obra:</b> se ajusta en todas las tareas. Si dejás un campo
        vacío, esos precios no cambian. Los presupuestos ya guardados tampoco.
        Si te equivocás, podés deshacer el último ajuste desde el historial.
      </p>
      {estado && (
        <p className={`rounded-xl p-3 text-sm sm:col-span-full ${estado.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          {estado.mensaje}
        </p>
      )}
    </form>
  );
}
