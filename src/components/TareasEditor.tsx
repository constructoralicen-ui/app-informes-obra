"use client";

import { useEffect, useState, useTransition } from "react";
import { agregarTarea, borrarTarea, guardarCambios } from "@/app/acciones";
import { PRIORIDADES, type Prioridad, type Tarea } from "@/lib/tipos";
import type { OpcionesGuia } from "@/lib/guia";

const COLOR_PRIORIDAD: Record<Prioridad, string> = {
  urgente: "bg-red-600 text-white",
  alta: "bg-orange-500 text-white",
  normal: "bg-sky-100 text-sky-800",
  baja: "bg-slate-100 text-slate-600",
};

function fmt(f: string | null) {
  return f ? new Date(`${f}T12:00:00`).toLocaleDateString("es-AR") : "-";
}

export function TareasEditor(props: {
  informeId: string;
  obraId: string;
  obraNombre: string;
  tareasIniciales: Tarea[];
  perfiles: { id: string; nombre: string; email: string }[];
  opciones: OpcionesGuia;
  obraClickUp: string;
  puedeEditar: boolean;
  fotos: string[];
  titulo: string;
  enClickUp: boolean;
  semanal?: boolean;
}) {
  const [tareas, setTareas] = useState(props.tareasIniciales);
  // Listas desplegables (de la guía Excel). Subobras: solo las de esta obra, si la guía lo indica.
  const subobras = [
    ...new Set(
      props.opciones.subobras
        .filter((s) => !s.obra || s.obra === props.obraClickUp || s.obra === props.obraNombre)
        .map((s) => s.nombre),
    ),
  ];
  const encargados = props.opciones.encargados.length
    ? props.opciones.encargados.map((e) => e.nombre)
    : props.perfiles.map((p) => p.nombre);
  /** Usuario de la app que corresponde a un encargado (por mail de la guía o por nombre). */
  function usuarioDe(nombre: string | null) {
    if (!nombre) return null;
    const mail = props.opciones.encargados.find((e) => e.nombre === nombre)?.mail;
    const p = props.perfiles.find(
      (x) => (mail && x.email.toLowerCase() === mail) || x.nombre.toLowerCase() === nombre.toLowerCase(),
    );
    return p?.id ?? null;
  }
  const [titulo, setTitulo] = useState(props.titulo);
  const [tituloSucio, setTituloSucio] = useState(false);
  const [sucias, setSucias] = useState<Record<string, Partial<Tarea>>>({});
  const [guardando, startGuardar] = useTransition();
  const [, startTransition] = useTransition();
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);

  // Si llegan datos nuevos del servidor (por ejemplo, cambios hechos en ClickUp) y no hay nada sin guardar, se muestran
  const hayCambios = tituloSucio || Object.keys(sucias).length > 0;
  const [previas, setPrevias] = useState({ tareas: props.tareasIniciales, titulo: props.titulo });
  if (!hayCambios && (previas.tareas !== props.tareasIniciales || previas.titulo !== props.titulo)) {
    setPrevias({ tareas: props.tareasIniciales, titulo: props.titulo });
    setTareas(props.tareasIniciales);
    setTitulo(props.titulo);
  }

  // Aviso si se quiere salir con cambios sin guardar
  useEffect(() => {
    if (!hayCambios) return;
    const fn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [hayCambios]);

  function cambiar(id: string, cambios: Partial<Tarea>) {
    setMensaje(null);
    setTareas((ts) => ts.map((t) => (t.id === id ? { ...t, ...cambios } : t)));
    setSucias((s) => ({ ...s, [id]: { ...s[id], ...cambios } }));
  }

  function guardar() {
    const lista = Object.entries(sucias).map(([id, cambios]) => ({
      id,
      cambios: cambios as Parameters<typeof guardarCambios>[1]["tareas"][number]["cambios"],
    }));
    startGuardar(async () => {
      try {
        const r = await guardarCambios(props.informeId, { titulo: tituloSucio ? titulo : undefined, tareas: lista });
        setSucias({});
        setTituloSucio(false);
        const enviadas = r.actualizadas ? ` y actualizado en ClickUp (${r.actualizadas} tarea/s)` : "";
        setMensaje({
          ok: !r.avisos.length,
          texto: `Guardado${enviadas}.${r.avisos.length ? " Avisos: " + r.avisos.join(" · ") : ""}`,
        });
      } catch (e) {
        setMensaje({ ok: false, texto: `No se pudo guardar: ${e instanceof Error ? e.message : "error"}` });
      }
    });
  }

  async function nueva() {
    const t = await agregarTarea(props.informeId, props.obraId);
    setTareas((ts) => [...ts, t as Tarea]);
  }

  if (!tareas.length && !props.puedeEditar) return <p className="text-sm text-slate-500">Sin tareas.</p>;

  return (
    <div className="space-y-3">
      {props.puedeEditar && (
        <div className="print:hidden">
          <span className="label">Título del informe{props.enClickUp ? " (es el nombre de la tarea principal en ClickUp)" : ""}</span>
          <input
            className="input font-semibold"
            value={titulo}
            onChange={(e) => {
              setMensaje(null);
              setTitulo(e.target.value);
              setTituloSucio(true);
            }}
          />
        </div>
      )}
      {/* Vista para imprimir / PDF */}
      <table className="hidden w-full text-left text-xs print:table">
        <thead>
          <tr className="border-b">
            {["Tarea", "Obra", "SubObra", "Ubicación", "Cant.", "Rubro", "Encargado", "Prioridad", "Límite", "Fotos"].map((h) => (
              <th key={h} className="py-1 pr-2">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tareas.filter((t) => t.incluir).map((t) => (
            <tr key={t.id} className="border-b align-top">
              <td className="py-1 pr-2"><b>{t.titulo}</b></td>
              <td className="pr-2">{props.obraNombre}</td>
              <td className="pr-2">{t.subobra}</td>
              <td className="pr-2">{t.ubicacion}</td>
              <td className="pr-2">{t.cantidad != null ? `${t.cantidad} ${t.unidad ?? ""}` : ""}</td>
              <td className="pr-2">{t.rubro}</td>
              <td className="pr-2">{t.encargado}</td>
              <td className="pr-2 capitalize">{t.prioridad}</td>
              <td className="pr-2">{fmt(t.fecha_limite)}</td>
              <td>{(t.fotos ?? []).join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="space-y-3 print:hidden">
        {tareas.map((t) => {
          const enviada = !!t.clickup_task_id;
          const bloqueada = !props.puedeEditar;
          return (
            <div key={t.id} className={`rounded-xl border p-3 ${t.incluir ? "border-slate-200" : "border-dashed border-slate-300 opacity-60"}`}>
              <div className="flex items-start gap-2">
                {!props.semanal && <input
                  type="checkbox"
                  className="mt-2 h-4 w-4 accent-orange-600"
                  checked={t.incluir}
                  disabled={bloqueada || enviada}
                  onChange={(e) => cambiar(t.id, { incluir: e.target.checked })}
                  title={enviada ? "Ya está en ClickUp" : "Incluir al enviar a ClickUp"}
                />}
                <input
                  className="input font-semibold"
                  value={t.titulo}
                  disabled={bloqueada}
                  onChange={(e) => cambiar(t.id, { titulo: e.target.value })}
                />
                {!props.semanal && (
                  <span className={`mt-1.5 shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${COLOR_PRIORIDAD[t.prioridad]}`}>
                    {t.prioridad}
                  </span>
                )}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Campo label="SubObra">
                  <Desplegable valor={t.subobra} opciones={subobras} disabled={bloqueada}
                    onChange={(v) => cambiar(t.id, { subobra: v })} />
                </Campo>
                <Campo label="Rubro">
                  <Desplegable valor={t.rubro} opciones={props.opciones.rubros} disabled={bloqueada}
                    onChange={(v) => cambiar(t.id, { rubro: v })} />
                </Campo>
                <Campo label="Ubicación">
                  <input className="input" value={t.ubicacion ?? ""} disabled={bloqueada}
                    onChange={(e) => cambiar(t.id, { ubicacion: e.target.value })} />
                </Campo>
                <Campo label="Proveedor">
                  <input className="input" value={t.proveedor ?? ""} disabled={bloqueada}
                    onChange={(e) => cambiar(t.id, { proveedor: e.target.value })} />
                </Campo>
                <Campo label="Cantidad">
                  <input type="number" step="any" className="input" value={t.cantidad ?? ""} disabled={bloqueada}
                    onChange={(e) => cambiar(t.id, { cantidad: e.target.value === "" ? null : Number(e.target.value) })} />
                </Campo>
                <Campo label="Unidad">
                  <Desplegable valor={t.unidad} opciones={props.opciones.unidades} disabled={bloqueada}
                    onChange={(v) => cambiar(t.id, { unidad: v })} />
                </Campo>
                <Campo label="Encargado">
                  <Desplegable
                    valor={t.encargado}
                    opciones={encargados}
                    disabled={bloqueada}
                    onChange={(v) => cambiar(t.id, { encargado: v, encargado_id: usuarioDe(v) })}
                  />
                </Campo>
                {!props.semanal && (
                  <Campo label="Prioridad">
                    <select className="input capitalize" value={t.prioridad} disabled={bloqueada}
                      onChange={(e) => cambiar(t.id, { prioridad: e.target.value as Prioridad })}>
                      {PRIORIDADES.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </Campo>
                )}
                <Campo label="Obra"><p className="py-2 text-sm text-slate-600">{props.obraNombre}</p></Campo>
                <Campo label="Fecha de creación"><p className="py-2 text-sm text-slate-600">{fmt(t.fecha_creacion)}</p></Campo>
                {!props.semanal && (
                  <Campo label="Fecha límite">
                    <input type="date" className="input" value={t.fecha_limite ?? ""} disabled={bloqueada}
                      onChange={(e) => cambiar(t.id, { fecha_limite: e.target.value || null })} />
                  </Campo>
                )}
                <div className="flex items-end justify-end gap-2">
                  {enviada ? (
                    <a href={t.clickup_url ?? "#"} target="_blank" className="text-sm font-semibold text-violet-700 underline">
                      Ver en ClickUp ↗
                    </a>
                  ) : (
                    props.puedeEditar && (
                      <button className="text-sm text-red-600" onClick={() => {
                        setTareas((ts) => ts.filter((x) => x.id !== t.id));
                        setSucias((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== t.id)));
                        startTransition(() => borrarTarea(t.id));
                      }}>Eliminar</button>
                    )
                  )}
                </div>
              </div>
              {props.fotos.length > 0 && (
                <div className="mt-3">
                  <span className="label">{props.semanal ? "Foto del trabajo" : "Foto que representa la tarea (se adjunta en ClickUp)"}</span>
                  <div className="flex flex-wrap gap-2">
                    {props.fotos.map((url, i) => {
                      const n = i + 1;
                      const sel = (t.fotos ?? []).includes(n);
                      return (
                        <button
                          key={n}
                          type="button"
                          disabled={bloqueada}
                          onClick={() =>
                            cambiar(t.id, {
                              fotos: sel ? t.fotos.filter((x) => x !== n) : [...(t.fotos ?? []), n].sort((a, b) => a - b),
                            })
                          }
                          className={`relative h-16 w-16 overflow-hidden rounded-lg border-2 ${sel ? "border-orange-600" : "border-transparent opacity-50"}`}
                          title={`Foto ${n}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt={`Foto ${n}`} className="h-full w-full object-cover" />
                          <span className="absolute left-0.5 top-0.5 rounded bg-black/60 px-1 text-[10px] text-white">{n}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {props.puedeEditar && (
          <button className="btn-secondary" onClick={nueva}>{props.semanal ? "+ Agregar trabajo" : "+ Agregar tarea"}</button>
        )}
      </div>

      {props.puedeEditar && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-panel/95 p-3 shadow-lg print:hidden">
          <button className="btn-primary" disabled={!hayCambios || guardando} onClick={guardar}>
            {guardando ? "Guardando..." : "Guardar cambios"}
          </button>
          <span className={`text-sm ${mensaje ? (mensaje.ok ? "text-green-700" : "text-amber-700") : "text-slate-500"}`}>
            {mensaje?.texto ??
              (hayCambios
                ? "Tenés cambios sin guardar." + (props.enClickUp || tareas.some((t) => t.clickup_task_id) ? " Al guardar se actualizan también en ClickUp." : "")
                : "Sin cambios.")}
          </span>
        </div>
      )}
    </div>
  );
}

/** Lista desplegable con las opciones de la guía. Si el valor actual no está en la lista, se muestra igual. */
function Desplegable(p: { valor: string | null; opciones: string[]; disabled: boolean; onChange: (v: string | null) => void }) {
  const lista = p.valor && !p.opciones.includes(p.valor) ? [p.valor, ...p.opciones] : p.opciones;
  return (
    <select className="input" value={p.valor ?? ""} disabled={p.disabled} onChange={(e) => p.onChange(e.target.value || null)}>
      <option value="">—</option>
      {lista.map((o) => (
        <option key={o} value={o}>{o}</option>
      ))}
    </select>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="label">{label}</span>
      {children}
    </div>
  );
}
