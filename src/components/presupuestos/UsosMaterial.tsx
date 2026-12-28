"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { quitarMaterialDeTareas } from "@/app/configuracion/precios/acciones-materiales";
import { coincide } from "@/lib/presupuestos/busqueda";
import { numeroCampo } from "@/lib/presupuestos/formato";
import type { TareaOpcion } from "./AsociarTareas";
import { CambiarMaterial } from "./CambiarMaterial";
import type { MaterialOpcion } from "./ElegirMaterial";
import { Ventana } from "./Ventana";

export interface ConsumoMaterialTarea { id: string; tarea_id: string; consumo: number; desperdicio: number }

/** En qué tareas de la planilla madre se usa un material, para cambiarlo por otro o quitarlo de algunas. */
export function UsosMaterial({ material, consumos, tareas, materiales, tareasCon, onAgregar, onCerrar }: {
  material: { id: string; nombre: string; unidad: string };
  consumos: ConsumoMaterialTarea[];
  tareas: TareaOpcion[];
  materiales: MaterialOpcion[];
  tareasCon: (materialId: string) => string[];
  onAgregar: () => void;
  onCerrar: () => void;
}) {
  const [q, setQ] = useState("");
  const [tildadas, setTildadas] = useState<Set<string>>(new Set());
  const [cambiando, setCambiando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();

  const porTarea = new Map(consumos.map((c) => [c.tarea_id, c]));
  // En el orden de la planilla madre
  const usos = tareas.flatMap((t) => {
    const c = porTarea.get(t.id);
    return c ? [{ ...c, nombre: t.nombre, unidad: t.unidad, rubro: t.rubro }] : [];
  });
  const deBaja = consumos.length - usos.length;
  const visibles = usos.filter((u) => !q.trim() || coincide(`${u.nombre} ${u.rubro}`, q));
  const elegidas = usos.filter((u) => tildadas.has(u.id));
  const todas = visibles.length > 0 && visibles.every((u) => tildadas.has(u.id));

  const tildar = (ids: string[], si: boolean) => {
    setAviso("");
    setTildadas((s) => {
      const c = new Set(s);
      for (const id of ids) if (si) c.add(id); else c.delete(id);
      return c;
    });
  };
  const quitar = () => {
    const n = elegidas.length;
    const donde = n === 1 ? `"${elegidas[0].nombre}"` : `${n} tareas`;
    if (!confirm(`¿Quitar "${material.nombre}" de ${donde}? El material sigue en el preciario.`)) return;
    iniciar(async () => {
      const r = await quitarMaterialDeTareas(elegidas.map((u) => u.id));
      setError(r.ok ? "" : r.mensaje);
      if (!r.ok) return;
      setTildadas(new Set());
      setAviso(`Listo: se quitó de ${donde}.`);
    });
  };

  if (cambiando) {
    return (
      <Ventana titulo={`Cambiar ${material.nombre} por otro`} onCerrar={onCerrar}>
        <CambiarMaterial
          material={material}
          usos={elegidas}
          materiales={materiales}
          tareasCon={tareasCon}
          onCancelar={() => setCambiando(false)}
          onListo={(n, destino) => {
            setCambiando(false);
            setTildadas(new Set());
            setAviso(`Listo: ${n} ${n === 1 ? "tarea pasó" : "tareas pasaron"} a usar ${destino}.`);
          }}
        />
      </Ventana>
    );
  }

  return (
    <Ventana titulo={`¿En qué tareas se usa ${material.nombre}?`} onCerrar={onCerrar}>
      {aviso && <p role="status" className="rounded-xl bg-sky-50 p-3 text-sm text-sky-800">{aviso}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-500">
          {usos.length ? `Se usa en ${usos.length} ${usos.length === 1 ? "tarea" : "tareas"} de la planilla madre.` : "No se usa en ninguna tarea de la planilla madre."}
          {deBaja > 0 && ` También está en ${deBaja} ${deBaja === 1 ? "tarea dada" : "tareas dadas"} de baja.`}
        </p>
        <button type="button" onClick={onAgregar} className="btn-secondary px-3 py-1.5">+ Agregar a otras tareas</button>
      </div>
      {usos.length > 0 && (
        <>
          {usos.length > 8 && <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder="Buscar tarea o rubro…" aria-label="Buscar tarea" />}
          <p className="text-sm text-slate-500">Tildá las tareas donde quieras cambiarlo por otro material o quitarlo.</p>
          <label className="flex items-center gap-2 px-1 text-sm font-semibold">
            <input type="checkbox" checked={todas} onChange={(e) => tildar(visibles.map((u) => u.id), e.target.checked)} className="accent-celeste" />
            {q.trim() ? `Tildar las ${visibles.length} que se ven` : "Tildar todas"}
          </label>
          <div className="space-y-0.5">
            {visibles.map((u, i) => (
              <div key={u.id}>
                {u.rubro !== visibles[i - 1]?.rubro && <p className="mt-2 px-1 text-xs font-bold uppercase tracking-wide text-slate-500">{u.rubro}</p>}
                <div className="flex items-start gap-2 rounded-lg p-1 text-sm hover:bg-slate-50">
                  <label className="flex min-w-0 flex-1 items-start gap-2">
                    <input type="checkbox" checked={tildadas.has(u.id)} onChange={(e) => tildar([u.id], e.target.checked)} className="mt-1 accent-celeste" />
                    <span className="min-w-0 flex-1 break-words">
                      {u.nombre}
                      <span className="block text-xs text-slate-500">
                        {numeroCampo(u.consumo, 4)} {material.unidad} por {u.unidad}{Number(u.desperdicio) > 0 && ` · ${numeroCampo(Number(u.desperdicio) * 100)} % de desperdicio`}
                      </span>
                    </span>
                  </label>
                  <Link href={`/configuracion/precios/materiales?tarea=${u.tarea_id}`} className="shrink-0 text-xs text-celeste underline">Ver tarea</Link>
                </div>
              </div>
            ))}
            {!visibles.length && <p className="text-sm text-slate-500">Ninguna tarea coincide.</p>}
          </div>
        </>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="sticky -bottom-5 -mx-5 -mb-5 flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-panel px-5 py-3">
        <button type="button" onClick={onCerrar} className="btn-secondary">Cerrar</button>
        {usos.length > 0 && (
          <>
            <button type="button" onClick={quitar} disabled={!elegidas.length || ocupado} className="btn-secondary text-red-600">{ocupado ? "Quitando…" : "Quitar"}</button>
            <button type="button" onClick={() => { setAviso(""); setError(""); setCambiando(true); }} disabled={!elegidas.length || ocupado} className="btn-primary">
              Cambiar por otro material{elegidas.length > 0 && ` (${elegidas.length})`}
            </button>
          </>
        )}
      </div>
    </Ventana>
  );
}
