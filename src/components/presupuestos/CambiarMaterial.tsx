"use client";

import { useState, useTransition } from "react";
import { cambiarMaterialEnTareas } from "@/app/configuracion/precios/acciones-materiales";
import { leerNumero } from "@/lib/presupuestos/busqueda";
import { numeroCampo } from "@/lib/presupuestos/formato";
import { ElegirMaterial, type MaterialOpcion } from "./ElegirMaterial";

/** Un material cargado en una tarea: la fila de pres_consumos con los datos de la tarea para mostrar. */
export interface UsoTarea { id: string; tarea_id: string; nombre: string; unidad: string; consumo: number }

/** Reemplaza un material por otro solo en las tareas indicadas. El material que se deja de usar sigue en el preciario. */
export function CambiarMaterial({ material, usos, materiales, tareasCon, onCancelar, onListo }: {
  material: { id: string; nombre: string; unidad: string };
  usos: UsoTarea[];
  materiales: MaterialOpcion[];
  /** Tareas que ya llevan un material: ahí no se puede cargar dos veces. */
  tareasCon: (materialId: string) => string[];
  onCancelar: () => void;
  onListo: (cambiadas: number, destino: string) => void;
}) {
  const [destino, setDestino] = useState<MaterialOpcion | null>(null);
  const [factor, setFactor] = useState("");
  const [aMano, setAMano] = useState<Record<string, string>>({}); // consumos escritos tarea por tarea
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();

  const elegir = (m: MaterialOpcion | null) => {
    setDestino(m);
    setFactor(m && m.unidad.toUpperCase() === material.unidad.toUpperCase() ? "1" : "");
    setAMano({});
    setError("");
  };
  const f = leerNumero(factor);
  const repetidas = new Set(destino ? tareasCon(destino.id) : []);
  const aCambiar = usos.filter((u) => !repetidas.has(u.tarea_id));
  const yaLoTienen = usos.filter((u) => repetidas.has(u.tarea_id));
  const consumoDe = (u: UsoTarea) => aMano[u.id] ?? (f && f > 0 ? numeroCampo(u.consumo * f, 4) : "");
  const filas = aCambiar.map((u) => ({ id: u.id, consumo: leerNumero(consumoDe(u)) }));
  const completo = filas.length > 0 && filas.every((x) => x.consumo != null && x.consumo > 0);

  const aplicar = () =>
    iniciar(async () => {
      if (!destino) return;
      const r = await cambiarMaterialEnTareas(material.id, destino.id, filas);
      if (r.ok) onListo(filas.length, destino.nombre);
      else setError(r.mensaje);
    });

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">
        Elegí qué material va en lugar de <b>{material.nombre}</b> ({material.unidad}) en {usos.length === 1 ? <b>{usos[0].nombre}</b> : `las ${usos.length} tareas tildadas`}.
      </p>
      {!destino ? (
        <ElegirMaterial materiales={materiales.filter((m) => m.id !== material.id)} parecidoA={material.nombre} onElegir={elegir} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3 text-sm">
            <p>Pasa a usar <b>{destino.nombre}</b> ({destino.unidad})</p>
            <button type="button" onClick={() => elegir(null)} className="btn-secondary px-3 py-1.5">Elegir otro</button>
          </div>
          {aCambiar.length > 0 && (
            <>
              <label className="flex flex-wrap items-center gap-2 text-sm">
                1 {material.unidad} del actual se reemplaza por
                <input value={factor} onChange={(e) => { setFactor(e.target.value); setAMano({}); }} inputMode="decimal" className="input w-24" aria-label="Equivalencia" /> {destino.unidad} del nuevo
              </label>
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase text-slate-500">Consumo que va a quedar</p>
                {aCambiar.map((u) => (
                  <div key={u.id} className="grid items-center gap-2 rounded-lg p-1 text-sm hover:bg-slate-50 sm:grid-cols-[1fr_auto]">
                    <span>{u.nombre} <span className="text-xs text-slate-500">hoy {numeroCampo(u.consumo, 4)} {material.unidad} / {u.unidad}</span></span>
                    <label className="flex items-center gap-1 text-xs text-slate-500">
                      <input value={consumoDe(u)} onChange={(e) => setAMano((x) => ({ ...x, [u.id]: e.target.value }))} inputMode="decimal" className="input w-24 px-2 py-1 text-right" aria-label={`Consumo nuevo en ${u.nombre}`} />
                      {destino.unidad} / {u.unidad}
                    </label>
                  </div>
                ))}
              </div>
            </>
          )}
          {yaLoTienen.length > 0 && (
            <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
              <p className="font-semibold">{yaLoTienen.length === 1 ? "Esta tarea ya lleva" : "Estas tareas ya llevan"} {destino.nombre}, así que no se {yaLoTienen.length === 1 ? "cambia" : "cambian"}:</p>
              <ul className="list-disc pl-5">{yaLoTienen.map((u) => <li key={u.id}>{u.nombre}</li>)}</ul>
              <p>Si {material.nombre} sobra ahí, quitalo de la tarea.</p>
            </div>
          )}
          <p className="text-xs text-slate-500">
            Las tareas que toman su precio del preciario se recalculan solas; las que tienen un precio de materiales puesto a mano
            lo conservan. Los listados de materiales de los presupuestos también toman el cambio.
          </p>
        </>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className="btn-secondary">Cancelar</button>
        <button type="button" onClick={aplicar} disabled={!destino || !completo || ocupado} className="btn-primary">
          {ocupado ? "Cambiando…" : destino && aCambiar.length ? `Cambiar en ${aCambiar.length} ${aCambiar.length === 1 ? "tarea" : "tareas"}` : "Cambiar"}
        </button>
      </div>
    </div>
  );
}
