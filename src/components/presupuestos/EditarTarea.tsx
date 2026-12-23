"use client";

import { useEffect, useRef, useState } from "react";
import type { Item } from "@/lib/presupuestos/calculo";
import { UNIDADES } from "@/lib/presupuestos/formato";
import { CampoNumero } from "./Campos";

export type DatosTarea = Pick<Item, "rubro_id" | "nombre" | "unidad" | "precio_material" | "precio_mano_obra">;

/** Ventana para modificar una tarea ya elegida. Lo modificado pasa a ser una tarea nueva a verificar en Configuración. */
export function EditarTarea({
  item,
  rubros,
  enOtrasUbicaciones,
  onGuardar,
  onCerrar,
}: {
  item: Item;
  rubros: { id: string; codigo: string; nombre: string }[];
  enOtrasUbicaciones: boolean;
  /** Devuelve el mensaje de error, o null si se guardó. */
  onGuardar: (d: DatosTarea) => Promise<string | null>;
  onCerrar: () => void;
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  const [rubroId, setRubroId] = useState(item.rubro_id);
  const [nombre, setNombre] = useState(item.nombre);
  const [unidad, setUnidad] = useState(item.unidad);
  const [material, setMaterial] = useState<number | null>(item.precio_material);
  const [manoObra, setManoObra] = useState<number | null>(item.precio_mano_obra);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => ventana.current?.showModal(), []);

  const datos: DatosTarea = {
    rubro_id: rubroId,
    nombre: nombre.replace(/\s+/g, " ").trim(),
    unidad: unidad.trim().toUpperCase(),
    precio_material: material ?? 0,
    precio_mano_obra: manoObra ?? 0,
  };
  const cambio = (Object.keys(datos) as (keyof DatosTarea)[]).some((k) => datos[k] !== item[k]);

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    const mensaje = await onGuardar(datos).catch(() => "No se pudo guardar. Revisá la conexión y probá de nuevo.");
    setGuardando(false);
    if (mensaje) setError(mensaje);
    else onCerrar();
  };

  return (
    <dialog
      ref={ventana}
      onClose={onCerrar}
      aria-labelledby="titulo-editar-tarea"
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl border border-slate-300 bg-panel p-5 text-slate-900 shadow-2xl backdrop:bg-black/60"
    >
      <div className="space-y-3">
        <h2 id="titulo-editar-tarea" className="text-lg font-semibold">Modificar tarea</h2>
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Esto es una modificación: al guardar, la tarea pasa a ser una <strong>tarea nueva</strong> en este presupuesto y
          queda pendiente de verificación en Configuración para sumarla a la lista madre. La tarea original no cambia.
          {enOtrasUbicaciones && " Se modifica solo esta fila; las otras ubicaciones de la misma tarea quedan como están."}
        </p>
        <div>
          <label className="label" htmlFor="et-nombre">Tarea</label>
          <textarea id="et-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} className="input min-h-20" />
        </div>
        <div>
          <label className="label" htmlFor="et-rubro">Rubro</label>
          <select id="et-rubro" value={rubroId ?? ""} onChange={(e) => setRubroId(e.target.value || null)} className="input">
            {!rubros.some((r) => r.id === item.rubro_id) && <option value={item.rubro_id ?? ""}>{item.rubro_nombre ?? "Sin rubro"}</option>}
            {rubros.map((r) => <option key={r.id} value={r.id}>{r.codigo} - {r.nombre}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="label" htmlFor="et-unidad">Unidad</label>
            <input id="et-unidad" value={unidad} onChange={(e) => setUnidad(e.target.value)} list="unidades-et" className="input" />
            <datalist id="unidades-et">{UNIDADES.map((u) => <option key={u} value={u} />)}</datalist>
          </div>
          <div>
            <label className="label" htmlFor="et-mat">$ Material s/IVA</label>
            <CampoNumero id="et-mat" valor={material} onCambio={setMaterial} className="input text-right" />
          </div>
          <div>
            <label className="label" htmlFor="et-mo">$ M. obra s/IVA</label>
            <CampoNumero id="et-mo" valor={manoObra} onCambio={setManoObra} className="input text-right" />
          </div>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ventana.current?.close()} className="btn-secondary">Cancelar</button>
          <button type="button" onClick={guardar} disabled={!cambio || guardando} className="btn-primary">
            {guardando ? "Guardando…" : "Guardar como tarea nueva"}
          </button>
        </div>
      </div>
    </dialog>
  );
}
