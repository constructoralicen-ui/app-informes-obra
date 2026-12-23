"use client";

import { useEffect, useRef, useState } from "react";
import { coincidenciasMadre, mejorarTareas } from "@/app/comparativas/acciones";
import type { TareaComparada } from "@/lib/comparativas/calculo";
import type { TareaConPrecio } from "@/lib/comparativas/sugerencias";
import { pesos } from "@/lib/presupuestos/formato";
import { claveUnidad } from "@/lib/presupuestos/parecidas";
import type { Sugerencia } from "@/lib/presupuestos/sugerir";
import { Ventana } from "@/components/presupuestos/Ventana";

const CONFIANZA = { alta: "Misma tarea", media: "Muy parecida", baja: "Aproximada" };

/** Mejora la redacción de las tareas y después busca con qué tareas de la lista madre coinciden. Nada cambia sin confirmar. */
export function RevisarTareas({ tareas: iniciales, madre, onRedaccion, onCoincidencias, onCerrar }: {
  tareas: TareaComparada[];
  madre: TareaConPrecio[];
  onRedaccion: (textos: Record<string, string>) => void;
  onCoincidencias: (elegidas: Record<string, TareaConPrecio>) => void;
  onCerrar: () => void;
}) {
  const [tareas] = useState(iniciales);
  const [textos, setTextos] = useState<Record<string, string> | null>(null);
  const [usar, setUsar] = useState<Set<string>>(new Set());
  const [sugerencias, setSugerencias] = useState<Record<string, Sugerencia> | null>(null);
  const [elegidas, setElegidas] = useState<Record<string, string>>({});
  const [paso, setPaso] = useState<"redaccion" | "coincidencias">("redaccion");
  const [error, setError] = useState<string | null>(null);
  const pedido = useRef(false);

  const cambiadas = tareas.filter((t) => textos?.[t.id] && textos[t.id] !== t.nombre);
  const sinVincular = tareas.filter((t) => !t.tarea_id && !t.material_id);
  const texto = (t: TareaComparada) => (usar.has(t.id) && textos?.[t.id]?.trim()) || t.nombre;
  const paraIA = (lista: TareaComparada[]) => lista.map((t) => ({ id: t.id, texto: texto(t), rubro: t.rubro || null, unidad: t.unidad || null }));

  const pedirRedaccion = async () => {
    setError(null);
    const r = await mejorarTareas(paraIA(tareas)).catch(() => ({ ok: false as const, mensaje: "No hubo respuesta. Probá de nuevo." }));
    if (!r.ok) return setError(r.mensaje);
    setTextos(r.textos);
    setUsar(new Set(tareas.filter((t) => r.textos[t.id] && r.textos[t.id] !== t.nombre).map((t) => t.id)));
  };
  useEffect(() => {
    if (pedido.current) return;
    pedido.current = true;
    void pedirRedaccion();
    // Se pide una sola vez, al abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pedirCoincidencias = async () => {
    setError(null);
    if (!sinVincular.length) return setSugerencias({});
    const r = await coincidenciasMadre(paraIA(sinVincular)).catch(() => ({ ok: false as const, mensaje: "No hubo respuesta. Probá de nuevo." }));
    if (!r.ok) return setError(r.mensaje);
    setSugerencias(r.sugerencias);
    // Solo se marcan solas las que la IA ve como el mismo trabajo
    setElegidas(Object.fromEntries(Object.entries(r.sugerencias).filter(([, s]) => s.confianza === "alta" && s.opciones[0]).map(([id, s]) => [id, s.opciones[0]])));
  };
  const seguir = () => {
    onRedaccion(Object.fromEntries(cambiadas.filter((t) => usar.has(t.id)).map((t) => [t.id, texto(t)])));
    setPaso("coincidencias");
    void pedirCoincidencias();
  };
  const terminar = () => {
    onCoincidencias(Object.fromEntries(Object.entries(elegidas).flatMap(([id, m]) => { const t = madre.find((x) => x.id === m); return t ? [[id, t]] : []; })));
    onCerrar();
  };

  const cargando = !error && (paso === "redaccion" ? !textos : !sugerencias);
  const conOpciones = sinVincular.filter((t) => sugerencias?.[t.id]?.opciones.length);

  return (
    <Ventana titulo={paso === "redaccion" ? "1. Mejorar la redacción" : "2. Coincidencias con la lista madre"} onCerrar={onCerrar}>
      {cargando && <p className="flex items-center gap-3 py-6 text-sm text-slate-600"><span className="h-3 w-3 animate-ping rounded-full bg-celeste" />{paso === "redaccion" ? "Revisando la redacción de las tareas…" : "Buscando las tareas en la lista madre…"}</p>}
      {error && (
        <div className="space-y-3">
          <p className="text-sm text-red-600">{error}</p>
          <button type="button" className="btn-secondary" onClick={paso === "redaccion" ? pedirRedaccion : pedirCoincidencias}>Reintentar</button>
        </div>
      )}

      {paso === "redaccion" && textos && (
        <>
          <p className="text-sm text-slate-600">{cambiadas.length ? "Destildá las que quieras dejar como estaban. También podés retocar el texto." : "Las tareas ya están bien redactadas."}</p>
          <div className="divide-y divide-slate-200">
            {cambiadas.map((t) => (
              <div key={t.id} className="flex gap-3 py-2">
                <input
                  type="checkbox" checked={usar.has(t.id)} aria-label={`Usar la redacción nueva de ${t.nombre}`} className="mt-3 accent-[#1ab6ce]"
                  onChange={() => setUsar((s) => { const c = new Set(s); if (c.has(t.id)) c.delete(t.id); else c.add(t.id); return c; })}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-500">{t.nombre}</p>
                  <textarea
                    rows={1} value={textos[t.id]} disabled={!usar.has(t.id)} aria-label="Redacción nueva"
                    onChange={(e) => setTextos({ ...textos, [t.id]: e.target.value.replace(/\n/g, " ") })}
                    className="input field-sizing-content mt-1 resize-none px-2 py-1.5 disabled:opacity-50"
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-secondary" onClick={onCerrar}>Cancelar</button>
            <button type="button" className="btn-primary" onClick={seguir}>{usar.size ? "Aplicar y buscar coincidencias" : "Buscar coincidencias"}</button>
          </div>
        </>
      )}

      {paso === "coincidencias" && sugerencias && (
        <>
          <p className="text-sm text-slate-600">
            {conOpciones.length
              ? "La tarea elegida pone su mano de obra (o el material, si es solo una provisión) en Precios Licen, sin IVA. Las que queden sin coincidencia pasan a Tareas Nuevas al finalizar."
              : sinVincular.length
                ? "Ninguna coincide con la lista madre: al finalizar la comparativa pasan a Tareas Nuevas."
                : "Todas las tareas ya están vinculadas con la lista madre o el preciario."}
          </p>
          <div className="space-y-3">
            {conOpciones.map((t) => (
              <fieldset key={t.id} className="rounded-xl border border-slate-200 p-3">
                <legend className="px-1 text-sm font-semibold">{texto(t)} {t.unidad && <span className="font-normal text-slate-500">({t.unidad})</span>}</legend>
                <p className="mb-1 text-xs text-slate-500">{CONFIANZA[sugerencias[t.id].confianza]}</p>
                {[...sugerencias[t.id].opciones, ""].map((id) => {
                  const m = madre.find((x) => x.id === id);
                  if (id && !m) return null;
                  const otraUnidad = m && t.unidad && claveUnidad(m.unidad) !== claveUnidad(t.unidad);
                  return (
                    <label key={id || "ninguna"} className="flex cursor-pointer items-start gap-2 rounded-lg px-1 py-1 text-sm hover:bg-slate-100">
                      <input type="radio" name={`m-${t.id}`} checked={(elegidas[t.id] ?? "") === id} onChange={() => setElegidas((e) => ({ ...e, [t.id]: id }))} className="mt-1 accent-[#1ab6ce]" />
                      <span className="flex-1">
                        {m ? m.nombre : "Ninguna: es una tarea nueva"}
                        {m && <span className={`block text-xs ${m.precio == null ? "text-amber-700" : "text-slate-500"}`}>{m.origen}</span>}
                        {otraUnidad && <span className="block text-xs text-amber-700">Está en {m.unidad}: se vincula, pero sin traer el precio.</span>}
                      </span>
                      {m && <span className="whitespace-nowrap">{m.precio == null ? "Sin precio" : pesos(m.precio)} <span className="text-xs text-slate-500">/ {m.unidad}</span></span>}
                    </label>
                  );
                })}
              </fieldset>
            ))}
          </div>
          <div className="flex justify-end"><button type="button" className="btn-primary" onClick={terminar}>{conOpciones.length ? "Aplicar" : "Listo"}</button></div>
        </>
      )}
    </Ventana>
  );
}
