"use client";

import { useMemo, useState, useTransition } from "react";
import { asociarTareas, sugerirTareasIA } from "@/app/configuracion/precios/acciones-materiales";
import { coincide, leerNumero, mencion } from "@/lib/presupuestos/busqueda";
import { numeroCampo } from "@/lib/presupuestos/formato";
import { Ventana } from "./Ventana";

export interface TareaOpcion { id: string; nombre: string; unidad: string; rubro: string }
type Fila = { tildada: boolean; consumo: string; desperdicio: string };

/** Agregar un material a varias tareas de la madre, con sugerencias por nombre o de la IA. */
export function AsociarTareas({ material, tareas, yaUsan, onCerrar }: {
  material: { id: string; nombre: string; unidad: string };
  tareas: TareaOpcion[];
  yaUsan: string[];
  onCerrar: () => void;
}) {
  const [filas, setFilas] = useState<Record<string, Fila>>({});
  const [ia, setIa] = useState<string[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [pidiendo, pedir] = useTransition();
  const [guardando, guardar] = useTransition();

  const usadas = useMemo(() => new Set(yaUsan), [yaUsan]);
  const libres = useMemo(() => tareas.filter((t) => !usadas.has(t.id)), [tareas, usadas]);
  const porNombre = useMemo(
    () =>
      libres
        .map((t) => ({ t, p: mencion(material.nombre, t.nombre) }))
        .filter((x) => x.p >= 0.34)
        .sort((a, b) => b.p - a.p)
        .slice(0, 12)
        .map((x) => x.t),
    [libres, material.nombre],
  );
  const tildadas = Object.entries(filas).filter(([, f]) => f.tildada);
  const lista = useMemo(() => {
    if (q.trim()) return libres.filter((t) => coincide(`${t.nombre} ${t.rubro}`, q)).slice(0, 60);
    const sugeridas = ia ? libres.filter((t) => ia.includes(t.id)).sort((a, b) => ia.indexOf(a.id) - ia.indexOf(b.id)) : porNombre;
    const otras = libres.filter((t) => filas[t.id]?.tildada && !sugeridas.includes(t));
    return [...sugeridas, ...otras];
  }, [q, libres, ia, porNombre, filas]);

  const cambiar = (id: string, c: Partial<Fila>) =>
    setFilas((f) => ({ ...f, [id]: { ...(f[id] ?? { tildada: false, consumo: "", desperdicio: "5" }), ...c } }));

  const sugerir = () =>
    pedir(async () => {
      setError("");
      const r = await sugerirTareasIA(material.id);
      if (!r.ok) return setError(r.mensaje);
      setQ("");
      setIa(r.sugerencias.map((s) => s.tarea_id));
      setFilas((f) => ({
        ...f,
        ...Object.fromEntries(
          r.sugerencias
            .filter((s) => !usadas.has(s.tarea_id))
            .map((s) => [s.tarea_id, { tildada: false, consumo: numeroCampo(s.consumo, 4), desperdicio: numeroCampo(s.desperdicio) }]),
        ),
      }));
    });

  const aplicar = () =>
    guardar(async () => {
      const r = await asociarTareas(
        material.id,
        tildadas.map(([tarea_id, f]) => ({ tarea_id, consumo: leerNumero(f.consumo), desperdicio: leerNumero(f.desperdicio) })),
      );
      if (r.ok) onCerrar();
      else setError(r.mensaje);
    });

  return (
    <Ventana titulo={`¿En qué tareas se usa ${material.nombre}?`} onCerrar={onCerrar}>
      <div className="flex flex-wrap gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} className="input min-w-48 flex-1" placeholder="Buscar tarea o rubro…" aria-label="Buscar tarea" />
        <button type="button" onClick={sugerir} disabled={pidiendo} className="btn-secondary">{pidiendo ? "Pensando…" : "✨ Sugerir con IA"}</button>
      </div>
      {usadas.size > 0 && <p className="text-sm text-slate-500">Ya se usa en {usadas.size} {usadas.size === 1 ? "tarea" : "tareas"}, que no aparecen acá.</p>}
      {!q.trim() && (
        <p className="text-sm text-slate-500">
          {ia
            ? lista.length ? "Sugeridas por la IA, con un consumo estimado. Revisalo antes de tildar." : "La IA no encontró tareas nuevas para este material."
            : lista.length ? "Tareas que nombran este material:" : "Ninguna tarea nombra este material. Buscala o pedile una sugerencia a la IA."}
        </p>
      )}
      <div className="space-y-1">
        {lista.map((t) => {
          const f = filas[t.id];
          return (
            <div key={t.id} className="grid grid-cols-[1.25rem_1fr] items-center gap-2 rounded-lg p-1 hover:bg-slate-50 sm:grid-cols-[1.25rem_1fr_11rem_7rem]">
              <input type="checkbox" checked={!!f?.tildada} onChange={(e) => cambiar(t.id, { tildada: e.target.checked })} aria-label={t.nombre} className="accent-celeste" />
              <span className="text-sm">{t.nombre} <span className="text-xs text-slate-500">{t.rubro}</span></span>
              <label className="col-start-2 flex items-center gap-1 text-xs text-slate-500 sm:col-start-auto">
                <input value={f?.consumo ?? ""} onChange={(e) => cambiar(t.id, { consumo: e.target.value, tildada: true })} inputMode="decimal" className="input w-20 px-2 py-1 text-right" placeholder="Consumo" aria-label={`Consumo en ${t.nombre}`} />
                {material.unidad} / {t.unidad}
              </label>
              <label className="col-start-2 flex items-center gap-1 text-xs text-slate-500 sm:col-start-auto">
                <input value={f?.desperdicio ?? "5"} onChange={(e) => cambiar(t.id, { desperdicio: e.target.value })} inputMode="decimal" className="input w-14 px-2 py-1 text-right" aria-label={`Desperdicio en ${t.nombre}`} />
                % desp.
              </label>
            </div>
          );
        })}
        {q.trim() && !lista.length && <p className="text-sm text-slate-500">Ninguna tarea coincide.</p>}
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} className="btn-secondary">Cerrar</button>
        <button type="button" onClick={aplicar} disabled={!tildadas.length || guardando} className="btn-primary">
          {guardando ? "Guardando…" : `Agregar a ${tildadas.length} ${tildadas.length === 1 ? "tarea" : "tareas"}`}
        </button>
      </div>
    </Ventana>
  );
}
