"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import {
  asignarObra,
  enviarComparativaAClickUp,
  finalizarComparativa,
  guardarComparativa,
  reabrirComparativa,
  type DatosComparativa,
} from "@/app/comparativas/acciones";
import {
  COSTO_FINAL,
  condicionesQueFaltan,
  FILAS_CONDICIONES,
  generalesDe,
  masBaratos,
  nombreEnClickUp,
  nombreProveedor,
  numeroAnticipo,
  OBLIGATORIAS,
  observacionesParaEditar,
  porcentaje,
  precioTotal,
  proveedorNuevo,
  textoQueFalta,
  textoTotalConIva,
  totalesDe,
  type Proveedor,
  type TareaComparada,
} from "@/lib/comparativas/calculo";
import type { ComparativaDB } from "@/lib/comparativas/datos";
import { buscadorPrecios, type MaterialConPrecio, type PrecioMemoria, type SugerenciaPrecio, type TareaConPrecio } from "@/lib/comparativas/sugerencias";
import { buscadorProveedores, type ProveedorConRubro, type DatosContratistas } from "@/lib/directorio";
import { leerNumero } from "@/lib/presupuestos/busqueda";
import { pesos } from "@/lib/presupuestos/formato";
import { claveUnidad, opcionParecida } from "@/lib/presupuestos/parecidas";
import { CampoNumero } from "@/components/presupuestos/Campos";
import { BotonSugerir } from "@/components/presupuestos/SugerirPrecio";
import { Ventana } from "@/components/presupuestos/Ventana";
import { AccionesArchivo } from "./AccionesArchivo";
import { CampoProveedor } from "./CampoProveedor";
import { AnchosColumnas, BotonCondiciones, BotonUnitario, BotonUnitarios, EncabezadoPrecios, ZoomTabla } from "./ColumnasPrecio";
import { useColumnas } from "./useColumnas";
import { EnviarClickUp } from "./EnviarClickUp";
import { CampoTarea, OpcionesPrecio } from "./CampoTarea";
import { Resultado } from "./Resultado";
import { RevisarTareas } from "./RevisarTareas";

interface Props {
  comparativa: ComparativaDB;
  tareasIniciales: TareaComparada[];
  madre: TareaConPrecio[];
  materiales: MaterialConPrecio[];
  memoria: PrecioMemoria[];
  rubros: string[];
  subobras: string[];
  /** Opciones del desplegable de contratistas de ClickUp. */
  contratistas: string[];
  /** Obras a las que se puede asignar la comparativa. */
  obras: { id: string; nombre: string }[];
  /** Si las comparativas se guardan en Google Drive. */
  drive: boolean;
}

type Mensaje = { ok: boolean; mensaje: string; avisos: string[] };

/** Unidades para elegir. Una tarea que ya tenía otra (de la lista madre o pegada) la conserva. */
const UNIDADES = ["ML", "M2", "M3", "U"];

type General = "rubro" | "subobra";

const tareaVacia = (generales: Pick<TareaComparada, General>): TareaComparada => ({
  id: crypto.randomUUID(), nombre: "", nombre_original: null, unidad: "", cantidad: null,
  rubro: generales.rubro, subobra: generales.subobra,
  precios: {}, origen_licen: null, tarea_id: null, material_id: null,
});

const CELDA = "input px-2.5 py-2";
const BORDE = "border-l-2 border-slate-400/70";
/** Ancho de unidad, cantidad y el botón de quitar. */
const FIJAS = [80, 92, 28];

export function EditorComparativa({ comparativa: c, tareasIniciales, madre, materiales, memoria, rubros, subobras, drive, contratistas, obras }: Props) {
  const [nombre, setNombre] = useState(c.nombre);
  const [fecha, setFecha] = useState(c.fecha);
  const [proveedores, setProveedores] = useState<Proveedor[]>(c.proveedores);
  const [ganador, setGanador] = useState(c.ganador_id);
  const [observaciones, setObservaciones] = useState(() => observacionesParaEditar(c));
  const [tareas, setTareas] = useState<TareaComparada[]>(() => {
    // Si las tareas que tienen rubro (o subobra) tienen el mismo, es el de toda la comparativa
    const unico = (campo: General) => { const g = generalesDe(tareasIniciales, campo); return g.length === 1 ? g[0] : null; };
    const [rubro, subobra] = [unico("rubro"), unico("subobra")];
    return tareasIniciales.map((t) => ({ ...t, rubro: rubro ?? t.rubro, subobra: subobra ?? t.subobra }));
  });
  // Rubro y subobra son de toda la comparativa, pero se guardan en cada tarea, que es donde los usan ClickUp y la
  // memoria de precios. Si se cargaron distintos por tarea, quedan así hasta que se elija uno.
  const varios = { rubro: generalesDe(tareas, "rubro"), subobra: generalesDe(tareas, "subobra") };
  const general = { rubro: varios.rubro[0] ?? "", subobra: varios.subobra[0] ?? "" };
  const cambiarGeneral = (campo: General, valor: string) =>
    setTareas((xs) => (xs.length ? xs : [tareaVacia(general)]).map((t) => ({ ...t, [campo]: valor })));
  const [mensaje, setMensaje] = useState<Mensaje | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [revisando, setRevisando] = useState(false);
  const [buscandoPrecio, setBuscandoPrecio] = useState<string | null>(null);
  const [{ directorio, guardado: deContratistas }, setProveedoresConocidos] = useState<{ directorio: ProveedorConRubro[]; guardado: DatosContratistas }>({ directorio: [], guardado: { vinculos: {}, asignados: {} } });
  const [guardando, iniciarGuardado] = useTransition();
  const [ocupado, iniciarAccion] = useTransition();
  /** Se intentó finalizar con condiciones sin completar: se marcan en rojo. */
  const [exigir, setExigir] = useState(false);
  /** Filas de IVA a tiempo para inicio: arrancan contraídas. */
  const [verCondiciones, setVerCondiciones] = useState(false);
  const cerrada = c.estado === "finalizada";
  const bloqueada = cerrada || ocupado;

  useEffect(() => {
    if (cerrada) return;
    const corte = new AbortController();
    fetch("/api/proveedores/rubros", { signal: corte.signal }).then((r) => (r.ok ? r.json() : null)).then((r) => r && setProveedoresConocidos(r), () => {});
    return () => corte.abort();
  }, [cerrada]);

  // ---------- Guardado automático ----------
  const datos = useMemo<DatosComparativa>(
    () => ({ nombre, fecha, proveedores, ganador_id: ganador, observaciones, tareas }),
    [nombre, fecha, proveedores, ganador, observaciones, tareas],
  );
  const foto = useMemo(() => JSON.stringify(datos), [datos]);
  const [guardado, setGuardado] = useState<{ foto: string; hora: string | null; error: string | null }>(() => ({ foto, hora: null, error: null }));
  const pendiente = !cerrada && foto !== guardado.foto;

  const guardar = async () => {
    const r = await guardarComparativa(c.id, datos).catch(() => ({ ok: false, mensaje: "sin conexión", guardado: undefined }));
    setGuardado((g) =>
      r.ok
        ? { foto, hora: new Date(r.guardado!).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }), error: null }
        : { ...g, error: `No se pudo guardar: ${r.mensaje}` },
    );
    return r.ok;
  };
  useEffect(() => {
    if (!pendiente || ocupado) return;
    const t = setTimeout(() => iniciarGuardado(async () => void (await guardar())), 1000);
    return () => clearTimeout(t);
    // guardar usa los datos de esta misma foto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendiente, foto, ocupado]);
  useEffect(() => {
    if (!pendiente) return;
    const aviso = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [pendiente]);

  // ---------- Tareas ----------
  const licen = proveedores.find((p) => p.licen);
  const cambiar = (id: string, cambio: Partial<TareaComparada>) => setTareas((xs) => xs.map((t) => (t.id === id ? { ...t, ...cambio } : t)));
  const cambiarPrecio = (id: string, proveedor: string, precio: number | null) =>
    setTareas((xs) =>
      xs.map((t) => (t.id === id ? { ...t, precios: { ...t.precios, [proveedor]: precio }, ...(proveedor === licen?.id ? { origen_licen: null } : {}) } : t)),
    );
  const pegar = (id: string, filas: string[][]) =>
    setTareas((xs) => {
      const i = xs.findIndex((t) => t.id === id);
      const nuevas = filas.map(([texto, unidad, cantidad], n): TareaComparada => {
        const num = cantidad ? leerNumero(cantidad) : null;
        return { ...(n === 0 ? xs[i] : tareaVacia(general)), nombre: texto, unidad: (unidad || (n === 0 ? xs[i].unidad : "")).toUpperCase(), cantidad: num != null && Number.isFinite(num) ? num : n === 0 ? xs[i].cantidad : null };
      });
      return [...xs.slice(0, i), ...nuevas, ...xs.slice(i + 1)];
    });
  const agregar = () => {
    const nueva = tareaVacia(general);
    setTareas((xs) => [...xs, nueva]);
    requestAnimationFrame(() => document.getElementById(`tarea-${nueva.id}`)?.focus());
  };

  // ---------- Precios Licen ----------
  const buscar = useMemo(() => buscadorPrecios(madre, materiales, memoria, c.obra_id), [madre, materiales, memoria, c.obra_id]);
  const conPrecioLicen = (t: TareaComparada, s: Pick<SugerenciaPrecio, "precio" | "origen">) =>
    // Si a la tarea le falta el precio, se respeta el que se haya escrito a mano
    licen && !(s.precio == null && t.precios[licen.id] && !t.origen_licen) ? { precios: { ...t.precios, [licen.id]: s.precio }, origen_licen: s.origen } : {};
  /** Al elegir mientras se escribe, la sugerencia completa toda la tarea. */
  const usarSugerencia = (t: TareaComparada, s: SugerenciaPrecio) => {
    cambiar(t.id, {
      nombre: s.nombre, nombre_original: null, unidad: s.unidad || t.unidad,
      tarea_id: s.tarea_id, material_id: s.material_id, ...conPrecioLicen(t, s),
    });
    completarRubro(s.rubro);
  };
  /** Si la comparativa todavía no tiene rubro, toma el de la primera tarea reconocida. */
  const completarRubro = (rubro: string | null | undefined) => {
    const r = !general.rubro && rubro ? opcionParecida(rubro, rubros) : null;
    if (r) cambiarGeneral("rubro", r);
  };
  const enBusqueda = tareas.find((t) => t.id === buscandoPrecio);
  const misma = (t: TareaComparada, unidad: string) => !t.unidad || !unidad || claveUnidad(t.unidad) === claveUnidad(unidad);

  // ---------- Proveedores ----------
  const cambiarProveedor = (id: string, cambio: Partial<Proveedor>) => setProveedores((ps) => ps.map((p) => (p.id === id ? { ...p, ...cambio } : p)));
  const [columnas, medir] = useColumnas(proveedores.map((p) => p.id), FIJAS.reduce((a, b) => a + b));
  const idUnitario = (tarea: string, proveedor: string) => `unitario-${tarea}-${proveedor}`;
  const cargarUnitario = (tarea: string, proveedor: string) => {
    flushSync(() => columnas.mostrar(proveedor));
    document.getElementById(idUnitario(tarea, proveedor))?.focus();
  };
  const agregarProveedor = () => {
    const nuevo = proveedorNuevo(crypto.randomUUID());
    setProveedores((ps) => [...ps.filter((p) => !p.licen), nuevo, ...ps.filter((p) => p.licen)]);
    columnas.mostrar(nuevo.id);
  };
  const quitarProveedor = (p: Proveedor, i: number) => {
    if (tareas.some((t) => t.precios[p.id]) && !confirm(`¿Quitar a ${nombreProveedor(p, i)} con todos sus precios?`)) return;
    setProveedores((ps) => ps.filter((x) => x.id !== p.id));
    if (ganador === p.id) setGanador(null);
  };
  const conocidos = useMemo(() => {
    const nombres = new Map<string, string>();
    for (const n of [...directorio.map((d) => d.nombre), ...memoria.map((m) => m.proveedor ?? "")]) if (n.trim() && !nombres.has(n.trim().toLowerCase())) nombres.set(n.trim().toLowerCase(), n.trim());
    return [...nombres.values()].sort((a, b) => a.localeCompare(b, "es"));
  }, [directorio, memoria]);
  const buscarProveedor = useMemo(() => buscadorProveedores(contratistas, directorio, deContratistas, conocidos), [contratistas, directorio, deContratistas, conocidos]);

  // ---------- Cálculos ----------
  const faltan = exigir ? condicionesQueFaltan(proveedores, tareas) : [];
  const sinCompletar = (id: string, clave: string) => faltan.some((x) => x.id === id && x.filas.some((f) => f.clave === clave));
  const totales = useMemo(() => new Map(proveedores.map((p) => [p.id, totalesDe(tareas, p)])), [proveedores, tareas]);
  // El total más bajo solo se marca entre quienes cotizaron todo
  const totalBarato = masBaratos(proveedores, (p) => (totales.get(p.id)!.faltan ? null : totales.get(p.id)!.total));
  const escritas = tareas.filter((t) => t.nombre.trim());
  const pGanador = proveedores.find((p) => p.id === ganador);
  const nombreGanador = pGanador && nombreProveedor(pGanador, proveedores.indexOf(pGanador));

  // ---------- Acciones ----------
  const accion = (f: () => Promise<Mensaje>) => {
    setMensaje(null);
    iniciarAccion(async () => {
      const r = await f().catch(() => ({ ok: false, mensaje: "No hubo respuesta. Recargá la página para ver cómo quedó.", avisos: [] }));
      setMensaje(r);
    });
  };
  const finalizar = () => {
    const [primero] = condicionesQueFaltan(proveedores, tareas);
    if (primero) {
      // Los campos tienen que estar a la vista antes de llevar el cursor al primero que falta
      flushSync(() => {
        setExigir(true);
        setVerCondiciones(true);
      });
      setMensaje({ ok: false, mensaje: textoQueFalta(condicionesQueFaltan(proveedores, tareas)), avisos: [] });
      document.getElementById(`${primero.filas[0].clave}-${primero.id}`)?.focus();
      return;
    }
    if (!confirm(`¿Finalizar la comparativa con ${nombreGanador} como ganador?`)) return;
    accion(async () => ((await guardar()) ? finalizarComparativa(c.id) : { ok: false, mensaje: "No se pudo guardar la comparativa, así que no se finalizó.", avisos: [] }));
  };
  const cambiarObra = (obra: string) => accion(async () => ({ ...(await asignarObra(c.id, obra)), avisos: [] }));
  /** La obra se puede poner o cambiar hasta que la comparativa se envía a ClickUp. */
  const selectorObra = (id: string) => (
    <select id={id} value={c.obra_id ?? ""} onChange={(e) => cambiarObra(e.target.value)} disabled={ocupado || !!c.clickup_task_id} className="input">
      {!c.obra_id && <option value="" disabled>Sin obra</option>}
      {c.obra_id && !obras.some((o) => o.id === c.obra_id) && <option value={c.obra_id}>{c.obras?.nombre ?? "Obra"}</option>}
      {obras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
    </select>
  );
  const estado = cerrada
    ? "Finalizada"
    : guardando
      ? "Guardando…"
      : guardado.error && pendiente
        ? guardado.error
        : pendiente
          ? "Cambios sin guardar…"
          : guardado.hora ? `Guardado ${guardado.hora}` : "Guardado";
  const FIJA = "sticky left-0 z-10 bg-panel";

  return (
    <div className="space-y-4" data-guardado-automatico>
      <div className="card grid gap-3 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1.2fr_1.2fr_10rem]">
        <div>
          <label className="label" htmlFor="c-nombre">Comparativa</label>
          <input id="c-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} disabled={bloqueada} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="c-obra">Obra</label>
          {selectorObra("c-obra")}
        </div>
        {([["rubro", rubros, "Rubro"], ["subobra", subobras, "SubObra"]] as const).map(([campo, lista, texto]) => (
          <div key={campo}>
            <label className="label" htmlFor={`c-${campo}`}>{texto}</label>
            <select id={`c-${campo}`} value={varios[campo].length > 1 ? "varios" : general[campo]} onChange={(e) => cambiarGeneral(campo, e.target.value)} disabled={bloqueada} className="input">
              {varios[campo].length > 1 && <option value="varios" disabled>Varios: {varios[campo].join(", ")}</option>}
              <option value="">—</option>
              {[...new Set([...varios[campo], ...lista])].map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          </div>
        ))}
        <div>
          <label className="label" htmlFor="c-fecha">Fecha</label>
          <input id="c-fecha" type="date" value={fecha} onChange={(e) => e.target.value && setFecha(e.target.value)} disabled={bloqueada} className="input" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <span className={`text-sm ${guardado.error && pendiente ? "text-red-600" : cerrada ? "text-emerald-700" : "text-slate-500"}`}>{estado}</span>
        {!cerrada && <button type="button" onClick={() => setRevisando(true)} disabled={bloqueada || !escritas.length} className="btn-secondary">✨ Mejorar redacción y buscar coincidencias</button>}
        {!cerrada && <button type="button" onClick={agregarProveedor} disabled={bloqueada} className="btn-secondary">+ Agregar proveedor</button>}
        <BotonUnitarios columnas={columnas} />
        <div className="ml-auto"><AccionesArchivo id={c.id} drive={drive} bloqueado={pendiente || guardando || ocupado} /></div>
      </div>

      <ZoomTabla columnas={columnas} />
      <div ref={medir} className="card overflow-x-auto p-0">
        <table className="w-full table-fixed text-sm" style={{ zoom: columnas.zoom }}>
          <AnchosColumnas columnas={columnas} fijas={FIJAS} proveedores={proveedores.map((p) => p.id)} />
          <thead>
            <tr className="bg-slate-100 align-top">
              <th className={`${FIJA} bg-slate-100`} />
              <th colSpan={3} />
              {proveedores.map((p, i) => (
                <th key={p.id} colSpan={columnas.columnas(p.id)} className={`${BORDE} p-2 ${p.id === ganador ? "bg-emerald-100" : ""}`}>
                  {p.licen ? (
                    <span className="block py-1.5 text-celeste">{p.nombre}</span>
                  ) : (
                    <span className="flex items-center gap-1">
                      <CampoProveedor valor={p.nombre} onCambio={(nombre) => cambiarProveedor(p.id, { nombre })} contratistas={contratistas} buscar={(texto) => buscarProveedor(texto, general.rubro)} posicion={i + 1} disabled={bloqueada} className={`${CELDA} px-2 font-semibold`} />
                      {!bloqueada && <button type="button" onClick={() => quitarProveedor(p, i)} title="Quitar proveedor" aria-label={`Quitar proveedor ${i + 1}`} className="px-0.5 text-slate-500 hover:text-red-600">✕</button>}
                    </span>
                  )}
                </th>
              ))}
            </tr>
            <tr className="bg-slate-100">
              <th className={`${FIJA} bg-slate-100`} />
              <th colSpan={3} />
              {proveedores.map((p, i) => <th key={p.id} colSpan={columnas.columnas(p.id)} className={`${BORDE} px-2 pb-2 ${p.id === ganador ? "bg-emerald-100" : ""}`}><BotonUnitario columnas={columnas} id={p.id} nombre={nombreProveedor(p, i)} /></th>)}
            </tr>
            <tr className="text-left align-bottom text-[0.65rem] uppercase tracking-wide text-slate-500">
              <th className={`${FIJA} px-3 py-2`}>Tareas</th>
              <th className="px-1 py-2">U</th>
              <th className="px-1 py-2 text-right">Cantidad</th>
              <th />
              {proveedores.map((p) => <EncabezadoPrecios key={p.id} columnas={columnas} id={p.id} />)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {tareas.map((t) => {
              const baratos = masBaratos(proveedores, (p) => t.precios[p.id]);
              return (
                <tr key={t.id} className="align-top">
                  <td className={`${FIJA} px-3 py-3`}>
                    <CampoTarea
                      id={`tarea-${t.id}`}
                      valor={t.nombre}
                      disabled={bloqueada}
                      buscar={(texto) => buscar(texto, t.rubro || null)}
                      // Otro texto es otra tarea: deja de estar vinculada con la lista madre o el preciario
                      onCambio={(texto) => cambiar(t.id, { nombre: texto, nombre_original: null, tarea_id: null, material_id: null })}
                      onElegir={(s) => usarSugerencia(t, s)}
                      onPegar={(filas) => pegar(t.id, filas)}
                    />
                  </td>
                  <td className="px-1 py-3"><select value={t.unidad} onChange={(e) => cambiar(t.id, { unidad: e.target.value })} disabled={bloqueada} className={`${CELDA} px-2`} aria-label="Unidad"><option value="">—</option>{(!t.unidad || UNIDADES.includes(t.unidad) ? UNIDADES : [t.unidad, ...UNIDADES]).map((u) => <option key={u} value={u}>{u}</option>)}</select></td>
                  <td className="px-1 py-3"><CampoNumero valor={t.cantidad} onCambio={(cantidad) => cambiar(t.id, { cantidad })} disabled={bloqueada} className={`${CELDA} text-right`} aria-label="Cantidad" /></td>
                  <td className="px-1 py-5">{!bloqueada && <button type="button" onClick={() => setTareas((xs) => xs.filter((x) => x.id !== t.id))} title="Quitar tarea" aria-label="Quitar tarea" className="text-slate-500 hover:text-red-600">✕</button>}</td>
                  {proveedores.map((p, i) => {
                    const precio = t.precios[p.id];
                    const color = baratos.has(p.id) ? "text-emerald-700" : "";
                    const total = precio ? pesos(precioTotal(t, p.id)) : "—";
                    const referencia = p.licen && t.nombre.trim() && (
                      <span className="mt-1 block text-right text-[0.65rem] leading-tight text-slate-500">
                        {t.origen_licen && <span className={`block ${precio ? "" : "text-amber-700"}`}>{t.origen_licen}</span>}
                        {!bloqueada && <button type="button" onClick={() => setBuscandoPrecio(t.id)} title="Buscar un precio de referencia" className="block w-full py-0.5 text-right hover:text-celeste">💡 Buscar precio</button>}
                        {t.tarea_id ? <BotonSugerir tipo="tarea" id={t.tarea_id}>Sugerir precio</BotonSugerir> : t.material_id ? <BotonSugerir tipo="material" id={t.material_id}>Sugerir precio</BotonSugerir> : <BotonSugerir texto={t.nombre}>Sugerir precio</BotonSugerir>}
                      </span>
                    );
                    if (!columnas.abierto(p.id))
                      return (
                        <td key={p.id} className={`${BORDE} px-3 py-3 text-right`}>
                          {bloqueada ? (
                            <span className={`block whitespace-nowrap py-2 ${color}`}>{total}</span>
                          ) : (
                            <button type="button" onClick={() => cargarUnitario(t.id, p.id)} title={precio ? `Unitario: ${pesos(precio)}. Tocá para cambiarlo` : "Cargar el precio unitario"} className={`w-full whitespace-nowrap py-2 text-right hover:text-celeste ${precio ? color : "text-slate-500"}`}>
                              {precio ? total : "+ Cargar"}
                            </button>
                          )}
                          {referencia}
                        </td>
                      );
                    return [
                      <td key={`${p.id}u`} className={`${BORDE} py-3 pl-2 pr-1`}>
                        <CampoNumero id={idUnitario(t.id, p.id)} valor={precio ?? null} formato={pesos} onCambio={(n) => cambiarPrecio(t.id, p.id, n)} disabled={bloqueada} placeholder="—" aria-label={`Precio unitario de ${nombreProveedor(p, i)}`} className={`${CELDA} px-2 text-right ${color}`} />
                        {referencia}
                      </td>,
                      <td key={`${p.id}t`} className="whitespace-nowrap border-l border-slate-300 px-3 py-5 text-right">{total}</td>,
                    ];
                  })}
                </tr>
              );
            })}
            {!bloqueada && (
              <tr>
                <td className={`${FIJA} p-2`}><button type="button" onClick={agregar} className="btn-secondary px-3 py-1.5">+ Agregar tarea</button></td>
                <td colSpan={3} />
                {proveedores.map((p) => <td key={p.id} colSpan={columnas.columnas(p.id)} className={BORDE} />)}
              </tr>
            )}
          </tbody>
          <tbody className="divide-y divide-slate-200 border-t-2 border-slate-300">
            <tr>
              <td className={FIJA}><BotonCondiciones abiertas={verCondiciones} onCambio={setVerCondiciones} /></td>
              <td colSpan={3} />
              {proveedores.map((p) => <td key={p.id} colSpan={columnas.columnas(p.id)} className={BORDE} />)}
            </tr>
            {verCondiciones && <tr>
              <td className={`${FIJA} px-3`}>IVA</td>
              <td colSpan={3} />
              {proveedores.map((p) => (
                <td key={p.id} colSpan={columnas.columnas(p.id)} className={`${BORDE} px-2 py-1`}>
                  <CampoNumero valor={Math.round(p.iva * 10000) / 100} formato={porcentaje} onCambio={(n) => cambiarProveedor(p.id, { iva: (n ?? 0) / 100 })} disabled={bloqueada} className={`${CELDA} text-right`} aria-label="IVA" />
                </td>
              ))}
            </tr>}
            {verCondiciones && FILAS_CONDICIONES.map((f) => (
              <tr key={f.clave}>
                <td className={`${FIJA} px-3`}>{f.texto}{OBLIGATORIAS.has(f.clave) && <span title="Obligatorio para finalizar" className="text-coral"> *</span>}</td>
                <td colSpan={3} />
                {proveedores.map((p) => (
                  <td key={p.id} colSpan={columnas.columnas(p.id)} className={`${BORDE} px-2 py-1`}>
                    {f.clave === "anticipo" ? (
                      // Lo que se escribió como texto cuando era un campo libre se sigue viendo hasta que se cargue un número
                      <CampoNumero valor={numeroAnticipo(p.anticipo)} formato={porcentaje} onCambio={(n) => cambiarProveedor(p.id, { anticipo: n == null ? "" : String(n) })} placeholder={p.anticipo} disabled={bloqueada} className={`${CELDA} text-right`} aria-label={f.texto} />
                    ) : (
                      <input id={`${f.clave}-${p.id}`} value={p[f.clave]} onChange={(e) => cambiarProveedor(p.id, { [f.clave]: e.target.value })} disabled={bloqueada} aria-invalid={sinCompletar(p.id, f.clave)} className={`${CELDA} text-right ${sinCompletar(p.id, f.clave) ? "border-red-600" : ""}`} aria-label={f.texto} />
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {([["TOTAL SIN IMPUESTOS", "neto"], [textoTotalConIva(proveedores), "total"]] as const).map(([texto, clave]) => (
              <tr key={clave} className="bg-slate-100 font-semibold">
                <td className={`${FIJA} bg-slate-100 px-3 py-2`}>{texto}</td>
                <td colSpan={3} />
                {proveedores.map((p) => {
                  const tot = totales.get(p.id)!;
                  return (
                    <td key={p.id} colSpan={columnas.columnas(p.id)} className={`${BORDE} whitespace-nowrap px-3 text-right ${p.id === ganador ? "bg-emerald-100 text-emerald-800" : totalBarato.has(p.id) ? "text-emerald-700" : ""}`}>
                      {pesos(tot[clave])}
                      {clave === "total" && tot.neto > 0 && tot.faltan > 0 && <span className="block text-xs font-normal text-amber-700">Falta el precio de {tot.faltan} {tot.faltan === 1 ? "tarea" : "tareas"}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <td className={`${FIJA} px-3 py-2 font-semibold`}>PROVEEDOR GANADOR</td>
              <td colSpan={3} />
              {proveedores.map((p, i) => (
                <td key={p.id} colSpan={columnas.columnas(p.id)} className={`${BORDE} px-3 py-2 text-center`}>
                  {!p.licen && (
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input type="radio" name="ganador" checked={p.id === ganador} onChange={() => setGanador(p.id)} disabled={bloqueada} className="accent-[#1ab6ce]" />
                      {p.id === ganador ? "🏆 Ganador" : <span className="text-slate-500">Elegir<span className="sr-only"> a {nombreProveedor(p, i)}</span></span>}
                    </label>
                  )}
                </td>
              ))}
            </tr>
            <tr>
              <td className={`${FIJA} px-3 py-2 font-semibold`}>{COSTO_FINAL}</td>
              <td colSpan={3} />
              {proveedores.map((p) => (
                <td key={p.id} colSpan={columnas.columnas(p.id)} className={`${BORDE} px-2 py-1 ${p.id === ganador ? "bg-emerald-100" : ""}`}>
                  {!p.licen && <CampoNumero valor={p.costo_final ?? null} formato={pesos} onCambio={(costo_final) => cambiarProveedor(p.id, { costo_final })} disabled={bloqueada} placeholder="$" className={`${CELDA} text-right font-semibold`} aria-label={COSTO_FINAL} />}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="card space-y-3">
        <div>
          <label className="label" htmlFor="c-obs">Observaciones</label>
          <textarea id="c-obs" rows={8} value={observaciones} onChange={(e) => setObservaciones(e.target.value)} disabled={bloqueada} className="input" placeholder="Descuentos, o por qué se eligió a este proveedor" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!cerrada ? (
            <>
              <button type="button" onClick={finalizar} disabled={bloqueada || !ganador || !escritas.length} className="btn-primary">{ocupado ? "Finalizando…" : "✓ Finalizar comparativa"}</button>
              <span className="text-sm text-slate-500">{!ganador ? "Elegí el proveedor ganador para finalizar. Los datos con * son obligatorios." : `Ganador: ${nombreGanador}. Después se puede enviar a ClickUp.`}</span>
            </>
          ) : (
            <>
              {!c.obra_id && (
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  Para enviarla a ClickUp, elegí la obra:
                  <span className="w-56">{selectorObra("c-obra-envio")}</span>
                </label>
              )}
              <button type="button" onClick={() => setEnviando(true)} disabled={ocupado || !c.obra_id} className="btn-primary">{ocupado ? "Un momento…" : c.clickup_task_id ? "Actualizar en ClickUp" : "Enviar a ClickUp"}</button>
              <button type="button" onClick={() => accion(() => reabrirComparativa(c.id))} disabled={ocupado} className="btn-secondary">Volver a editar</button>
              {c.clickup_url && <a href={c.clickup_url} target="_blank" rel="noreferrer" className="text-sm text-celeste hover:underline">Ver en ClickUp ↗</a>}
            </>
          )}
        </div>
        {mensaje && <Resultado {...mensaje} />}
      </div>

      {enviando && (
        <EnviarClickUp
          id={c.id}
          actualizar={!!c.clickup_task_id}
          resumen={`Se ${escritas.length === 1 ? "va" : "van"} a ${c.clickup_task_id ? "actualizar" : "crear"} ${escritas.length} ${escritas.length === 1 ? "tarea" : "tareas"} dentro de "${nombreEnClickUp(nombre)}".`}
          onCerrar={() => setEnviando(false)}
          onEnviar={(campos) => {
            setEnviando(false);
            accion(() => enviarComparativaAClickUp(c.id, campos));
          }}
        />
      )}
      {revisando && (
        <RevisarTareas
          tareas={escritas}
          madre={madre}
          onCerrar={() => setRevisando(false)}
          onRedaccion={(textos) => setTareas((xs) => xs.map((t) => (textos[t.id] ? { ...t, nombre: textos[t.id], nombre_original: t.nombre_original ?? t.nombre } : t)))}
          onCoincidencias={(elegidas) => {
            setTareas((xs) =>
              xs.map((t) => {
                const m = elegidas[t.id];
                if (!m) return t;
                return { ...t, tarea_id: m.id, unidad: t.unidad || m.unidad, ...(misma(t, m.unidad) ? conPrecioLicen(t, m) : {}) };
              }),
            );
            completarRubro(Object.values(elegidas).find((m) => m)?.rubro);
          }}
        />
      )}
      {enBusqueda && (
        <BuscarPrecio
          tarea={enBusqueda}
          buscar={(texto) => buscar(texto, enBusqueda.rubro || null)}
          onCerrar={() => setBuscandoPrecio(null)}
          onElegir={(s) => {
            // Acá solo se toma el precio: el texto de la tarea queda como lo escribió el usuario
            cambiar(enBusqueda.id, { ...conPrecioLicen(enBusqueda, s), unidad: enBusqueda.unidad || s.unidad, tarea_id: s.tarea_id ?? enBusqueda.tarea_id, material_id: s.material_id ?? enBusqueda.material_id });
            setBuscandoPrecio(null);
          }}
          otraUnidad={(s) => !misma(enBusqueda, s.unidad)}
        />
      )}
    </div>
  );
}

/** Precios de referencia para una tarea ya escrita. */
function BuscarPrecio({ tarea, buscar, otraUnidad, onElegir, onCerrar }: {
  tarea: TareaComparada;
  buscar: (texto: string) => SugerenciaPrecio[];
  otraUnidad: (s: SugerenciaPrecio) => boolean;
  onElegir: (s: SugerenciaPrecio) => void;
  onCerrar: () => void;
}) {
  const [texto, setTexto] = useState(tarea.nombre);
  const opciones = buscar(texto);
  return (
    <Ventana titulo="Precio de referencia" onCerrar={onCerrar}>
      <p className="text-xs text-slate-500">Todos los precios están sin IVA. De la lista madre se toma solo la mano de obra, o el material si la tarea es solo una provisión.</p>
      <p className="text-sm text-slate-600">{tarea.nombre} {tarea.unidad && `(${tarea.unidad})`}</p>
      <input value={texto} onChange={(e) => setTexto(e.target.value)} className="input" placeholder="Buscar tarea o material" aria-label="Buscar tarea o material" />
      {!opciones.length && <p className="text-sm text-slate-500">No encontré precios parecidos. Probá con otras palabras.</p>}
      {opciones.some(otraUnidad) && <p className="text-xs text-amber-700">Ojo: hay precios en otra unidad que la de la tarea ({tarea.unidad}).</p>}
      <div role="listbox" className="-mx-3"><OpcionesPrecio opciones={opciones} soloPrecio onElegir={onElegir} /></div>
    </Ventana>
  );
}
