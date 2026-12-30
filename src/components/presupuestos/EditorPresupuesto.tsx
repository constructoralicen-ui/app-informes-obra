"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { guardarPresupuesto, proponerTarea } from "@/app/presupuestos/acciones";
import {
  agrupar,
  costoMateriales,
  listadoMateriales,
  NOMBRE_VISTA,
  precioUnitario,
  totales,
  totalItem,
  type ConsumoMaterial,
  type Item,
  type Vista,
} from "@/lib/presupuestos/calculo";
import { pesos, UNIDADES } from "@/lib/presupuestos/formato";
import { enlacePedido, textoMateriales, type DatosPedido } from "@/lib/presupuestos/pedidoMateriales";
import { PedirMateriales } from "./PedirMateriales";
import { claveTexto } from "@/lib/presupuestos/texto";
import { CampoNumero, CampoUbicacion } from "./Campos";
import { EditarBase, useEditarBase, type CambioBase } from "./EditarBase";
import { EnviarPresupuesto } from "./EnviarPresupuesto";
import { EditarTarea, type DatosTarea } from "./EditarTarea";
import { BotonSugerir } from "./SugerirPrecio";
import { useAnchoPanel } from "./useAnchoPanel";
import { anotarAbierto, quitarAbierto } from "@/lib/abiertos";
import { AvisoRecuperado } from "@/components/AvisoRecuperado";
import { useAutoguardado, useBorrador } from "@/lib/useAutoguardado";

export interface TareaMadre {
  id: string;
  nombre: string;
  unidad: string;
  subtitulo: string | null;
  precio_material: number;
  precio_mano_obra: number;
  orden: number;
}
export interface RubroMadre {
  id: string;
  codigo: string;
  nombre: string;
  orden: number;
  tareas: TareaMadre[];
}

interface Props {
  presupuesto: { id: string; titulo: string | null; obra_id: string | null; obra_nombre: string | null; iva: number; notas: string | null; updated_at: string; tipo?: "presupuesto" | "materiales" };
  itemsIniciales: Item[];
  rubros: RubroMadre[];
  consumos: ConsumoMaterial[];
  obras: { id: string; nombre: string }[];
  puedeEditar: boolean;
  esAdmin: boolean;
  pedido: DatosPedido;
}

const OBRA_A_MANO = "a-mano";

/** Es también el id con el que se guarda el ítem. */
const nuevaClave = () => crypto.randomUUID();

const pct = (n: number) => `${(n * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })} %`;

export function EditorPresupuesto({ presupuesto, itemsIniciales, rubros, consumos, obras, puedeEditar, esAdmin, pedido }: Props) {
  const [titulo, setTitulo] = useState(presupuesto.titulo ?? "");
  // OBRA_A_MANO: presupuestos viejos con una obra que no está en la app (ya no se pueden crear)
  const [obra, setObra] = useState(presupuesto.obra_id ?? (presupuesto.obra_nombre ? OBRA_A_MANO : ""));
  const [iva, setIva] = useState(Number(presupuesto.iva));
  const [notas, setNotas] = useState(presupuesto.notas ?? "");
  const [items, setItems] = useState<Item[]>(itemsIniciales);
  const [vista, setVista] = useState<Vista>("ambos");
  const [pestana, setPestana] = useState<"presupuesto" | "materiales">(presupuesto.tipo ?? "presupuesto");
  const [busqueda, setBusqueda] = useState("");
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set());
  const { ancho, contenedor, barra } = useAnchoPanel();

  // ---------- Guardado automático ----------
  const conservarObraNombre = obra === OBRA_A_MANO;
  const obraId = conservarObraNombre ? null : obra || null;
  const datos = useMemo(
    () => ({ titulo, obra_id: obraId, conservarObraNombre, iva, notas, items }),
    [titulo, obraId, conservarObraNombre, iva, notas, items],
  );
  const auto = useAutoguardado({
    clave: `presupuesto-${presupuesto.id}`,
    datos,
    version: presupuesto.updated_at,
    activo: puedeEditar,
    guardar: (d) => guardarPresupuesto(presupuesto.id, d),
    restaurar: (d) => {
      setTitulo(d.titulo);
      setObra(d.conservarObraNombre ? OBRA_A_MANO : d.obra_id ?? "");
      setIva(d.iva);
      setNotas(d.notas);
      setItems(d.items);
    },
  });
  const { pendiente, guardando } = auto;
  const enlace = `/presupuestos/${presupuesto.id}`;
  useEffect(() => {
    if (puedeEditar) anotarAbierto(enlace, `Presupuesto: ${titulo.trim() || "sin nombre"}`);
  }, [puedeEditar, enlace, titulo]);
  const router = useRouter();
  const [cerrando, setCerrando] = useState(false);
  const cerrar = async () => {
    if (nueva.abierta && nueva.nombre.trim() && !confirm(`La tarea nueva "${nueva.nombre.trim()}" todavía no se agregó al presupuesto. ¿Cerrar igual?`)) return;
    setCerrando(true);
    if (!(await auto.guardarYa()) && !confirm("No se pudo guardar. Lo cargado queda en esta computadora y se recupera al volver a abrir el presupuesto acá. ¿Cerrar igual?"))
      return setCerrando(false);
    quitarAbierto(enlace);
    router.push("/presupuestos");
  };

  // ---------- Selección de tareas ----------
  /** Tarea de la madre → en cuántas ubicaciones está. */
  const veces = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) if (i.tarea_id) m.set(i.tarea_id, (m.get(i.tarea_id) ?? 0) + 1);
    return m;
  }, [items]);
  

  const desdeMadre = (r: RubroMadre, t: TareaMadre, ubicacion = ""): Item => ({
    key: nuevaClave(),
    tarea_id: t.id,
    tarea_nueva_id: null,
    rubro_id: r.id,
    rubro_codigo: r.codigo,
    rubro_nombre: r.nombre,
    rubro_orden: r.orden,
    nombre: t.nombre,
    unidad: t.unidad,
    precio_material: Number(t.precio_material),
    precio_mano_obra: Number(t.precio_mano_obra),
    ubicacion,
    cantidad: null,
    orden: t.orden,
  });

  const alternar = (r: RubroMadre, t: TareaMadre) => {
    if (!puedeEditar) return;
    if (veces.has(t.id)) {
      const cuantas = items.filter((i) => i.tarea_id === t.id).length;
      if (cuantas > 1 && !confirm(`"${t.nombre}" está cargada en ${cuantas} ubicaciones. ¿Quitarla de todas?`)) return;
      setItems((xs) => xs.filter((i) => i.tarea_id !== t.id));
    } else {
      setItems((xs) => [...xs, desdeMadre(r, t)]);
    }
  };

  const cambiar = (key: string, cambio: Partial<Item>) => setItems((xs) => xs.map((i) => (i.key === key ? { ...i, ...cambio } : i)));
  const quitar = (key: string) => setItems((xs) => xs.filter((i) => i.key !== key));
  const otraUbicacion = (it: Item) =>
    setItems((xs) => {
      const pos = xs.findIndex((x) => x.key === it.key);
      const copia = { ...it, key: nuevaClave(), ubicacion: "", cantidad: null };
      return [...xs.slice(0, pos + 1), copia, ...xs.slice(pos + 1)];
    });
  /** Desde el listado: otra vez la misma tarea, para cargarla en otro lugar. */
  const repetirTarea = (t: TareaMadre) => {
    const ultima = items.findLast((i) => i.tarea_id === t.id);
    if (ultima) otraUbicacion(ultima);
  };
  const repetida = (it: Item) =>
    items.some(
      (x) => x.key !== it.key && x.nombre.toLowerCase() === it.nombre.toLowerCase() && (x.ubicacion ?? "").trim().toLowerCase() === (it.ubicacion ?? "").trim().toLowerCase(),
    );

  /** Ubicaciones ya escritas en el presupuesto (sin contar la fila que se está editando). */
  const ubicaciones = (key?: string) => {
    const vistas = new Map<string, string>();
    for (const i of items) {
      const u = (i.ubicacion ?? "").trim();
      if (u && i.key !== key && !vistas.has(claveTexto(u))) vistas.set(claveTexto(u), u);
    }
    return [...vistas.values()].sort((a, b) => a.localeCompare(b, "es"));
  };

  // ---------- Modificar una tarea ya elegida ----------
  const [editando, setEditando] = useState<string | null>(null);
  const enEdicion = items.find((i) => i.key === editando);
  const modificarTarea = async (it: Item, d: DatosTarea) => {
    const r = d.rubro_id !== it.rubro_id ? rubros.find((x) => x.id === d.rubro_id) : undefined;
    const compartida = items.some((x) => x.key !== it.key && x.tarea_nueva_id === it.tarea_nueva_id);
    const res = await proponerTarea({
      presupuestoId: presupuesto.id,
      origen: `Modificación de "${it.nombre}" · Presupuesto: ${titulo || "Sin nombre"}`,
      rubro_id: d.rubro_id,
      nombre: d.nombre,
      unidad: d.unidad,
      ubicacion: it.ubicacion,
      precio_material: d.precio_material,
      precio_mano_obra: d.precio_mano_obra,
      propuestaId: compartida ? null : it.tarea_nueva_id,
    });
    if (!res.ok) return res.mensaje;
    cambiar(it.key, {
      ...d,
      ...(r ? { rubro_codigo: r.codigo, rubro_nombre: r.nombre, rubro_orden: r.orden, orden: 9999 } : {}),
      tarea_nueva_id: res.id,
      // Se conserva la tarea de origen para calcular sus materiales; con otra unidad esos consumos no sirven
      tarea_id: d.unidad === it.unidad ? it.tarea_id : null,
    });
    return null;
  };

  // ---------- Rubro y unidad ----------
  const abrirBase = useEditarBase();
  /** Aplica el cambio a todas las ubicaciones de la tarea en este presupuesto, convirtiendo precios y cantidad. */
  const aplicarCambio = (it: Item, c: CambioBase) =>
    setItems((xs) =>
      xs.map((i) => {
        if (i.tarea_id !== it.tarea_id || i.tarea_nueva_id || i.unidad !== it.unidad || i.rubro_id !== it.rubro_id) return i;
        const f = i.unidad === c.unidadAnterior ? c.factor : 1;
        const { rubro: r } = c;
        return {
          ...i,
          unidad: c.unidad,
          precio_material: f === 1 ? i.precio_material : Math.round((i.precio_material / f) * 100) / 100,
          precio_mano_obra: f === 1 ? i.precio_mano_obra : Math.round((i.precio_mano_obra / f) * 100) / 100,
          cantidad: f === 1 || i.cantidad == null ? i.cantidad : Math.round(i.cantidad * f * 1000) / 1000,
          ...(r && r.id !== i.rubro_id ? { rubro_id: r.id, rubro_codigo: r.codigo, rubro_nombre: r.nombre, rubro_orden: r.orden, orden: 9999 } : {}),
        };
      }),
    );
  /** Las tareas nuevas o modificadas no están en la planilla madre: no tienen qué cambiar en la base. */
  const cambiarRubroUnidad = (it: Item, unidad?: string) => {
    if (it.tarea_id && !it.tarea_nueva_id && abrirBase)
      abrirBase({ tipo: "tarea", id: it.tarea_id, enPresupuesto: it, unidad, onCambio: (c) => aplicarCambio(it, c) });
    else if (unidad) cambiar(it.key, { unidad });
  };

  // ---------- Tarea nueva ----------
  const [nueva, setNueva] = useState({ abierta: false, rubro_id: "", nombre: "", unidad: "", ubicacion: "", material: null as number | null, manoObra: null as number | null, error: "" });
  const [creando, iniciarCreacion] = useTransition();
  useBorrador(
    puedeEditar ? `presupuesto-${presupuesto.id}-tarea-nueva` : null,
    nueva.abierta && (nueva.nombre.trim() || nueva.material != null || nueva.manoObra != null) ? { ...nueva, error: "" } : null,
    setNueva,
  );
  const crearTarea = () => {
    const r = rubros.find((x) => x.id === nueva.rubro_id);
    iniciarCreacion(async () => {
      const res = await proponerTarea({
        presupuestoId: presupuesto.id,
        origen: `Presupuesto: ${titulo || "Sin nombre"}`,
        rubro_id: r?.id ?? null,
        nombre: nueva.nombre,
        unidad: nueva.unidad,
        ubicacion: nueva.ubicacion,
        precio_material: nueva.material,
        precio_mano_obra: nueva.manoObra,
      });
      if (!res.ok) return setNueva((n) => ({ ...n, error: res.mensaje }));
      setItems((xs) => [
        ...xs,
        {
          key: nuevaClave(),
          tarea_id: null,
          tarea_nueva_id: res.id,
          rubro_id: r?.id ?? null,
          rubro_codigo: r?.codigo ?? "XX",
          rubro_nombre: r?.nombre ?? "TAREAS NUEVAS",
          rubro_orden: r?.orden ?? 9999,
          nombre: nueva.nombre.trim(),
          unidad: nueva.unidad.trim().toUpperCase(),
          precio_material: nueva.material ?? 0,
          precio_mano_obra: nueva.manoObra ?? 0,
          ubicacion: nueva.ubicacion,
          cantidad: null,
          orden: 9999,
        },
      ]);
      setNueva({ abierta: false, rubro_id: "", nombre: "", unidad: "", ubicacion: "", material: null, manoObra: null, error: "" });
    });
  };

  // ---------- Cálculos ----------
  const { grupos } = useMemo(() => agrupar(items, vista), [items, vista]);
  const tot = useMemo(() => totales(items, vista, iva), [items, vista, iva]);
  const materiales = useMemo(() => listadoMateriales(items, consumos), [items, consumos]);
  const buscado = claveTexto(busqueda);
  const rubrosVisibles = rubros
    .map((r) => ({ r, tareas: buscado ? r.tareas.filter((t) => claveTexto(`${t.nombre} ${r.nombre}`).includes(buscado)) : r.tareas }))
    .filter((x) => x.tareas.length);
  const sinCantidad = items.filter((i) => !i.cantidad).length;
  const verMat = vista !== "mano_obra";
  const verMo = vista !== "material";
  const listo = !pendiente && !guardando;
  const exportar = (formato: "pdf" | "excel") => `/api/presupuestos/${presupuesto.id}/${formato}?vista=${vista}${presupuesto.tipo === "materiales" ? "&solo=materiales" : ""}`;

  return (
    <div className="space-y-4" data-guardado-automatico>
      <AvisoRecuperado recuperado={auto.recuperado} rescate={auto.rescate} />
      {/* ---------- Encabezado ---------- */}
      <div className="card grid gap-3 md:grid-cols-[2fr_2fr_7rem]">
        <div>
          <label className="label">Título</label>
          <input value={titulo} onChange={(e) => setTitulo(e.target.value)} disabled={!puedeEditar} className="input" placeholder="Sin nombre" />
        </div>
        <div>
          <label className="label">Obra</label>
          <select value={obra} onChange={(e) => setObra(e.target.value)} disabled={!puedeEditar} className="input">
            <option value="">Sin obra</option>
            {presupuesto.obra_nombre && <option value={OBRA_A_MANO}>{presupuesto.obra_nombre}</option>}
            {obras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        </div>
        <div>
          <label className="label">IVA %</label>
          <CampoNumero valor={Math.round(iva * 10000) / 100} onCambio={(n) => setIva((n ?? 0) / 100)} disabled={!puedeEditar} className="input" />
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl border border-slate-300 p-0.5 text-sm">
          {(Object.keys(NOMBRE_VISTA) as Vista[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVista(v)}
              className={`rounded-lg px-3 py-1.5 ${vista === v ? "bg-celeste font-semibold text-fondo" : "text-slate-600 hover:text-slate-900"}`}
            >
              {v === "ambos" ? "Ambos" : v === "material" ? "Materiales" : "Mano de obra"}
            </button>
          ))}
        </div>
        {puedeEditar && (
          <>
            <button type="button" onClick={auto.guardarYa} disabled={guardando || cerrando} title="Guardar ahora y seguir trabajando" className="btn-primary">💾 Guardar</button>
            <button type="button" onClick={cerrar} disabled={cerrando} title="Guardar y salir. Se puede volver a abrir y seguir" className="btn-secondary">{cerrando ? "Cerrando…" : "✕ Cerrar"}</button>
          </>
        )}
        <span role="status" className={`text-sm ${auto.falla ? "text-red-600" : "text-slate-500"}`}>{puedeEditar ? auto.estado : "Solo lectura"}</span>
        <div className="ml-auto flex gap-2">
          {puedeEditar && presupuesto.tipo !== "materiales" && <EnviarPresupuesto id={presupuesto.id} listo={listo && items.length > 0} />}
          <a href={listo ? exportar("pdf") : undefined} target="_blank" className={`btn-secondary ${listo ? "" : "pointer-events-none opacity-50"}`}>⬇ PDF</a>
          <a href={listo ? exportar("excel") : undefined} className={`btn-secondary ${listo ? "" : "pointer-events-none opacity-50"}`}>⬇ Excel</a>
        </div>
      </div>

      <div
        ref={contenedor}
        style={ancho ? ({ "--ancho-panel": `${ancho}px` } as React.CSSProperties) : undefined}
        className={`grid gap-4 lg:gap-0 ${puedeEditar ? "lg:grid-cols-[var(--ancho-panel,22rem)_1.25rem_minmax(0,1fr)] 2xl:grid-cols-[var(--ancho-panel,26rem)_1.25rem_minmax(0,1fr)]" : ""}`}
      >
        {/* ---------- Selector de tareas ---------- */}
        {puedeEditar && (
          <aside className="space-y-2 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:pr-1">
            {/* El buscador queda fijo arriba aunque se desplace la lista (y la página en el celular) */}
            <div className="sticky top-14 z-10 bg-fondo pb-2 lg:top-0">
              <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className="input" placeholder="🔍 Buscar tarea o rubro…" />
            </div>
            {!nueva.abierta ? (
              <button type="button" onClick={() => setNueva((n) => ({ ...n, abierta: true }))} className="btn-secondary w-full justify-start px-3 py-2">
                <span className="text-xs">▶</span> Agregar tarea nueva
              </button>
            ) : (
              <div className="card space-y-2 p-3">
                <button type="button" onClick={() => setNueva((n) => ({ ...n, abierta: false, error: "" }))} className="flex w-full items-center gap-2 text-left text-sm font-semibold">
                  <span className="rotate-90 text-xs">▶</span> Agregar tarea nueva
                </button>
                <p className="text-xs text-slate-500">Se suma a este presupuesto y le llega al administrador para incorporarla a la planilla madre.</p>
                <select value={nueva.rubro_id} onChange={(e) => setNueva((n) => ({ ...n, rubro_id: e.target.value }))} className="input">
                  <option value="">Rubro…</option>
                  {rubros.map((r) => <option key={r.id} value={r.id}>{r.codigo} - {r.nombre}</option>)}
                </select>
                <input value={nueva.nombre} onChange={(e) => setNueva((n) => ({ ...n, nombre: e.target.value }))} className="input" placeholder="Nombre de la tarea" />
                <div className="grid grid-cols-2 gap-2">
                  <input value={nueva.unidad} onChange={(e) => setNueva((n) => ({ ...n, unidad: e.target.value }))} list="unidades-ed" className="input" placeholder="Unidad" />
                  <CampoUbicacion valor={nueva.ubicacion} onCambio={(v) => setNueva((n) => ({ ...n, ubicacion: v }))} sugerencias={() => ubicaciones()} className="input" placeholder="Ubicación" />
                  <CampoNumero valor={nueva.material} onCambio={(v) => setNueva((n) => ({ ...n, material: v }))} className="input" placeholder="$ materiales" aria-label="$ materiales" />
                  <CampoNumero valor={nueva.manoObra} onCambio={(v) => setNueva((n) => ({ ...n, manoObra: v }))} className="input" placeholder="$ mano de obra" aria-label="$ mano de obra" />
                </div>
                <p className="text-xs text-slate-500">Los precios son por unidad; si no los sabés, dejalos vacíos.</p>
                {nueva.error && <p className="text-xs text-red-600">{nueva.error}</p>}
                <div className="flex gap-2">
                  <button type="button" onClick={crearTarea} disabled={creando} className="btn-primary flex-1">{creando ? "Agregando…" : "Agregar"}</button>
                  <button type="button" onClick={() => setNueva((n) => ({ ...n, abierta: false, error: "" }))} className="btn-secondary">Cancelar</button>
                </div>
                <datalist id="unidades-ed">{UNIDADES.map((u) => <option key={u} value={u} />)}</datalist>
              </div>
            )}

            <div className="card space-y-0.5 p-2">
              {!rubros.length && <p className="p-2 text-sm text-slate-500">La planilla madre todavía no tiene tareas.</p>}
              {rubrosVisibles.map(({ r, tareas }) => {
                const abierto = !!buscado || abiertos.has(r.id);
                const n = items.filter((i) => i.rubro_id === r.id).length;
                return (
                  <div key={r.id}>
                    <button
                      type="button"
                      onClick={() => setAbiertos((s) => { const c = new Set(s); if (c.has(r.id)) c.delete(r.id); else c.add(r.id); return c; })}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-semibold hover:bg-slate-100"
                    >
                      <span className={`text-xs transition-transform ${abierto ? "rotate-90" : ""}`}>▶</span>
                      <span className="text-celeste">{r.codigo}</span>
                      <span className="flex-1">{r.nombre}</span>
                      {n > 0 && <span className="rounded-full bg-celeste px-1.5 text-xs text-fondo">{n}</span>}
                    </button>
                    {abierto && (
                      <div className="mb-1 ml-5 space-y-0.5 border-l border-slate-200 pl-2">
                        {tareas.map((t, idx) => (
                          <div key={t.id}>
                            {t.subtitulo && t.subtitulo !== tareas[idx - 1]?.subtitulo && (
                              <p className="mt-1 px-1 text-[0.65rem] font-bold uppercase tracking-wide text-slate-500">{t.subtitulo}</p>
                            )}
                            <div className="flex items-start rounded text-sm text-slate-700 hover:bg-slate-100">
                              <label className="flex flex-1 cursor-pointer items-start gap-2 px-1 py-1">
                                <input type="checkbox" checked={veces.has(t.id)} onChange={() => alternar(r, t)} className="mt-0.5 accent-[#1ab6ce]" />
                                <span>{t.nombre}</span>
                              </label>
                              {veces.has(t.id) && (
                                <button
                                  type="button"
                                  onClick={() => repetirTarea(t)}
                                  title="Cargarla otra vez, en otra ubicación"
                                  aria-label={`Agregar ${t.nombre} en otra ubicación`}
                                  className="shrink-0 whitespace-nowrap px-1 py-1 text-xs text-celeste hover:underline"
                                >
                                  + ubicación{(veces.get(t.id) ?? 0) > 1 && ` (${veces.get(t.id)})`}
                                </button>
                              )}
                              {abrirBase && <EditarBase tipo="tarea" id={t.id} className="shrink-0 px-1 py-1 text-xs text-slate-500">{t.unidad}</EditarBase>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </aside>
        )}
        {puedeEditar && (
          <div
            {...barra}
            role="separator"
            aria-orientation="vertical"
            aria-label="Ancho del listado de tareas"
            tabIndex={0}
            title="Arrastrá para achicar o agrandar el listado (doble clic: ancho original)"
            className="group/barra sticky top-20 hidden h-[calc(100vh-6rem)] cursor-col-resize touch-none select-none items-center justify-center outline-none lg:flex"
          >
            <span className="h-full w-0.5 rounded bg-slate-200 group-hover/barra:bg-celeste group-focus-visible/barra:bg-celeste group-active/barra:bg-celeste" />
            <span className="absolute h-10 w-1.5 rounded-full bg-slate-400 group-hover/barra:bg-celeste" />
          </div>
        )}

        {/* ---------- Presupuesto ---------- */}
        <section className="min-w-0 space-y-3">
          <div className="flex gap-1 border-b border-slate-200 text-sm">
            {(["presupuesto", "materiales"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPestana(p)}
                className={`border-b-2 px-3 py-2 ${pestana === p ? "border-celeste font-semibold" : "border-transparent text-slate-500"}`}
              >
                {p === "presupuesto" ? `Presupuesto (${items.length})` : `Listado de materiales (${materiales.length})`}
              </button>
            ))}
          </div>

          {pestana === "presupuesto" && (
            <>
              {!items.length && (
                <p className="card text-sm text-slate-500">
                  Elegí tareas en la lista de la izquierda: aparecen acá con su rubro, unidad y precios. Solo tenés que cargar las cantidades. Si una tarea va en más de un lugar, tocá «+ otra ubicación».
                </p>
              )}
              {grupos.map((g) => (
                <div key={g.clave} className="card overflow-x-auto p-0">
                  <div className="flex items-center gap-3 bg-slate-100 px-4 py-2">
                    <span className="font-semibold text-celeste">{g.codigo}</span>
                    <span className="flex-1 font-semibold">{g.nombre}</span>
                    <span className="text-xs text-slate-500">{pct(g.incidencia)}</span>
                    <span className="font-semibold">{pesos(g.subtotal)}</span>
                  </div>
                  <table className="w-full min-w-[46rem] text-sm">
                    <thead>
                      <tr className="text-left text-[0.65rem] uppercase tracking-wide text-slate-500">
                        <th className="px-3 py-1.5">Ítem</th>
                        <th className="px-2 py-1.5">Ubicación</th>
                        <th className="px-2 py-1.5">Tarea</th>
                        <th className="px-2 py-1.5">Unid.</th>
                        <th className="w-24 px-2 py-1.5 text-right">Cantidad</th>
                        {verMat && <th className="px-2 py-1.5 text-right">P.U. mat. s/IVA</th>}
                        {verMo && <th className="px-2 py-1.5 text-right">P.U. M.O. s/IVA</th>}
                        <th className="px-2 py-1.5 text-right">Total s/IVA</th>
                        <th className="w-16" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {g.items.map((it) => (
                        <tr key={it.key} className={repetida(it) ? "bg-amber-50" : ""}>
                          <td className="px-3 py-1.5 text-xs text-slate-500">{it.codigo}</td>
                          <td className="px-2 py-1.5">
                            <CampoUbicacion
                              valor={it.ubicacion ?? ""}
                              onCambio={(ubicacion) => cambiar(it.key, { ubicacion })}
                              sugerencias={() => ubicaciones(it.key)}
                              disabled={!puedeEditar}
                              className="input w-28 px-2 py-1.5"
                              placeholder="—"
                            />
                            {puedeEditar && (
                              <button type="button" onClick={() => otraUbicacion(it)} title="Repetir la tarea en otra ubicación" aria-label={`Agregar ${it.nombre} en otra ubicación`} className="mt-1 block whitespace-nowrap text-xs text-celeste hover:underline">
                                + otra ubicación
                              </button>
                            )}
                          </td>
                          <td className="px-2 py-1.5">
                            {puedeEditar ? (
                              <button type="button" onClick={() => setEditando(it.key)} title="Modificar texto y costos" className="group/tarea text-left hover:text-celeste">
                                {it.nombre} <span className="text-xs text-slate-400 group-hover/tarea:text-celeste">✎</span>
                              </button>
                            ) : (
                              it.nombre
                            )}
                            {it.tarea_nueva_id && (
                              <span className="ml-1 rounded bg-amber-100 px-1 text-[0.65rem] text-amber-700">{it.tarea_id ? "modificada" : "nueva"}</span>
                            )}
                            {repetida(it) && <p className="text-xs text-amber-700">Repetida en la misma ubicación</p>}
                          </td>
                          <td className="px-2 py-1.5 text-slate-500">
                            {/* El administrador elige si la cambia solo en este presupuesto o también en la planilla madre */}
                            {puedeEditar && esAdmin ? (
                              <select
                                value={it.unidad}
                                onChange={(e) => cambiarRubroUnidad(it, e.target.value)}
                                aria-label={`Unidad de ${it.nombre}`}
                                title="Cambiar la unidad"
                                className="input w-20 px-2 py-1.5"
                              >
                                {[...new Set([it.unidad, ...UNIDADES])].map((u) => <option key={u} value={u}>{u}</option>)}
                              </select>
                            ) : (
                              it.unidad
                            )}
                          </td>
                          <td className="px-2 py-1.5">
                            <CampoNumero valor={it.cantidad} onCambio={(n) => cambiar(it.key, { cantidad: n })} disabled={!puedeEditar} />
                          </td>
                          {verMat && <td className="px-2 py-1.5 text-right text-slate-600">{pesos(it.precio_material)}</td>}
                          {verMo && <td className="px-2 py-1.5 text-right text-slate-600">{pesos(it.precio_mano_obra)}</td>}
                          <td className="px-2 py-1.5 text-right font-medium" title={`P.U. ${pesos(precioUnitario(it, vista))}`}>{pesos(totalItem(it, vista))}</td>
                          <td className="px-2 py-1.5 text-right">
                            {!puedeEditar && it.tarea_id && !it.tarea_nueva_id && <BotonSugerir tipo="tarea" id={it.tarea_id} />}
                            {puedeEditar && (
                              <span className="flex justify-end gap-1">
                                {esAdmin && abrirBase && it.tarea_id && !it.tarea_nueva_id && (
                                  <button type="button" onClick={() => cambiarRubroUnidad(it)} title="Cambiar rubro o unidad" aria-label={`Cambiar rubro o unidad de ${it.nombre}`} className="text-slate-500 hover:text-celeste">⇄</button>
                                )}
                                {it.tarea_id && !it.tarea_nueva_id && <BotonSugerir tipo="tarea" id={it.tarea_id} />}
                                <button type="button" onClick={() => quitar(it.key)} title="Quitar" className="text-slate-500 hover:text-red-600">✕</button>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}

              {items.length > 0 && (
                <div className="card ml-auto max-w-md space-y-1 text-sm">
                  {vista === "ambos" && (
                    <>
                      <p className="flex justify-between text-slate-500"><span>Materiales (sin IVA)</span><span>{pesos(tot.material)}</span></p>
                      <p className="flex justify-between text-slate-500"><span>Mano de obra (sin IVA)</span><span>{pesos(tot.manoObra)}</span></p>
                    </>
                  )}
                  <p className="flex justify-between font-semibold"><span>Subtotal sin IVA {vista !== "ambos" && `(${NOMBRE_VISTA[vista].toLowerCase()})`}</span><span>{pesos(tot.neto)}</span></p>
                  <p className="flex justify-between"><span>IVA {pct(iva)}</span><span>{pesos(tot.iva)}</span></p>
                  <p className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold text-celeste"><span>Total con IVA</span><span>{pesos(tot.total)}</span></p>
                  {sinCantidad > 0 && <p className="text-xs text-amber-600">{sinCantidad} tareas todavía sin cantidad.</p>}
                </div>
              )}

              <div className="card">
                <label className="label">Notas del presupuesto</label>
                <textarea value={notas} onChange={(e) => setNotas(e.target.value)} disabled={!puedeEditar} className="input min-h-20" placeholder="Condiciones, plazos, aclaraciones…" />
              </div>
            </>
          )}

          {pestana === "materiales" && materiales.length > 0 && (
            <PedirMateriales enlace={enlacePedido(pedido, titulo, items, consumos)} listado={textoMateriales(materiales)} aviso={pedido.aviso} />
          )}
          {pestana === "materiales" && (
            <div className="card overflow-x-auto p-0">
              {!materiales.length ? (
                <p className="p-5 text-sm text-slate-500">
                  Se arma solo con las cantidades de las tareas que tienen materiales cargados (y las de &quot;Provisión de…&quot;).
                </p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs uppercase text-slate-500">
                      <th className="px-4 py-2">Material</th>
                      <th className="px-3 py-2">Unidad</th>
                      <th className="px-3 py-2 text-right">Cantidad calculada</th>
                      <th className="px-3 py-2 text-right">A comprar</th>
                      <th className="px-3 py-2 text-right">P. unit. sin IVA</th>
                      <th className="px-4 py-2 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {materiales.map((m) => (
                      <tr key={`${m.material}|${m.unidad}`}>
                        <td className="px-4 py-2">{m.material}</td>
                        <td className="px-3 py-2 text-slate-500">{m.material_id ? <EditarBase tipo="material" id={m.material_id}>{m.unidad}</EditarBase> : m.unidad}</td>
                        <td className="px-3 py-2 text-right text-slate-500">{m.calculada.toLocaleString("es-AR", { maximumFractionDigits: 3 })}</td>
                        <td className="px-3 py-2 text-right font-semibold">{m.comprar.toLocaleString("es-AR", { maximumFractionDigits: 2 })}</td>
                        <td className="px-3 py-2 text-right text-slate-500">{m.precio == null ? <span className="text-amber-600">sin precio</span> : pesos(m.precio)}{m.material_id && <BotonSugerir tipo="material" id={m.material_id} className="ml-2 text-slate-500 hover:text-celeste" />}</td>
                        <td className="px-4 py-2 text-right">{m.subtotal == null ? "—" : pesos(m.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-300 font-semibold">
                      <td className="px-4 py-2" colSpan={5}>
                        Costo estimado de materiales (sin IVA)
                        {costoMateriales(materiales).sinPrecio > 0 && (
                          <span className="ml-2 text-xs font-normal text-amber-600">{costoMateriales(materiales).sinPrecio} sin precio en el preciario</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-right text-celeste">{pesos(costoMateriales(materiales).total)}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          )}
        </section>
      </div>

      {enEdicion && (
        <EditarTarea
          key={enEdicion.key}
          item={enEdicion}
          rubros={rubros}
          enOtrasUbicaciones={items.some((x) => x.key !== enEdicion.key && x.tarea_id === enEdicion.tarea_id && x.nombre === enEdicion.nombre)}
          onGuardar={(d) => modificarTarea(enEdicion, d)}
          onCerrar={() => setEditando(null)}
        />
      )}
    </div>
  );
}
