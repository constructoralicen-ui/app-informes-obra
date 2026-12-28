"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { eliminarConsumo, guardarConsumo, guardarMaterial, renombrarMaterial } from "@/app/configuracion/precios/acciones-materiales";
import { coincide, leerNumero } from "@/lib/presupuestos/busqueda";
import { numeroCampo } from "@/lib/presupuestos/formato";
import { rubroSugerido, UNIDADES_MATERIAL, unidadInvalida, type RubroMaterial } from "@/lib/presupuestos/rubrosMateriales";
import { CambiarMaterial } from "./CambiarMaterial";
import { EditarBase } from "./EditarBase";
import { ElegirMaterial, type MaterialOpcion } from "./ElegirMaterial";
import { Ventana } from "./Ventana";

export interface ConsumoTarea {
  id: string;
  tarea_id: string;
  material_id: string;
  consumo: number;
  desperdicio: number;
  observaciones: string | null;
}
interface Tarea { id: string; nombre: string; unidad: string; subtitulo: string | null }
interface Rubro { id: string; codigo: string; nombre: string; tareas: Tarea[] }

const FILA = "grid grid-cols-2 items-center gap-2 min-[1360px]:grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_4.5rem_7rem_6rem] 2xl:grid-cols-[minmax(12rem,1fr)_5.5rem_6rem_6rem_minmax(8rem,14rem)_6.5rem]";

/** Consumos de material de cada tarea. A la izquierda las tareas por rubro, igual que al armar un presupuesto. */
export function MaterialesPorTarea({ rubros, consumos, materiales, rubrosMateriales, abrir }: {
  rubros: Rubro[];
  consumos: ConsumoTarea[];
  materiales: MaterialOpcion[];
  rubrosMateriales: RubroMaterial[];
  /** Tarea que se muestra al entrar. */
  abrir?: string;
}) {
  const [q, setQ] = useState("");
  const [soloCon, setSoloCon] = useState(false);
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set(rubros.filter((r) => r.tareas.some((t) => t.id === abrir)).map((r) => r.id)));
  const [tareaId, setTareaId] = useState(abrir ?? "");
  const [cambiando, setCambiando] = useState<string | null>(null); // consumo cuyo material se cambia por otro

  const porTarea = useMemo(() => {
    const m = new Map<string, ConsumoTarea[]>();
    for (const c of consumos) m.set(c.tarea_id, [...(m.get(c.tarea_id) ?? []), c]);
    return m;
  }, [consumos]);
  const porMaterial = useMemo(() => new Map(materiales.map((m) => [m.id, m])), [materiales]);
  const usos = useMemo(() => {
    const n = new Map<string, number>();
    const activas = new Set(rubros.flatMap((r) => r.tareas.map((t) => t.id)));
    for (const c of consumos) if (activas.has(c.tarea_id)) n.set(c.material_id, (n.get(c.material_id) ?? 0) + 1);
    return n;
  }, [consumos, rubros]);

  const total = rubros.reduce((a, r) => a + r.tareas.length, 0);
  const conConsumos = rubros.reduce((a, r) => a + r.tareas.filter((t) => porTarea.has(t.id)).length, 0);
  const visibles = rubros
    .map((r) => ({ r, tareas: r.tareas.filter((t) => (!soloCon || porTarea.has(t.id)) && (!q.trim() || coincide(`${t.nombre} ${r.nombre}`, q))) }))
    .filter((x) => x.tareas.length);
  const rubro = rubros.find((r) => r.tareas.some((t) => t.id === tareaId));
  const elegida = rubro?.tareas.find((t) => t.id === tareaId);
  const suyos = porTarea.get(tareaId) ?? [];
  const aCambiar = suyos.find((c) => c.id === cambiando);
  const materialACambiar = aCambiar && porMaterial.get(aCambiar.material_id);

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] 2xl:grid-cols-[24rem_minmax(0,1fr)]">
      <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="🔍 Buscar tarea o rubro…" className="input" aria-label="Buscar tarea o rubro" />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={soloCon} onChange={(e) => setSoloCon(e.target.checked)} />
          Solo las que tienen materiales ({conConsumos} de {total})
        </label>
        <div className="card max-h-[50vh] space-y-0.5 overflow-y-auto p-2 lg:max-h-[calc(100vh-14rem)]">
          {!visibles.length && <p className="p-2 text-sm text-slate-500">No hay tareas para mostrar.</p>}
          {visibles.map(({ r, tareas }) => {
            const abierto = !!q.trim() || abiertos.has(r.id);
            const n = tareas.filter((t) => porTarea.has(t.id)).length;
            return (
              <div key={r.id}>
                <button
                  type="button"
                  aria-expanded={abierto}
                  onClick={() => setAbiertos((s) => { const c = new Set(s); if (!c.delete(r.id)) c.add(r.id); return c; })}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-semibold hover:bg-slate-100"
                >
                  <span className={`text-xs transition-transform ${abierto ? "rotate-90" : ""}`}>▶</span>
                  <span className="text-celeste">{r.codigo}</span>
                  <span className="min-w-0 flex-1 break-words">{r.nombre}</span>
                  {n > 0 && <span className="rounded-full bg-celeste px-1.5 text-xs text-fondo" title="Tareas con materiales">{n}</span>}
                </button>
                {abierto && (
                  <div className="mb-1 ml-5 space-y-0.5 border-l border-slate-200 pl-2">
                    {tareas.map((t, i) => (
                      <div key={t.id}>
                        {t.subtitulo && t.subtitulo !== tareas[i - 1]?.subtitulo && (
                          <p className="mt-1 px-1 text-[0.65rem] font-bold uppercase tracking-wide text-slate-500">{t.subtitulo}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => setTareaId(t.id)}
                          aria-current={t.id === tareaId}
                          className={`flex w-full items-start justify-between gap-2 rounded px-1.5 py-1 text-left text-sm ${t.id === tareaId ? "bg-slate-200 text-slate-900" : "text-slate-700 hover:bg-slate-100"}`}
                        >
                          <span>{t.nombre}</span>
                          <span className="shrink-0 text-xs text-slate-500">{porTarea.get(t.id)?.length ?? ""}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      <section className="min-w-0 space-y-4">
        {!elegida ? (
          <div className="card text-sm text-slate-600">
            Elegí una tarea para ver y editar cuánto material lleva por unidad. Con esto se arma solo el listado de
            materiales de cada presupuesto: cantidad de la tarea × consumo × (1 + desperdicio).
          </div>
        ) : (
          <>
            <div>
              <p className="text-xs text-slate-500">
                <EditarBase tipo="tarea" id={elegida.id}>{rubro?.nombre} · {elegida.unidad}</EditarBase>
              </p>
              <h2 className="text-lg font-semibold">{elegida.nombre}</h2>
              <p className="text-sm text-slate-500">Consumo por cada {elegida.unidad} de la tarea. Si cambiás el nombre de un material, cambia en toda la app.</p>
            </div>
            <div className="card space-y-2 p-3">
              <div className={`${FILA} hidden px-1 text-xs font-semibold uppercase text-slate-500 min-[1360px]:grid`}>
                <span>Material</span><span>Unidad</span><span>Consumo</span><span>Desperd. %</span><span>Observaciones</span><span />
              </div>
              {!suyos.length && <p className="px-1 text-sm text-slate-500">Esta tarea todavía no tiene materiales.</p>}
              {suyos.map((c) => {
                const m = porMaterial.get(c.material_id);
                return m && <FilaConsumo key={[c.id, m.nombre, m.unidad, c.consumo, c.desperdicio, c.observaciones].join("|")} c={c} m={m} usos={usos.get(m.id) ?? 0} onCambiar={() => setCambiando(c.id)} />;
              })}
            </div>
            <AgregarMaterial key={elegida.id} tarea={elegida} materiales={materiales.filter((m) => !suyos.some((c) => c.material_id === m.id))} rubrosMateriales={rubrosMateriales} />
          </>
        )}
        {elegida && aCambiar && materialACambiar && (
          <Ventana titulo={`Cambiar ${materialACambiar.nombre} por otro`} onCerrar={() => setCambiando(null)}>
            <CambiarMaterial
              material={materialACambiar}
              usos={[{ id: aCambiar.id, tarea_id: elegida.id, nombre: elegida.nombre, unidad: elegida.unidad, consumo: aCambiar.consumo }]}
              materiales={materiales}
              tareasCon={(id) => (suyos.some((c) => c.material_id === id) ? [elegida.id] : [])}
              onCancelar={() => setCambiando(null)}
              onListo={() => setCambiando(null)}
            />
          </Ventana>
        )}
        <datalist id="unidades-mat">{UNIDADES_MATERIAL.map((u) => <option key={u} value={u} />)}</datalist>
      </section>
    </div>
  );
}

function FilaConsumo({ c, m, usos, onCambiar }: { c: ConsumoTarea; m: MaterialOpcion; usos: number; onCambiar: () => void }) {
  const inicial = {
    nombre: m.nombre,
    consumo: numeroCampo(c.consumo, 4),
    desperdicio: numeroCampo(Number(c.desperdicio) * 100, 2),
    observaciones: c.observaciones ?? "",
  };
  const [d, setD] = useState(inicial);
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();
  const poner = (x: Partial<typeof d>) => setD((y) => ({ ...y, ...x }));
  const cambiaMaterial = d.nombre !== inicial.nombre;
  const cambiaConsumo = d.consumo !== inicial.consumo || d.desperdicio !== inicial.desperdicio || d.observaciones !== inicial.observaciones;

  const guardar = () => {
    if (cambiaMaterial && usos > 1 && !confirm(`"${m.nombre}" se usa en ${usos} tareas. El cambio de nombre se aplica en todas. ¿Seguir?`)) return;
    iniciar(async () => {
      setError("");
      if (cambiaConsumo) {
        const r = await guardarConsumo({
          id: c.id, tarea_id: c.tarea_id, material_id: c.material_id,
          consumo: leerNumero(d.consumo), desperdicio: leerNumero(d.desperdicio), observaciones: d.observaciones,
        });
        if (!r.ok) return setError(r.mensaje);
      }
      if (cambiaMaterial) {
        const r = await renombrarMaterial(m.id, d.nombre);
        if (!r.ok) setError(r.mensaje);
      }
    });
  };
  const quitar = () => {
    if (!confirm(`¿Quitar "${m.nombre}" de esta tarea? El material sigue en el preciario.`)) return;
    iniciar(async () => {
      const r = await eliminarConsumo(c.id);
      if (!r.ok) setError(r.mensaje);
    });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar(); }} className={ocupado ? "opacity-60" : ""}>
      <div className={FILA}>
        <input value={d.nombre} onChange={(e) => poner({ nombre: e.target.value })} className="input col-span-2 min-[1360px]:col-span-1" aria-label="Material" title={`${m.codigo ? `${m.codigo} · ` : ""}${d.nombre}`} />
        <EditarBase tipo="material" id={m.id} className={`input ${unidadInvalida(m.unidad) ? "border-amber-500" : ""}`}>{m.unidad}</EditarBase>
        <input value={d.consumo} onChange={(e) => poner({ consumo: e.target.value })} inputMode="decimal" className="input" aria-label="Consumo" />
        <input value={d.desperdicio} onChange={(e) => poner({ desperdicio: e.target.value })} inputMode="decimal" className="input" aria-label="Desperdicio %" />
        <input value={d.observaciones} onChange={(e) => poner({ observaciones: e.target.value })} className="input" placeholder="Observaciones" aria-label="Observaciones" title={d.observaciones} />
        <div className="col-span-2 flex justify-end gap-1 min-[1360px]:col-span-1">
          {cambiaMaterial || cambiaConsumo ? (
            <button disabled={ocupado} className="btn-primary px-3 py-1.5">Guardar</button>
          ) : (
            <button type="button" onClick={onCambiar} disabled={ocupado} className="btn-secondary px-2 py-1.5" title="Cambiar por otro material en esta tarea">⇄</button>
          )}
          <button type="button" onClick={quitar} disabled={ocupado} className="btn-secondary px-2 py-1.5 text-red-600" title="Quitar de esta tarea">✕</button>
        </div>
      </div>
      <p className="px-1 pt-0.5 text-xs text-slate-500">
        <Link href={`/configuracion/precios/preciario?material=${m.id}`} className="underline hover:text-celeste">
          {usos > 1 ? `Se usa en ${usos} tareas` : "Se usa solo en esta tarea"}
        </Link>
      </p>
      {error && <p className="pt-1 text-sm text-red-700">{error}</p>}
    </form>
  );
}

function AgregarMaterial({ tarea, materiales, rubrosMateriales }: { tarea: Tarea; materiales: MaterialOpcion[]; rubrosMateriales: RubroMaterial[] }) {
  const [elegido, setElegido] = useState<{ id: string | null; nombre: string; unidad: string } | null>(null);
  const [rubro, setRubro] = useState("");
  const [consumo, setConsumo] = useState("");
  const [desperdicio, setDesperdicio] = useState("5");
  const [observaciones, setObservaciones] = useState("");
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();

  const agregar = () =>
    iniciar(async () => {
      if (!elegido) return;
      const cantidad = leerNumero(consumo);
      // Se revisa antes de crear el material, para no dejarlo suelto si falta el consumo
      if (!cantidad || !(cantidad > 0)) return setError("Cargá el consumo por unidad de la tarea");
      let id = elegido.id;
      if (!id) {
        const r = await guardarMaterial({ nombre: elegido.nombre, unidad: elegido.unidad, precio: null, proveedor: null, rubro_id: rubro || null });
        if (!r.ok) return setError(r.mensaje);
        id = r.id;
        setElegido({ ...elegido, id });
      }
      const r = await guardarConsumo({ tarea_id: tarea.id, material_id: id, consumo: cantidad, desperdicio: leerNumero(desperdicio), observaciones });
      if (!r.ok) return setError(r.mensaje);
      setElegido(null);
      setConsumo("");
      setDesperdicio("5");
      setObservaciones("");
      setError("");
    });

  return (
    <div className="card space-y-3">
      <h3 className="font-semibold">Agregar material</h3>
      {!elegido ? (
        <ElegirMaterial
          materiales={materiales}
          placeholder="Escribí el material: si no está, lo podés crear"
          onElegir={(m) => setElegido({ id: m.id, nombre: m.nombre, unidad: m.unidad })}
          onNuevo={(nombre) => {
            setElegido({ id: null, nombre, unidad: "" });
            setRubro(rubroSugerido(nombre, rubrosMateriales, materiales) ?? "");
          }}
        />
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); agregar(); }} className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            {elegido.id ? (
              <p className="flex-1 text-sm font-semibold">{elegido.nombre} <span className="font-normal text-slate-500">({elegido.unidad})</span></p>
            ) : (
              <>
                <label className="min-w-48 flex-1"><span className="label">Material nuevo</span><input value={elegido.nombre} onChange={(e) => setElegido({ ...elegido, nombre: e.target.value })} required className="input" /></label>
                <label><span className="label">Unidad</span><input value={elegido.unidad} onChange={(e) => setElegido({ ...elegido, unidad: e.target.value })} required list="unidades-mat" className="input w-24" /></label>
                <label>
                  <span className="label">Rubro</span>
                  <select value={rubro} onChange={(e) => setRubro(e.target.value)} className="input">
                    <option value="">Sin rubro</option>
                    {rubrosMateriales.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                  </select>
                </label>
              </>
            )}
            <button type="button" onClick={() => { setElegido(null); setError(""); }} className="btn-secondary py-2">Cambiar</button>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label><span className="label">Consumo por {tarea.unidad}</span><input value={consumo} onChange={(e) => setConsumo(e.target.value)} required autoFocus inputMode="decimal" className="input w-36" placeholder="Ej. 16 o 0,036" /></label>
            <label><span className="label">Desperdicio %</span><input value={desperdicio} onChange={(e) => setDesperdicio(e.target.value)} inputMode="decimal" className="input w-24" /></label>
            <label className="min-w-48 flex-1"><span className="label">Observaciones</span><input value={observaciones} onChange={(e) => setObservaciones(e.target.value)} className="input" placeholder="Ej. Mortero 1/4:1:4" /></label>
            <button disabled={ocupado} className="btn-primary">{ocupado ? "Agregando…" : "+ Agregar"}</button>
          </div>
        </form>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
    </div>
  );
}
