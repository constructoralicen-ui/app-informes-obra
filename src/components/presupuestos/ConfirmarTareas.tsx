"use client";

import { BotonSugerir } from "./SugerirPrecio";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { ResultadoConfirmar } from "@/app/informes/[id]/presupuesto/acciones";
import type { ConsumoMaterial } from "@/lib/presupuestos/calculo";
import type { FilaConfirmada } from "@/lib/presupuestos/confirmar";
import type { cargarMadre } from "@/lib/presupuestos/datos";
import { numeroCampo, pesos, UNIDADES } from "@/lib/presupuestos/formato";
import { claveUnidad } from "@/lib/presupuestos/parecidas";
import { claveTexto } from "@/lib/presupuestos/texto";
import { useAvisoAlCerrar } from "@/lib/useAutoguardado";
import { EditarBase, useEditarBase, type CambioBase } from "./EditarBase";
import type { Confianza, Sugerencia } from "@/lib/presupuestos/sugerir";

export type Rubros = Awaited<ReturnType<typeof cargarMadre>>;
type TareaMadre = Rubros[number]["tareas"][number] & { rubro: Rubros[number] };

/** Tarea del informe o del archivo importado, como vino. */
export interface TareaOriginal {
  id: string;
  titulo: string;
  rubro: string | null;
  unidad: string | null;
  cantidad: number | null;
  ubicacion: string;
  /** Precios unitarios sin IVA que traía el archivo. */
  material?: number | null;
  mano_obra?: number | null;
}

export interface Inicial {
  tarea: TareaOriginal;
  opciones: string[];
  /** Con cuál entra elegida; si no se indica, con la primera opción. */
  elegida?: string | null;
  rubro_id: string | null;
  /** Lo que se sabe de la coincidencia sin preguntarle a la IA. */
  confianza?: Confianza;
}

interface Props {
  /** De dónde vienen las tareas. */
  fuente: "informe" | "archivo";
  tipo: "presupuesto" | "materiales";
  tituloInicial: string;
  iniciales: Inicial[];
  rubros: Rubros;
  consumos: ConsumoMaterial[];
  /** Con los precios que traía el archivo, en lugar de los de la lista madre. */
  preciosDelArchivo?: boolean;
  /** Le pide a la IA las tareas de la lista madre que corresponden. */
  sugerencias: (ids: string[], signal: AbortSignal) => Promise<Record<string, Sugerencia>>;
  /** Pedir las sugerencias al abrir; si no, con un botón y solo para las que no coinciden. */
  sugerirAlEntrar: boolean;
  guardar: (d: { tipo: "presupuesto" | "materiales"; titulo: string; filas: FilaConfirmada[] }) => Promise<ResultadoConfirmar>;
  /** A dónde ir con el presupuesto guardado. */
  destino: (id: string) => string;
}

interface Fila {
  key: string;
  original: TareaOriginal | null;
  incluir: boolean;
  opciones: string[];
  /** Elegidas con el buscador: siguen a mano aunque se cambie a tarea nueva. */
  buscadas: string[];
  confianza: Confianza | null;
  madre_id: string | null;
  nombre: string;
  unidad: string;
  /** Como texto, para poder escribir la coma decimal. */
  cantidad: string;
  ubicacion: string;
  rubro_id: string;
  material: string;
  manoObra: string;
  buscando: boolean;
  /** Entró con la misma tarea de la lista madre: no hace falta revisarla. */
  exacta: boolean;
  /** La persona ya eligió o escribió: las sugerencias de la IA no la pisan. */
  tocada: boolean;
}

const leer = (s: string) => {
  let t = s.replace(/\s/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const ETIQUETA: Record<Confianza, { texto: string; clase: string }> = {
  alta: { texto: "Coincide", clase: "bg-emerald-100 text-emerald-800" },
  media: { texto: "Parecida", clase: "bg-amber-100 text-amber-800" },
  baja: { texto: "Revisar", clase: "bg-red-100 text-red-700" },
};

let contador = 0;

export function ConfirmarTareas({ fuente, tipo, tituloInicial, iniciales, rubros, consumos, preciosDelArchivo = false, sugerencias: pedir, sugerirAlEntrar, guardar, destino }: Props) {
  const router = useRouter();
  const conPrecios = tipo === "presupuesto";
  const madre = useMemo(() => new Map<string, TareaMadre>(rubros.flatMap((r) => r.tareas.map((t) => [t.id, { ...t, rubro: r }] as const))), [rubros]);
  // Las de siempre más las que use la lista madre
  const unidades = useMemo(() => {
    const claves = new Set(UNIDADES.map(claveUnidad));
    const otras = rubros.flatMap((r) => r.tareas.map((t) => t.unidad.trim().toUpperCase())).filter((u) => u && !claves.has(claveUnidad(u)));
    return [...UNIDADES, ...[...new Set(otras)].sort()];
  }, [rubros]);
  const conMateriales = useMemo(() => new Set(consumos.map((c) => c.tarea_id)), [consumos]);

  /** Lo que se completa al elegir una tarea de la madre (o ninguna: tarea nueva). */
  const eleccion = (original: TareaOriginal | null, id: string | null): Partial<Fila> => {
    const m = id ? madre.get(id) : undefined;
    // La cantidad del informe sirve solo si está en la misma unidad que la tarea elegida
    const sirve = !!original && original.cantidad != null && (!m || !original.unidad || claveUnidad(original.unidad) === claveUnidad(m.unidad));
    return {
      madre_id: m?.id ?? null,
      nombre: m?.nombre ?? original?.titulo ?? "",
      unidad: m?.unidad ?? original?.unidad?.toUpperCase() ?? "",
      material: numeroCampo(m ? m.precio_material : original?.material),
      manoObra: numeroCampo(m ? m.precio_mano_obra : original?.mano_obra),
      buscando: false,
      ...(original ? { cantidad: sirve ? numeroCampo(original.cantidad, 3) : "" } : {}),
    };
  };

  /** Tarea nueva con los valores de una de la madre: se mantiene el texto escrito y, de ella, salen también los materiales. */
  const usarValores = (f: Fila, id: string): Partial<Fila> => {
    const e = eleccion(f.original, id);
    const mismaUnidad = !f.unidad || claveUnidad(f.unidad) === claveUnidad(e.unidad);
    return { ...e, nombre: f.nombre, cantidad: mismaUnidad ? f.cantidad : (e.cantidad ?? "") };
  };

  const filaNueva = (original: TareaOriginal | null, opciones: string[], rubro_id: string | null, key: string, confianza: Confianza | null = null, elegida: string | null = opciones[0] ?? null): Fila => ({
    key,
    original,
    incluir: true,
    opciones,
    buscadas: [],
    confianza,
    exacta: confianza === "alta",
    madre_id: null,
    nombre: "",
    unidad: "",
    cantidad: "",
    ubicacion: original?.ubicacion ?? "",
    rubro_id: rubro_id ?? "",
    material: "",
    manoObra: "",
    buscando: false,
    tocada: false,
    ...eleccion(original, elegida),
  });

  const [titulo, setTitulo] = useState(tituloInicial);
  const [filas, setFilas] = useState<Fila[]>(() => iniciales.map((i) => filaNueva(i.tarea, i.opciones, i.rubro_id, i.tarea.id, i.confianza, i.elegida)));
  const [soloRevisar, setSoloRevisar] = useState(false);
  const [ia, setIa] = useState<"sin pedir" | "buscando" | "lista" | "error">(!iniciales.length || !rubros.length ? "lista" : sugerirAlEntrar ? "buscando" : "sin pedir");
  const [error, setError] = useState("");
  const [hecho, setHecho] = useState<{ id: string; avisos: string[] } | null>(null);
  const [guardando, iniciar] = useTransition();
  useAvisoAlCerrar(true); // lo revisado recién se guarda al confirmar

  const buscarConIA = (ids: string[], signal: AbortSignal) =>
    pedir(ids, signal)
      .then((sugerencias) => {
        setFilas((fs) =>
          fs.map((f) => {
            const s = f.original && sugerencias[f.original.id];
            if (!s) return f;
            const opciones = s.opciones.filter((id) => madre.has(id));
            return { ...f, opciones, confianza: s.confianza, ...(f.tocada ? {} : eleccion(f.original, opciones[0] ?? null)) };
          }),
        );
        setIa("lista");
      })
      .catch(() => {
        if (!signal.aborted) setIa("error");
      });

  useEffect(() => {
    if (!sugerirAlEntrar || !iniciales.length || !rubros.length) return;
    const corte = new AbortController();
    buscarConIA(iniciales.map((i) => i.tarea.id), corte.signal);
    return () => corte.abort();
    // Se pide una sola vez, al entrar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** Las que no coinciden justo y nadie tocó todavía. */
  const paraIA = filas.filter((f) => f.original && f.incluir && !f.exacta && !f.tocada).map((f) => f.original!.id);

  const cambiar = (key: string, c: Partial<Fila>) => setFilas((fs) => fs.map((f) => (f.key === key ? { ...f, tocada: true, ...c } : f)));
  const agregar = () => setFilas((fs) => [...fs, { ...filaNueva(null, [], null, `n${contador++}`), buscando: true, tocada: true }]);

  // La unidad o el rubro de la tarea elegida se cambió en la lista madre
  const puedeBase = !!useEditarBase();
  const convertir = (s: string, f: number, dec = 2) => (f === 1 ? s : numeroCampo((leer(s) ?? 0) * f, dec));
  const cambioEnMadre = (id: string, c: CambioBase) =>
    setFilas((fs) =>
      fs.map((f) =>
        f.madre_id !== id || claveUnidad(f.unidad) !== claveUnidad(c.unidadAnterior)
          ? f
          : { ...f, tocada: true, unidad: c.unidad, material: convertir(f.material, 1 / c.factor), manoObra: convertir(f.manoObra, 1 / c.factor), cantidad: f.cantidad && convertir(f.cantidad, c.factor, 3) },
      ),
    );

  /** Distinta de la lista madre: va a "Tareas nuevas" para que la apruebe el administrador. */
  const esNueva = (f: Fila) => {
    const m = f.madre_id ? madre.get(f.madre_id) : undefined;
    return !m || claveTexto(m.nombre) !== claveTexto(f.nombre) || claveUnidad(m.unidad) !== claveUnidad(f.unidad);
  };
  /** En la lista madre, pero con el precio que traía el archivo. */
  const propio = (f: Fila) => preciosDelArchivo && !esNueva(f) && (f.original?.material != null || f.original?.mano_obra != null);
  const precios = (f: Fila) => {
    const m = f.madre_id ? madre.get(f.madre_id) : undefined;
    if (propio(f)) return { material: f.original!.material ?? 0, manoObra: f.original!.mano_obra ?? 0 };
    return m && !esNueva(f)
      ? { material: m.precio_material, manoObra: m.precio_mano_obra }
      : { material: leer(f.material) ?? 0, manoObra: leer(f.manoObra) ?? 0 };
  };
  const sinMateriales = (f: Fila) => {
    const m = f.madre_id ? madre.get(f.madre_id) : undefined;
    if (m && claveUnidad(m.unidad) === claveUnidad(f.unidad) && conMateriales.has(m.id)) return false;
    return !/^provisión de /i.test(f.nombre);
  };

  const elegidas = filas.filter((f) => f.incluir);
  const incompletas = elegidas.filter((f) => !f.nombre.trim() || !f.unidad.trim()).length;
  const sinCantidad = elegidas.filter((f) => !leer(f.cantidad)).length;
  const nuevas = elegidas.filter(esNueva).length;
  const neto = elegidas.reduce((a, f) => a + (leer(f.cantidad) ?? 0) * (precios(f).material + precios(f).manoObra), 0);

  const confirmar = () => {
    setError("");
    const datos: FilaConfirmada[] = elegidas.map((f) => ({
      tarea_informe_id: fuente === "informe" ? (f.original?.id ?? null) : null,
      madre_id: f.madre_id,
      nombre: f.nombre,
      unidad: f.unidad,
      cantidad: leer(f.cantidad),
      ubicacion: f.ubicacion,
      rubro_id: f.rubro_id || null,
      ...(propio(f)
        ? { precio_propio: true, precio_material: precios(f).material, precio_mano_obra: precios(f).manoObra }
        : { precio_material: leer(f.material), precio_mano_obra: leer(f.manoObra) }),
    }));
    iniciar(async () => {
      try {
        const r = await guardar({ tipo, titulo, filas: datos });
        if (!r.ok) return setError(r.mensaje);
        if (r.avisos.length) return setHecho(r);
        router.push(destino(r.id));
      } catch {
        setError("Se cortó la conexión. Antes de reintentar, fijate en Presupuestos si ya quedó guardado.");
      }
    });
  };

  if (hecho)
    return (
      <div className="card space-y-3">
        <p className="font-semibold text-emerald-700">✓ {conPrecios ? "Presupuesto guardado" : "Listado guardado"} en la obra y en Presupuestos.</p>
        <p className="text-sm text-slate-600">Al actualizar las tareas hubo estos avisos:</p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-amber-700">
          {hecho.avisos.map((a, i) => <li key={i}>{a}</li>)}
        </ul>
        <Link href={destino(hecho.id)} className="btn-primary">Ver el presupuesto</Link>
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="card grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor="titulo-presupuesto">Título</label>
          <input id="titulo-presupuesto" className="input" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
        </div>
        <p className="text-sm text-slate-500" role="status">
          {ia === "buscando" ? (
            <span className="text-celeste"><span className="mr-2 inline-block h-2 w-2 animate-ping rounded-full bg-celeste" />Buscando las tareas más parecidas…</span>
          ) : ia === "error" ? (
            <span className="text-amber-700">La IA no respondió: las sugerencias son por coincidencia de palabras.</span>
          ) : ia === "sin pedir" && paraIA.length > 0 ? (
            <button type="button" className="btn-secondary px-3 py-2" title="Compara el texto con toda la lista madre" onClick={() => { setIa("buscando"); buscarConIA(paraIA, new AbortController().signal); }}>
              ✨ Buscar mejores coincidencias con IA ({paraIA.length})
            </button>
          ) : (
            "Revisá cada tarea y confirmá al final."
          )}
        </p>
      </div>

      {fuente === "archivo" && filas.some((f) => f.exacta) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {[false, true].map((solo) => (
            <button key={String(solo)} type="button" aria-pressed={soloRevisar === solo} onClick={() => setSoloRevisar(solo)}
              className={`rounded-xl border px-3 py-1.5 ${soloRevisar === solo ? "border-celeste bg-teal-50 text-slate-900" : "border-slate-300 text-slate-600 hover:border-slate-400"}`}>
              {solo ? `Para revisar (${filas.filter((f) => !f.exacta).length})` : `Todas (${filas.length})`}
            </button>
          ))}
          <span className="text-slate-500">{filas.filter((f) => f.exacta).length} son iguales a las de la lista madre.</span>
        </div>
      )}
      {!filas.length && <p className="card text-sm text-slate-500">El informe no tiene tareas. Podés agregarlas acá abajo.</p>}
      {!rubros.length && <p className="card text-sm text-amber-700">La lista madre todavía no tiene tareas cargadas: todo va a quedar como tarea nueva.</p>}

      {filas.filter((f) => !soloRevisar || !f.exacta).map((f) => {
        const m = f.madre_id ? madre.get(f.madre_id) : undefined;
        const nueva = esNueva(f);
        const opciones = [...new Set([...f.opciones, ...f.buscadas, ...(m ? [m.id] : [])])].filter((id) => madre.has(id));
        const otraUnidad = f.original?.cantidad != null && f.original.unidad && f.unidad && claveUnidad(f.original.unidad) !== claveUnidad(f.unidad);
        const unidad = unidades.find((u) => claveUnidad(u) === claveUnidad(f.unidad)) ?? f.unidad;
        const p = precios(f);
        return (
          <article key={f.key} className={`card space-y-3 p-4 ${f.incluir ? "" : "opacity-60"}`}>
            <div className="flex items-start gap-3">
              {f.original ? (
                <input type="checkbox" className="mt-1 h-4 w-4 accent-[#1ab6ce]" checked={f.incluir} onChange={(e) => cambiar(f.key, { incluir: e.target.checked })} aria-label={`Incluir ${f.original.titulo}`} />
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="text-xs uppercase tracking-wide text-slate-500">{f.original ? (fuente === "informe" ? "Del informe" : "Del archivo") : "Tarea agregada"}</p>
                {f.original && (
                  <p className="font-semibold">
                    {f.original.titulo}
                    <span className="ml-2 text-sm font-normal text-slate-500">
                      {[f.original.cantidad != null ? `${numeroCampo(f.original.cantidad, 3)} ${f.original.unidad ?? ""}`.trim() : "", f.original.ubicacion, f.original.rubro].filter(Boolean).join(" · ")}
                    </span>
                  </p>
                )}
              </div>
              {f.incluir && f.confianza && !f.tocada && (
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${ETIQUETA[f.confianza].clase}`}>{ETIQUETA[f.confianza].texto}</span>
              )}
              {!f.original && (
                <button type="button" className="text-slate-500 hover:text-red-600" aria-label="Quitar tarea agregada" onClick={() => setFilas((fs) => fs.filter((x) => x.key !== f.key))}>✕</button>
              )}
            </div>

            {f.incluir && (
              <>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Tarea de la lista madre">
                  {opciones.map((id) => {
                    const t = madre.get(id)!;
                    const activa = f.madre_id === id && !nueva;
                    return (
                      <button key={id} type="button" aria-pressed={activa} onClick={() => cambiar(f.key, eleccion(f.original, id))}
                        className={`rounded-xl border px-3 py-1.5 text-left text-sm ${activa ? "border-celeste bg-teal-50 text-slate-900" : "border-slate-300 text-slate-600 hover:border-slate-400"}`}>
                        <span className="block text-[0.65rem] uppercase tracking-wide text-celeste">{t.rubro.codigo} {t.rubro.nombre}</span>
                        {t.nombre} <span className="text-slate-500">({t.unidad})</span>
                        <Valores t={t} />
                      </button>
                    );
                  })}
                  <button type="button" className="btn-secondary px-3 py-1.5" aria-expanded={f.buscando} onClick={() => cambiar(f.key, { buscando: !f.buscando })}>🔍 Buscar otra</button>
                  <button type="button" aria-pressed={nueva} onClick={() => cambiar(f.key, eleccion(f.original, null))}
                    className={`rounded-xl border px-3 py-1.5 text-sm ${nueva ? "border-celeste bg-teal-50 text-slate-900" : "border-slate-300 text-slate-600 hover:border-slate-400"}`}>
                    + Tarea nueva
                  </button>
                </div>

                {f.buscando && <Buscador madre={madre} onElegir={(id) => cambiar(f.key, { ...eleccion(f.original, id), buscadas: [...f.buscadas, id] })} />}

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem_6rem_12rem]">
                  <label className="col-span-2 sm:col-span-1">
                    <span className="label">Texto de la tarea</span>
                    <input className="input" value={f.nombre} onChange={(e) => cambiar(f.key, { nombre: e.target.value })} />
                  </label>
                  <label>
                    <span className="label">Cantidad</span>
                    <input className="input text-right" inputMode="decimal" placeholder="0" value={f.cantidad} onChange={(e) => cambiar(f.key, { cantidad: e.target.value })} />
                  </label>
                  <label>
                    <span className="label">Unidad</span>
                    <select className="input" value={unidad} onChange={(e) => cambiar(f.key, { unidad: e.target.value })}>
                      <option value="">Elegir…</option>
                      {unidad && !unidades.includes(unidad) && <option value={unidad}>{unidad}</option>}
                      {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
                    </select>
                  </label>
                  <label className="col-span-2 sm:col-span-1">
                    <span className="label">Ubicación</span>
                    <input className="input" value={f.ubicacion} onChange={(e) => cambiar(f.key, { ubicacion: e.target.value })} />
                  </label>
                </div>

                {nueva && (
                  <div className="grid gap-3 rounded-xl bg-amber-50 p-3 sm:grid-cols-3">
                    <p className="text-sm text-amber-800 sm:col-span-3">
                      {m ? "Cambiaste la tarea de la lista madre: queda como tarea nueva" : "No está en la lista madre: queda como tarea nueva"} para aprobar en Configuración.
                    </p>
                    {opciones.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-sm sm:col-span-3" role="group" aria-label="Usar los valores de una tarea de la lista madre">
                        <span className="text-slate-600">Usar los valores de:</span>
                        {opciones.map((id) => {
                          const t = madre.get(id)!;
                          const usada = f.madre_id === id;
                          return (
                            <button key={id} type="button" aria-pressed={usada} onClick={() => cambiar(f.key, usarValores(f, id))}
                              className={`rounded-xl border bg-panel px-3 py-1.5 text-left ${usada ? "border-celeste text-slate-900" : "border-slate-300 text-slate-600 hover:border-slate-400"}`}>
                              {usada && "✓ "}{t.nombre} <span className="text-slate-500">({t.unidad})</span>
                              <Valores t={t} />
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {!m && (
                      <label>
                        <span className="label">Rubro</span>
                        <select className="input" value={f.rubro_id} onChange={(e) => cambiar(f.key, { rubro_id: e.target.value })}>
                          <option value="">Sin rubro</option>
                          {rubros.map((r) => <option key={r.id} value={r.id}>{r.codigo} - {r.nombre}</option>)}
                        </select>
                      </label>
                    )}
                    <label>
                      <span className="label">Materiales, unit. sin IVA</span>
                      <input className="input text-right" inputMode="decimal" value={f.material} onChange={(e) => cambiar(f.key, { material: e.target.value })} />
                    </label>
                    <label>
                      <span className="label">Mano de obra, unit. sin IVA</span>
                      <input className="input text-right" inputMode="decimal" value={f.manoObra} onChange={(e) => cambiar(f.key, { manoObra: e.target.value })} />
                    </label>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  {otraUnidad && <span className="text-amber-700">{fuente === "informe" ? "El informe" : "El archivo"} dice {numeroCampo(f.original!.cantidad, 3)} {f.original!.unidad}: cargá la cantidad en {unidad}.</span>}
                  {sinMateriales(f) && <span>Sin materiales cargados para esta tarea: no suma al listado.</span>}
                  {puedeBase && m && !nueva && <EditarBase tipo="tarea" id={m.id} onCambio={(c) => cambioEnMadre(m.id, c)}>Cambiar rubro o unidad en la lista madre</EditarBase>}
                  {m && !nueva && <BotonSugerir tipo="tarea" id={m.id} className="text-celeste hover:underline">Sugerir otro precio</BotonSugerir>}
                  {propio(f) && <span>Con el precio del archivo.</span>}
                  {conPrecios && (
                    <span className="ml-auto text-sm">
                      {pesos(p.material + p.manoObra)} × {f.cantidad || "0"} = <b className="text-slate-800">{pesos((leer(f.cantidad) ?? 0) * (p.material + p.manoObra))}</b>
                    </span>
                  )}
                </div>
              </>
            )}
          </article>
        );
      })}

      <button type="button" className="btn-secondary w-full" onClick={agregar}>+ Agregar otra tarea</button>

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl border border-slate-200 bg-panel/95 p-4 shadow-lg">
        <div className="min-w-0 flex-1 text-sm text-slate-600">
          <p>
            {elegidas.length} {elegidas.length === 1 ? "tarea" : "tareas"}
            {nuevas > 0 && ` · ${nuevas} para aprobar`}
            {sinCantidad > 0 && <span className="text-amber-700"> · {sinCantidad} sin cantidad</span>}
            {incompletas > 0 && <span className="text-red-700"> · {incompletas} sin texto o unidad</span>}
          </p>
          <p className="text-xs text-slate-500">{fuente === "informe" ? "Al confirmar, los cambios de texto, cantidad y ubicación pasan al informe y a ClickUp." : "Al confirmar se crea el presupuesto y lo podés seguir editando."}</p>
          {error && <p className="mt-1 text-red-700" role="alert">{error}</p>}
        </div>
        {conPrecios && <p className="text-lg font-bold text-celeste">{pesos(neto)} <span className="text-xs font-normal text-slate-500">+ IVA</span></p>}
        <button type="button" className="btn-primary" disabled={guardando || !elegidas.length || incompletas > 0} onClick={confirmar}>
          {guardando ? (fuente === "informe" ? "Guardando y actualizando ClickUp…" : "Guardando…") : conPrecios ? "Confirmar y crear presupuesto" : "Confirmar y crear listado"}
        </button>
      </div>
    </div>
  );
}

/** Precios unitarios de referencia de una tarea de la lista madre. */
function Valores({ t }: { t: TareaMadre }) {
  return (
    <span className="block text-xs text-slate-500">
      Mat. <b className="font-semibold text-slate-700">{pesos(t.precio_material)}</b> · MDO <b className="font-semibold text-slate-700">{pesos(t.precio_mano_obra)}</b> · sin IVA
    </span>
  );
}

/** Búsqueda en toda la lista madre: cada palabra escrita tiene que estar en la tarea o en su rubro. */
function Buscador({ madre, onElegir }: { madre: Map<string, TareaMadre>; onElegir: (id: string) => void }) {
  const [texto, setTexto] = useState("");
  const buscadas = claveTexto(texto).split(" ").filter(Boolean);
  const resultados = buscadas.length
    ? [...madre.values()].filter((t) => {
        const donde = claveTexto(`${t.nombre} ${t.rubro.nombre}`);
        return buscadas.every((p) => donde.includes(p));
      })
    : [];
  return (
    <div className="space-y-2">
      <input autoFocus className="input" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="🔍 Buscar tarea o rubro en la lista madre…" aria-label="Buscar en la lista madre" />
      {buscadas.length > 0 && (
        <ul className="max-h-64 overflow-y-auto rounded-xl border border-slate-200">
          {resultados.slice(0, 50).map((t) => (
            <li key={t.id}>
              <button type="button" onClick={() => onElegir(t.id)} className="w-full px-3 py-1.5 text-left text-sm hover:bg-slate-100">
                <span className="mr-2 text-xs text-celeste">{t.rubro.codigo} {t.rubro.nombre}</span>
                {t.nombre} <span className="text-slate-500">({t.unidad})</span>
                <Valores t={t} />
              </button>
            </li>
          ))}
          {!resultados.length && <li className="px-3 py-2 text-sm text-slate-500">No hay tareas con esas palabras.</li>}
          {resultados.length > 50 && <li className="px-3 py-2 text-xs text-slate-500">Hay {resultados.length - 50} más: escribí otra palabra para afinar.</li>}
        </ul>
      )}
    </div>
  );
}
