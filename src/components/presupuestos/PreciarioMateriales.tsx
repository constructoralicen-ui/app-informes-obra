"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  asignarRubros,
  combinarMateriales,
  crearRubroMaterial,
  eliminarMaterial,
  guardarMaterial,
} from "@/app/configuracion/precios/acciones-materiales";
import { coincide, leerNumero } from "@/lib/presupuestos/busqueda";
import { numeroCampo, pesos } from "@/lib/presupuestos/formato";
import { sacarIva, sumarIva } from "@/lib/presupuestos/iva";
import { rubroSugerido, UNIDADES_MATERIAL, unidadInvalida, type RubroMaterial } from "@/lib/presupuestos/rubrosMateriales";
import { AsociarTareas, type TareaOpcion } from "./AsociarTareas";
import { EditarBase } from "./EditarBase";
import { ElegirMaterial } from "./ElegirMaterial";
import { UsosMaterial, type ConsumoMaterialTarea } from "./UsosMaterial";
import { Ventana } from "./Ventana";

export interface MaterialPreciario {
  id: string;
  codigo: string | null;
  nombre: string;
  unidad: string;
  precio: number | null;
  proveedor: string | null;
  presentacion: string | null;
  fecha_precio: string | null;
  rubro_id: string | null;
  updated_at: string;
  consumos: ConsumoMaterialTarea[]; // en qué tareas se usa y cuánto
  tareas: string[]; // ids de las tareas activas que lo usan
}

type Abierta =
  | { tipo: "combinar" | "usos" | "tareas"; id: string }
  | { tipo: "agrupar" | "rubro" }
  | null;

const FILA = "grid grid-cols-2 items-start gap-2 min-[1340px]:grid-cols-[4.5rem_minmax(12rem,1fr)_minmax(5rem,5.5rem)_minmax(7.5rem,8rem)_minmax(9rem,11rem)_minmax(10rem,12rem)_minmax(11rem,12rem)]";
const SIN_RUBRO = "sin-rubro";

/** Preciario agrupado por rubro de compra, con buscador en vivo. */
export function PreciarioMateriales({ materiales, rubros, tareas, abrir }: {
  materiales: MaterialPreciario[];
  rubros: RubroMaterial[];
  tareas: TareaOpcion[];
  /** Material que se abre al entrar, para ver en qué tareas se usa. */
  abrir?: string;
}) {
  const [q, setQ] = useState("");
  const [soloSinPrecio, setSoloSinPrecio] = useState(false);
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const [ventana, setVentana] = useState<Abierta>(abrir ? { tipo: "usos", id: abrir } : null);

  const visibles = useMemo(
    () =>
      materiales.filter(
        (m) => (!q.trim() || coincide(`${m.nombre} ${m.codigo ?? ""} ${m.proveedor ?? ""}`, q)) && (!soloSinPrecio || m.precio == null),
      ),
    [materiales, q, soloSinPrecio],
  );
  const grupos = [{ id: SIN_RUBRO, nombre: "Sin rubro", prefijo: "—" }, ...rubros]
    .map((r) => ({ r, suyos: visibles.filter((m) => (m.rubro_id ?? SIN_RUBRO) === r.id) }))
    .filter((g) => g.suyos.length);
  const sinPrecio = materiales.filter((m) => m.precio == null).length;
  const sinRubro = materiales.filter((m) => !m.rubro_id);
  const malaUnidad = materiales.filter((m) => unidadInvalida(m.unidad));
  const filtrando = !!q.trim() || soloSinPrecio;
  const elegido = ventana && "id" in ventana ? materiales.find((m) => m.id === ventana.id) : undefined;
  const cerrar = () => setVentana(null);
  const tareasCon = (id: string) => materiales.find((m) => m.id === id)?.consumos.map((c) => c.tarea_id) ?? [];

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">
            {materiales.length} materiales{sinPrecio > 0 && <span className="text-amber-600"> · {sinPrecio} sin precio</span>}. Lo que
            cambies acá se ve en toda la app y en los Excel que descargues.
          </p>
          <p className="text-sm text-slate-500">Los precios se guardan <b>sin IVA</b>. Debajo de cada uno está el valor con IVA (21 %), para compararlo con el del proveedor.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setVentana({ tipo: "rubro" })} className="btn-secondary">+ Rubro</button>
          <Link href="/configuracion/importar/preciario" className="btn-secondary">⬆ Importar Excel</Link>
          <a href="/api/presupuestos/preciario/excel" className="btn-secondary">⬇ Descargar Excel</a>
        </div>
      </div>

      {malaUnidad.length > 0 && (
        <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          <p className="font-semibold">Estos materiales tienen una unidad que no corresponde. Cambiásela en su fila:</p>
          <ul className="list-disc pl-5">
            {malaUnidad.map((m) => (
              <li key={m.id}>
                <button type="button" className="underline" onClick={() => { setSoloSinPrecio(false); setQ(m.nombre); }}>{m.nombre}</button> ({m.unidad})
                {m.tareas.length > 0 && `, se usa en ${m.tareas.length} ${m.tareas.length === 1 ? "tarea" : "tareas"}`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {sinRubro.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-800">
          <span>{sinRubro.length} {sinRubro.length === 1 ? "material no tiene" : "materiales no tienen"} rubro ni código todavía.</span>
          <button type="button" onClick={() => setVentana({ tipo: "agrupar" })} className="btn-secondary">Ver propuesta y aplicar</button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar material, código o proveedor…" className="input max-w-md" aria-label="Buscar material" />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={soloSinPrecio} onChange={(e) => setSoloSinPrecio(e.target.checked)} /> Solo sin precio
        </label>
        {filtrando && <span className="text-sm text-slate-500">{visibles.length} {visibles.length === 1 ? "resultado" : "resultados"}</span>}
      </div>

      <NuevoMaterial rubros={rubros} materiales={materiales} onCreado={(id) => setVentana({ tipo: "tareas", id })} />

      {!grupos.length && <p className="card text-sm text-slate-500">No hay materiales para mostrar.</p>}
      {grupos.map(({ r, suyos }) => {
        const abierto = filtrando || abiertos.has(r.id);
        return (
          <div key={r.id} className="card p-0">
            <button
              type="button"
              aria-expanded={abierto}
              onClick={() => setAbiertos((s) => { const c = new Set(s); if (!c.delete(r.id)) c.add(r.id); return c; })}
              className="flex w-full items-center gap-2 px-4 py-3 text-left font-semibold"
            >
              <span className={`text-xs transition-transform ${abierto ? "rotate-90" : ""}`}>▶</span>
              <span className="text-celeste">{r.prefijo}</span>
              {r.nombre}
              <span className="text-xs font-normal text-slate-500">{suyos.length} {suyos.length === 1 ? "material" : "materiales"}</span>
            </button>
            {abierto && (
              <div className="space-y-1 border-t border-slate-200 p-3">
                <div className={`${FILA} hidden px-1 text-xs font-semibold uppercase text-slate-500 min-[1340px]:grid`}>
                  <span>Código</span><span>Material</span><span>Unidad</span><span>Precio sin IVA</span><span>Proveedor</span><span>Rubro</span><span />
                </div>
                {suyos.map((m) => (
                  // La clave cambia al guardar, así la fila toma los datos nuevos
                  <FilaMaterial key={`${m.id}|${m.updated_at}|${m.rubro_id}`} m={m} rubros={rubros} onVentana={(tipo) => setVentana({ tipo, id: m.id })} />
                ))}
              </div>
            )}
          </div>
        );
      })}

      <datalist id="unidades-pr">{UNIDADES_MATERIAL.map((u) => <option key={u} value={u} />)}</datalist>
      {ventana?.tipo === "agrupar" && <Agrupar materiales={sinRubro} todos={materiales} rubros={rubros} onCerrar={cerrar} />}
      {ventana?.tipo === "rubro" && <NuevoRubro onCerrar={cerrar} />}
      {ventana?.tipo === "combinar" && elegido && <Combinar material={elegido} materiales={materiales} onCerrar={cerrar} />}
      {ventana?.tipo === "usos" && elegido && (
        <UsosMaterial
          material={elegido}
          consumos={elegido.consumos}
          tareas={tareas}
          materiales={materiales}
          tareasCon={tareasCon}
          onAgregar={() => setVentana({ tipo: "tareas", id: elegido.id })}
          onCerrar={cerrar}
        />
      )}
      {ventana?.tipo === "tareas" && elegido && <AsociarTareas material={elegido} tareas={tareas} yaUsan={elegido.tareas} onCerrar={cerrar} />}
    </section>
  );
}

function SelectorRubro({ valor, rubros, onCambio }: { valor: string; rubros: RubroMaterial[]; onCambio: (id: string) => void }) {
  return (
    <select value={valor} onChange={(e) => onCambio(e.target.value)} className="input" aria-label="Rubro">
      <option value="">Sin rubro</option>
      {rubros.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
    </select>
  );
}

/** Precio sin IVA, con el equivalente con IVA debajo. Al escribir uno nuevo ofrece sacarle el IVA. */
function PrecioSinIva({ valor, onCambio, editado, className = "", ...resto }: {
  valor: string;
  onCambio: (valor: string) => void;
  editado: boolean;
  className?: string;
  placeholder: string;
  "aria-label": string;
}) {
  const [descontado, setDescontado] = useState<string | null>(null); // para no sacarlo dos veces
  const n = leerNumero(valor);
  const sacar = () => {
    const nuevo = numeroCampo(sacarIva(n));
    setDescontado(nuevo);
    onCambio(nuevo);
  };
  return (
    <div className="min-w-0">
      <input value={valor} onChange={(e) => onCambio(e.target.value)} inputMode="decimal" className={`input ${className}`} {...resto} />
      {n != null && Number.isFinite(n) && (
        <p className="px-1 pt-0.5 text-xs text-slate-500">
          {pesos(sumarIva(n))} con IVA
          {editado && valor !== descontado && (
            <button type="button" onClick={sacar} className="block text-left text-celeste underline">Lo escribí con IVA: sacárselo</button>
          )}
        </p>
      )}
    </div>
  );
}

function FilaMaterial({ m, rubros, onVentana }: { m: MaterialPreciario; rubros: RubroMaterial[]; onVentana: (tipo: "combinar" | "usos") => void }) {
  const inicial = { nombre: m.nombre, precio: numeroCampo(m.precio), proveedor: m.proveedor ?? "", rubro_id: m.rubro_id ?? "" };
  const [d, setD] = useState(inicial);
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();
  const cambiado = JSON.stringify(d) !== JSON.stringify(inicial);
  const poner = (c: Partial<typeof d>) => setD((x) => ({ ...x, ...c }));
  const usos = m.tareas.length;

  const guardar = () =>
    iniciar(async () => {
      const r = await guardarMaterial({ id: m.id, nombre: d.nombre, unidad: m.unidad, precio: leerNumero(d.precio), proveedor: d.proveedor, rubro_id: d.rubro_id || null });
      setError(r.ok ? "" : r.mensaje);
    });
  const eliminar = () => {
    const aviso = usos ? ` Se usa en ${usos} ${usos === 1 ? "tarea" : "tareas"} y se va a quitar de ahí también.` : "";
    if (!confirm(`¿Eliminar "${m.nombre}"?${aviso}`)) return;
    iniciar(async () => {
      const r = await eliminarMaterial(m.id);
      if (!r.ok) setError(r.mensaje);
    });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar(); }} className={`rounded-xl p-1 hover:bg-slate-50 ${ocupado ? "opacity-60" : ""}`}>
      <div className={FILA}>
        <span className="pt-2 text-sm text-celeste">{m.codigo ?? "—"}</span>
        <input value={d.nombre} onChange={(e) => poner({ nombre: e.target.value })} className="input order-first col-span-2 min-[1340px]:order-none min-[1340px]:col-span-1" aria-label="Material" title={d.nombre} />
        <EditarBase tipo="material" id={m.id} className={`input ${unidadInvalida(m.unidad) ? "border-amber-500" : ""}`}>{m.unidad}</EditarBase>
        <PrecioSinIva
          valor={d.precio}
          onCambio={(precio) => poner({ precio })}
          editado={d.precio !== inicial.precio}
          className={m.precio == null ? "border-amber-500" : ""}
          placeholder="Sin precio"
          aria-label="Precio sin IVA"
        />
        <input value={d.proveedor} onChange={(e) => poner({ proveedor: e.target.value })} className="input" placeholder="Proveedor" aria-label="Proveedor" />
        <SelectorRubro valor={d.rubro_id} rubros={rubros} onCambio={(rubro_id) => poner({ rubro_id })} />
        <div className="col-span-2 flex justify-end gap-1 min-[1340px]:col-span-1">
          {cambiado ? (
            <>
              <button disabled={ocupado} className="btn-primary px-3 py-1.5">Guardar</button>
              <button type="button" onClick={() => { setD(inicial); setError(""); }} className="btn-secondary px-2 py-1.5" title="Descartar cambios">↺</button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => onVentana("usos")} className="btn-secondary whitespace-nowrap px-2 py-1.5" title="Ver en qué tareas se usa, cambiarlo por otro o agregarlo a más">☰ {usos} {usos === 1 ? "tarea" : "tareas"}</button>
              <button type="button" onClick={() => onVentana("combinar")} className="btn-secondary px-2 py-1.5" title="Combinar con otro material repetido">⇄</button>
              <button type="button" onClick={eliminar} disabled={ocupado} className="btn-secondary px-2 py-1.5 text-red-600" title="Eliminar">✕</button>
            </>
          )}
        </div>
      </div>
      {(m.presentacion || m.fecha_precio) && (
        <p className="px-1 pt-0.5 text-xs text-slate-500 min-[1340px]:ml-22">{[m.presentacion, m.fecha_precio && `Precio de ${m.fecha_precio}`].filter(Boolean).join(" · ")}</p>
      )}
      {error && <p className="px-1 pt-1 text-sm text-red-700">{error}</p>}
    </form>
  );
}

function NuevoMaterial({ rubros, materiales, onCreado }: { rubros: RubroMaterial[]; materiales: MaterialPreciario[]; onCreado: (id: string) => void }) {
  const vacio = { nombre: "", unidad: "", precio: "", proveedor: "", rubro_id: null as string | null };
  const [d, setD] = useState(vacio);
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();
  const poner = (c: Partial<typeof d>) => setD((x) => ({ ...x, ...c }));
  // Mientras no se elija a mano, el rubro sale de los materiales parecidos
  const rubro = d.rubro_id ?? rubroSugerido(d.nombre, rubros, materiales) ?? "";

  const crear = () =>
    iniciar(async () => {
      const r = await guardarMaterial({ nombre: d.nombre, unidad: d.unidad, precio: leerNumero(d.precio), proveedor: d.proveedor, rubro_id: rubro || null });
      if (!r.ok) return setError(r.mensaje);
      setError("");
      setD(vacio);
      onCreado(r.id);
    });

  return (
    <form onSubmit={(e) => { e.preventDefault(); crear(); }} className="card border-dashed p-3">
      <div className={FILA}>
        <span className="text-sm font-semibold text-slate-500">Nuevo</span>
        <input value={d.nombre} onChange={(e) => poner({ nombre: e.target.value })} required className="input order-first col-span-2 min-[1340px]:order-none min-[1340px]:col-span-1" placeholder="Material, medida, marca…" aria-label="Nuevo material" />
        <input value={d.unidad} onChange={(e) => poner({ unidad: e.target.value })} required list="unidades-pr" className="input" placeholder="Unidad" aria-label="Unidad del nuevo material" />
        <PrecioSinIva valor={d.precio} onCambio={(precio) => poner({ precio })} editado placeholder="$ Sin IVA" aria-label="Precio sin IVA del nuevo material" />
        <input value={d.proveedor} onChange={(e) => poner({ proveedor: e.target.value })} className="input" placeholder="Proveedor" aria-label="Proveedor del nuevo material" />
        <SelectorRubro valor={rubro} rubros={rubros} onCambio={(rubro_id) => poner({ rubro_id })} />
        <button disabled={ocupado} className="btn-primary col-span-2 py-2 min-[1340px]:col-span-1">{ocupado ? "Agregando…" : "+ Agregar"}</button>
      </div>
      {error && <p className="pt-1 text-sm text-red-700">{error}</p>}
    </form>
  );
}

/** Propuesta de rubro para los materiales que no tienen: se revisa y se aplica toda junta. */
function Agrupar({ materiales, todos, rubros, onCerrar }: { materiales: MaterialPreciario[]; todos: MaterialPreciario[]; rubros: RubroMaterial[]; onCerrar: () => void }) {
  const [elegidos, setElegidos] = useState<Record<string, string>>(() =>
    Object.fromEntries(materiales.map((m) => [m.id, rubroSugerido(m.nombre, rubros, todos) ?? ""])),
  );
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();
  const orden = (id: string) => rubros.findIndex((r) => r.id === id); // los que quedaron sin rubro (-1) van primero
  const [lista] = useState(() => [...materiales].sort((a, b) => orden(elegidos[a.id]) - orden(elegidos[b.id]) || a.nombre.localeCompare(b.nombre, "es", { numeric: true })));
  const listos = lista.filter((m) => elegidos[m.id]);

  const aplicar = () =>
    iniciar(async () => {
      const r = await asignarRubros(listos.map((m) => ({ id: m.id, rubro_id: elegidos[m.id] })));
      if (r.ok) onCerrar();
      else setError(r.mensaje);
    });

  return (
    <Ventana titulo="Propuesta de rubros" onCerrar={onCerrar}>
      <p className="text-sm text-slate-500">
        Revisá y cambiá lo que haga falta. Al aplicar, cada material recibe el código de su rubro (por ejemplo 06-013), que reemplaza
        al que tuviera. Los que dejes sin rubro no se tocan.
      </p>
      <div className="space-y-1">
        {lista.map((m) => (
          <div key={m.id} className="grid items-center gap-2 sm:grid-cols-[1fr_15rem]">
            <span className={`text-sm ${elegidos[m.id] ? "" : "text-amber-700"}`}>
              {m.nombre} <span className="text-xs text-slate-500">{m.unidad}{m.codigo && ` · código actual ${m.codigo}`}</span>
            </span>
            <SelectorRubro valor={elegidos[m.id] ?? ""} rubros={rubros} onCambio={(id) => setElegidos((x) => ({ ...x, [m.id]: id }))} />
          </div>
        ))}
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} className="btn-secondary">Cancelar</button>
        <button type="button" onClick={aplicar} disabled={!listos.length || ocupado} className="btn-primary">
          {ocupado ? "Aplicando…" : `Agrupar y codificar ${listos.length}`}
        </button>
      </div>
    </Ventana>
  );
}

function Combinar({ material, materiales, onCerrar }: { material: MaterialPreciario; materiales: MaterialPreciario[]; onCerrar: () => void }) {
  const [destinoId, setDestinoId] = useState("");
  const [factor, setFactor] = useState("");
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();
  const destino = materiales.find((m) => m.id === destinoId);
  const otraUnidad = !!destino && destino.unidad.toUpperCase() !== material.unidad.toUpperCase();
  const f = otraUnidad ? leerNumero(factor) : 1;
  const usos = material.tareas.length;

  const aplicar = () =>
    iniciar(async () => {
      const r = await combinarMateriales(material.id, destinoId, f ?? 0);
      if (r.ok) onCerrar();
      else setError(r.mensaje);
    });

  return (
    <Ventana titulo={`Combinar "${material.nombre}"`} onCerrar={onCerrar}>
      <p className="text-sm text-slate-500">Elegí el material con el que está repetido. Ese es el que queda.</p>
      <ElegirMaterial materiales={materiales.filter((m) => m.id !== material.id)} parecidoA={material.nombre} onElegir={(m) => { setDestinoId(m.id); setError(""); }} />
      {destino && (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
          <p>
            Queda <b>{destino.nombre}</b> ({destino.unidad}) y se borra <b>{material.nombre}</b> ({material.unidad}).
            {usos > 0 && ` ${usos === 1 ? "La tarea que lo usa pasa" : `Las ${usos} tareas que lo usan pasan`} a usar el que queda.`}
          </p>
          <p className="text-slate-500">Precio que queda (sin IVA): {destino.precio != null ? pesos(destino.precio) : material.precio != null ? `el de "${material.nombre}"` : "sin precio"}.</p>
          {otraUnidad && (
            <label className="flex flex-wrap items-center gap-2">
              Tienen distinta unidad: 1 {material.unidad} equivale a
              <input value={factor} onChange={(e) => setFactor(e.target.value)} inputMode="decimal" className="input w-24" aria-label="Equivalencia" /> {destino.unidad}
            </label>
          )}
        </div>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} className="btn-secondary">Cancelar</button>
        <button type="button" onClick={aplicar} disabled={!destino || !f || !(f > 0) || ocupado} className="btn-primary">{ocupado ? "Combinando…" : "Combinar"}</button>
      </div>
    </Ventana>
  );
}

function NuevoRubro({ onCerrar }: { onCerrar: () => void }) {
  const [nombre, setNombre] = useState("");
  const [prefijo, setPrefijo] = useState("");
  const [error, setError] = useState("");
  const [ocupado, iniciar] = useTransition();
  const crear = () =>
    iniciar(async () => {
      const r = await crearRubroMaterial(nombre, prefijo);
      if (r.ok) onCerrar();
      else setError(r.mensaje);
    });
  return (
    <Ventana titulo="Nuevo rubro de materiales" onCerrar={onCerrar}>
      <form onSubmit={(e) => { e.preventDefault(); crear(); }} className="flex flex-wrap items-end gap-3">
        <label className="flex-1"><span className="label">Nombre</span><input value={nombre} onChange={(e) => setNombre(e.target.value)} required className="input" placeholder="Ej. Artefactos y griferías" /></label>
        <label><span className="label">Código</span><input value={prefijo} onChange={(e) => setPrefijo(e.target.value.toUpperCase())} required maxLength={3} className="input w-28" placeholder="09" /></label>
        <button disabled={ocupado} className="btn-primary">Crear</button>
      </form>
      <p className="text-sm text-slate-500">Aparece en la lista cuando le asignes un material.</p>
      {error && <p className="text-sm text-red-700">{error}</p>}
    </Ventana>
  );
}
