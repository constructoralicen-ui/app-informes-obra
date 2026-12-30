"use client";

import { useEffect, useRef, useState } from "react";
import { PRIORIDADES, type Prioridad, type Tarea } from "@/lib/tipos";
import { BotonSugerir } from "@/components/presupuestos/SugerirPrecio";
import { miniatura } from "@/lib/fotos";
import { borrarRespaldo } from "@/lib/respaldo";
import { useBorrador } from "@/lib/useAutoguardado";
import type { OpcionesGuia } from "@/lib/guia";

export type DatosTarea = Pick<
  Tarea,
  | "titulo" | "rubro" | "subobra" | "ubicacion" | "proveedor" | "cantidad" | "unidad"
  | "encargado" | "encargado_id" | "prioridad" | "fecha_limite" | "fotos" | "incluir"
>;

export const TAREA_VACIA: DatosTarea = {
  titulo: "", rubro: null, subobra: null, ubicacion: null, proveedor: null, cantidad: null, unidad: null,
  encargado: null, encargado_id: null, prioridad: "normal", fecha_limite: null, fotos: [], incluir: true,
};

const CAMPOS = Object.keys(TAREA_VACIA) as (keyof DatosTarea)[];

export function fechaTarea(f: string | null) {
  return f ? new Date(`${f}T12:00:00`).toLocaleDateString("es-AR") : "";
}

/** Ventana con los datos de una tarea. Sin `tarea` es una nueva, que recién se crea al guardar. */
export function EditarTarea(props: {
  tarea: Tarea | null;
  rubroInicial: string | null;
  obraNombre: string;
  rubros: string[];
  subobras: string[];
  unidades: OpcionesGuia["unidades"];
  encargados: string[];
  usuarioDe: (nombre: string | null) => string | null;
  fotos: string[];
  semanal: boolean;
  soloLectura: boolean;
  /** Clave con la que se conserva en el dispositivo lo que no se llegó a guardar. */
  borrador: string;
  /** Devuelve un mensaje de error, o null si salió bien (y la ventana se cierra). */
  onGuardar: (cambios: Partial<DatosTarea>) => Promise<string | null>;
  onEliminar: () => Promise<string | null>;
  onCerrar: () => void;
}) {
  const { tarea, semanal, soloLectura } = props;
  const dialogo = useRef<HTMLDialogElement>(null);
  const [inicial] = useState<DatosTarea>(() =>
    tarea
      ? (Object.fromEntries(CAMPOS.map((c) => [c, c === "fotos" ? (tarea.fotos ?? []) : tarea[c]])) as DatosTarea)
      : { ...TAREA_VACIA, rubro: props.rubroInicial },
  );
  const [datos, setDatos] = useState(inicial);
  const [ocupado, setOcupado] = useState<"guardar" | "eliminar" | null>(null);
  const [preguntar, setPreguntar] = useState<"descartar" | "eliminar" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Solo se mandan los campos tocados, para no pisar lo que haya cambiado mientras tanto en ClickUp
  const cambios = Object.fromEntries(
    CAMPOS.filter((c) => JSON.stringify(datos[c]) !== JSON.stringify(inicial[c])).map((c) => [c, datos[c]]),
  ) as Partial<DatosTarea>;
  const hayCambios = Object.keys(cambios).length > 0;
  const enviada = !!tarea?.clickup_task_id;
  const nombre = semanal ? "trabajo" : "tarea";

  useEffect(() => {
    const d = dialogo.current;
    if (d && !d.open) d.showModal();
  }, []);

  // Si se sale de la página con cambios sin guardar, se avisa y quedan en el dispositivo
  const [recuperado, setRecuperado] = useState(false);
  useBorrador(soloLectura ? null : props.borrador, hayCambios ? cambios : null, (c) => {
    setDatos((d) => ({ ...d, ...c }));
    setRecuperado(true);
  });
  const salir = () => {
    borrarRespaldo(props.borrador);
    props.onCerrar();
  };

  const cambiar = (c: Partial<DatosTarea>) => {
    setError(null);
    setDatos((d) => ({ ...d, ...c }));
  };

  function cerrar() {
    if (ocupado) return;
    if (hayCambios) setPreguntar("descartar");
    else salir();
  }

  async function ejecutar(que: "guardar" | "eliminar") {
    setPreguntar(null);
    setError(null);
    setOcupado(que);
    const e = que === "guardar"
      ? await props.onGuardar({ ...cambios, ...(cambios.titulo !== undefined ? { titulo: cambios.titulo.trim() } : {}) })
      : await props.onEliminar();
    setOcupado(null);
    if (e) setError(e);
    else salir();
  }

  return (
    <dialog
      ref={dialogo}
      aria-labelledby="titulo-editar-tarea"
      onCancel={(e) => {
        e.preventDefault();
        cerrar();
      }}
      onClose={props.onCerrar}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cerrar();
      }}
      className="no-print m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-hidden rounded-t-2xl border border-slate-300 bg-panel p-0 text-slate-900 backdrop:bg-black/60 sm:m-auto sm:max-w-3xl sm:rounded-2xl"
    >
      <form
        className="flex max-h-[92dvh] flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          if (hayCambios && datos.titulo.trim() && !ocupado) ejecutar("guardar");
        }}
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-3">
          <h2 id="titulo-editar-tarea" className="flex-1 text-lg font-semibold">
            {soloLectura ? `Detalle ${semanal ? "del trabajo" : "de la tarea"}` : tarea ? `Editar ${nombre}` : semanal ? "Nuevo trabajo" : "Nueva tarea"}
          </h2>
          {enviada && tarea?.clickup_url && (
            <a href={tarea.clickup_url} target="_blank" className="text-sm font-semibold text-violet-700 underline">Ver en ClickUp ↗</a>
          )}
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900">✕</button>
        </div>

        <fieldset disabled={soloLectura || !!ocupado} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <Campo label={semanal ? "Trabajo" : "Tarea"}>
            <textarea
              className="input field-sizing-content min-h-16 font-semibold"
              value={datos.titulo}
              placeholder={semanal ? "Qué se hizo" : "Qué hay que hacer"}
              onChange={(e) => cambiar({ titulo: e.target.value.replace(/\n/g, " ") })}
            />
          </Campo>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Campo label="Rubro">
              <Desplegable valor={datos.rubro} opciones={props.rubros} onChange={(rubro) => cambiar({ rubro })} />
            </Campo>
            <Campo label="SubObra">
              <Desplegable valor={datos.subobra} opciones={props.subobras} onChange={(subobra) => cambiar({ subobra })} />
            </Campo>
            <Campo label="Ubicación">
              <input className="input" value={datos.ubicacion ?? ""} onChange={(e) => cambiar({ ubicacion: e.target.value || null })} />
            </Campo>
            <Campo label="Cantidad">
              <input type="number" step="any" className="input" value={datos.cantidad ?? ""}
                onChange={(e) => cambiar({ cantidad: e.target.value === "" ? null : Number(e.target.value) })} />
            </Campo>
            <Campo label="Unidad">
              <Desplegable valor={datos.unidad} opciones={props.unidades} onChange={(unidad) => cambiar({ unidad })} />
            </Campo>
            <Campo label="Proveedor">
              <input className="input" value={datos.proveedor ?? ""} onChange={(e) => cambiar({ proveedor: e.target.value || null })} />
            </Campo>
            <Campo label="Encargado">
              <Desplegable valor={datos.encargado} opciones={props.encargados}
                onChange={(encargado) => cambiar({ encargado, encargado_id: props.usuarioDe(encargado) })} />
            </Campo>
            {!semanal && (
              <>
                <Campo label="Prioridad">
                  <select className="input capitalize" value={datos.prioridad} onChange={(e) => cambiar({ prioridad: e.target.value as Prioridad })}>
                    {PRIORIDADES.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </Campo>
                <Campo label="Fecha límite">
                  <input type="date" className="input" value={datos.fecha_limite ?? ""} onChange={(e) => cambiar({ fecha_limite: e.target.value || null })} />
                </Campo>
              </>
            )}
          </div>
          {semanal && !inicial.incluir && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-teal-600" checked={datos.incluir} onChange={(e) => cambiar({ incluir: e.target.checked })} />
              Incluir en el parte
            </label>
          )}
          {props.fotos.length > 0 && (
            <div>
              <span className="label">{semanal ? "Foto del trabajo" : "Foto que representa la tarea (se adjunta en ClickUp)"}</span>
              <div className="flex flex-wrap gap-2">
                {props.fotos.map((url, i) => {
                  const n = i + 1;
                  const sel = datos.fotos.includes(n);
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={sel}
                      title={`Foto ${n}`}
                      onClick={() => cambiar({ fotos: sel ? datos.fotos.filter((x) => x !== n) : [...datos.fotos, n].sort((a, b) => a - b) })}
                      className={`relative h-20 w-20 overflow-hidden rounded-lg border-2 ${sel ? "border-orange-600" : "border-transparent opacity-50"}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={miniatura(url)} alt={`Foto ${n}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                      <span className="absolute left-0.5 top-0.5 rounded bg-black/60 px-1 text-[10px] text-white">{n}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <p className="text-xs text-slate-500">
            Obra: {props.obraNombre}
            {tarea && ` · Creada el ${fechaTarea(tarea.fecha_creacion)}`}
          </p>
        </fieldset>

        <div className="space-y-2 border-t border-slate-200 px-5 py-3">
          {/* Queda fuera del fieldset: también sugieren precios los que solo pueden ver */}
          {datos.titulo.trim() && (
            <BotonSugerir texto={datos.titulo.trim()} className="text-sm text-celeste hover:underline">$ Sugerir un precio para {semanal ? "este trabajo" : "esta tarea"}</BotonSugerir>
          )}
          {recuperado && !error && <p role="status" className="rounded-xl bg-emerald-50 p-2 text-sm text-emerald-800">Recuperamos lo que habías escrito y no se había guardado. Tocá Guardar para que quede.</p>}
          {error && <p role="alert" className="rounded-xl bg-red-50 p-2 text-sm text-red-700">{error}</p>}
          {preguntar ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="flex-1 text-sm">
                {preguntar === "descartar" ? "Hay cambios sin guardar. ¿Los descartás?" : `¿Eliminar ${semanal ? "este trabajo" : "esta tarea"}?`}
              </span>
              <button type="button" className="btn-secondary" onClick={() => setPreguntar(null)}>No, volver</button>
              <button
                type="button"
                className="btn bg-red-600 text-white"
                onClick={() => (preguntar === "descartar" ? salir() : ejecutar("eliminar"))}
              >
                {preguntar === "descartar" ? "Descartar" : "Eliminar"}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!soloLectura && tarea && !enviada && (
                <button type="button" disabled={!!ocupado} className="mr-auto text-sm text-red-600 hover:underline" onClick={() => setPreguntar("eliminar")}>
                  {ocupado === "eliminar" ? "Eliminando..." : "Eliminar"}
                </button>
              )}
              {!soloLectura && enviada && <span className="mr-auto text-xs text-slate-500">Al guardar se actualiza también en ClickUp.</span>}
              <button type="button" className="btn-secondary" disabled={!!ocupado} onClick={cerrar}>{soloLectura ? "Cerrar" : "Cancelar"}</button>
              {!soloLectura && (
                <button type="submit" className="btn-primary" disabled={!hayCambios || !datos.titulo.trim() || !!ocupado}>
                  {ocupado === "guardar" ? "Guardando..." : "Guardar"}
                </button>
              )}
            </div>
          )}
        </div>
      </form>
    </dialog>
  );
}

/** Lista desplegable con las opciones de la guía. Si el valor actual no está en la lista, se muestra igual. */
function Desplegable(p: { valor: string | null; opciones: string[]; onChange: (v: string | null) => void }) {
  const lista = p.valor && !p.opciones.includes(p.valor) ? [p.valor, ...p.opciones] : p.opciones;
  return (
    <select className="input" value={p.valor ?? ""} onChange={(e) => p.onChange(e.target.value || null)}>
      <option value="">—</option>
      {lista.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}
