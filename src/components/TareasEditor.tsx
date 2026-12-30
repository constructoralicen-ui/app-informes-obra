"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { agregarTarea, borrarTarea, guardarCambios } from "@/app/acciones";
import { EditarTarea, fechaTarea, type DatosTarea } from "@/components/EditarTarea";
import type { OpcionesGuia } from "@/lib/guia";
import { leerRespaldo } from "@/lib/respaldo";
import { useBorrador } from "@/lib/useAutoguardado";
import { subobrasDe } from "@/lib/subobras";
import { agruparPorRubro, partirRubro } from "@/lib/rubros";
import type { Prioridad, Tarea } from "@/lib/tipos";

const COLOR_PRIORIDAD: Record<Prioridad, string> = {
  urgente: "bg-red-600 text-white",
  alta: "bg-orange-500 text-white",
  normal: "bg-sky-100 text-sky-800",
  baja: "bg-slate-100 text-slate-600",
};

type Cambios = Parameters<typeof guardarCambios>[1]["tareas"][number]["cambios"];
// En producción Next oculta el detalle de los errores del servidor, así que no sirve mostrarlo
const NO_GUARDO = "No se pudo guardar. Revisá la conexión y probá de nuevo.";
const cantidadDe = (t: Tarea) => (t.cantidad != null ? `${t.cantidad.toLocaleString("es-AR")} ${t.unidad ?? ""}`.trim() : "");

/**
 * Tareas de un informe (o trabajos de un parte) agrupadas por rubro, como un presupuesto.
 * Tocando una se abre una ventana para editar sus datos; se guarda en el momento.
 */
export function TareasEditor(props: {
  informeId: string;
  obraId: string | null;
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
  const semanal = !!props.semanal;
  const router = useRouter();
  const [tareas, setTareas] = useState(props.tareasIniciales);
  const [titulo, setTitulo] = useState(props.titulo);
  const [abierta, setAbierta] = useState<{ id: string | null; rubro: string | null } | null>(null);
  const [guardandoTitulo, startTitulo] = useTransition();
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);

  // Datos nuevos del servidor (al guardar, o por cambios hechos en ClickUp)
  const [previas, setPrevias] = useState({ tareas: props.tareasIniciales, titulo: props.titulo });
  if (previas.tareas !== props.tareasIniciales || previas.titulo !== props.titulo) {
    if (titulo === previas.titulo) setTitulo(props.titulo);
    setPrevias({ tareas: props.tareasIniciales, titulo: props.titulo });
    setTareas(props.tareasIniciales);
  }

  // Lo que no se llegó a guardar queda en el dispositivo: al volver, se abre la tarea que se estaba editando
  const claveTarea = (id: string | null) => `tarea-${id ?? `nueva-${props.informeId}`}`;
  useBorrador(props.puedeEditar ? `titulo-${props.informeId}` : null, titulo !== props.titulo ? titulo : null, setTitulo);
  useEffect(() => {
    if (!props.puedeEditar) return;
    queueMicrotask(() => {
      const id = [null, ...props.tareasIniciales.map((t) => t.id)].find((x) => leerRespaldo(claveTarea(x)));
      if (id !== undefined) setAbierta((a) => a ?? { id, rubro: null });
    });
    // Solo al entrar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listas desplegables (de ClickUp). Subobras: las de esta obra, más las que no se sabe de qué obra son. Sin obra, todas.
  const deLaObra = subobrasDe(props.opciones.subobras, [props.obraNombre, props.obraClickUp]);
  const subobras = props.obraId ? [...deLaObra.propias, ...deLaObra.otras] : [...new Set(props.opciones.subobras.map((s) => s.nombre))];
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

  function avisar(r: Awaited<ReturnType<typeof guardarCambios>>) {
    setMensaje({
      ok: !r.avisos.length,
      texto:
        `Guardado${r.actualizadas ? " y actualizado en ClickUp" : ""}.` +
        (r.avisos.length ? ` Avisos: ${r.avisos.join(" · ")}` : ""),
    });
  }

  async function guardarTarea(id: string | null, cambios: Partial<DatosTarea>) {
    setMensaje(null);
    let nuevo: string | null = null;
    try {
      if (!id) {
        const t = (await agregarTarea(props.informeId, props.obraId)) as Tarea;
        nuevo = t.id;
        setTareas((ts) => [...ts, t]);
      }
      const destino = (id ?? nuevo)!;
      const r = await guardarCambios(props.informeId, { tareas: [{ id: destino, cambios: cambios as Cambios }] });
      setTareas((ts) => ts.map((t) => (t.id === destino ? { ...t, ...cambios } : t)));
      avisar(r);
      return null;
    } catch {
      // La tarea nueva se creó pero no se guardaron sus datos: se saca, así al reintentar no queda repetida
      if (nuevo) {
        const sobra = nuevo;
        await borrarTarea(sobra).catch(() => {});
        setTareas((ts) => ts.filter((t) => t.id !== sobra));
      }
      return NO_GUARDO;
    }
  }

  async function eliminar(id: string) {
    setMensaje(null);
    try {
      await borrarTarea(id);
      setTareas((ts) => ts.filter((t) => t.id !== id));
      router.refresh();
      return null;
    } catch {
      return NO_GUARDO;
    }
  }

  async function incluir(t: Tarea, valor: boolean) {
    const poner = (v: boolean) => setTareas((ts) => ts.map((x) => (x.id === t.id ? { ...x, incluir: v } : x)));
    setMensaje(null);
    poner(valor);
    try {
      await guardarCambios(props.informeId, { tareas: [{ id: t.id, cambios: { incluir: valor } }] });
    } catch {
      poner(!valor);
      setMensaje({ ok: false, texto: NO_GUARDO });
    }
  }

  function guardarTitulo() {
    setMensaje(null);
    startTitulo(async () => {
      try {
        avisar(await guardarCambios(props.informeId, { titulo, tareas: [] }));
      } catch {
        setMensaje({ ok: false, texto: NO_GUARDO });
      }
    });
  }

  // Las que no van en el informe se ven apagadas, para poder volver a incluirlas
  const visibles = tareas.filter((t) => t.incluir || props.puedeEditar);
  const grupos = agruparPorRubro(visibles);
  // Mismo número que en el PDF: corrido, y solo las incluidas
  const numero = new Map(grupos.flatMap(([, l]) => l).filter((t) => t.incluir).map((t, i) => [t.id, i + 1]));
  const columnas = semanal
    ? "lg:grid-cols-[2rem_minmax(0,1fr)_14rem_8rem_10rem]"
    : "lg:grid-cols-[2rem_minmax(0,1fr)_14rem_8rem_10rem_6rem_5rem]";
  const tareaAbierta = abierta?.id ? (tareas.find((t) => t.id === abierta.id) ?? null) : null;

  return (
    <div className="space-y-3">
      {props.puedeEditar && (
        <form
          className="no-print"
          onSubmit={(e) => {
            e.preventDefault();
            if (titulo !== props.titulo) guardarTitulo();
          }}
        >
          <label className="label" htmlFor="titulo-informe">
            Título del {semanal ? "parte" : "informe"}{props.enClickUp ? " (es el nombre de la tarea principal en ClickUp)" : ""}
          </label>
          <div className="flex gap-2">
            <input id="titulo-informe" className="input font-semibold" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
            {(titulo !== props.titulo || guardandoTitulo) && (
              <button className="btn-primary shrink-0" disabled={guardandoTitulo}>{guardandoTitulo ? "Guardando..." : "Guardar"}</button>
            )}
          </div>
        </form>
      )}

      {mensaje && (
        <p role="status" className={`no-print rounded-xl p-3 text-sm ${mensaje.ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
          {mensaje.texto}
        </p>
      )}

      {!visibles.length && <p className="text-sm text-slate-500">{semanal ? "Sin trabajos cargados." : "Sin tareas."}</p>}

      {grupos.map(([rubro, lista]) => {
        const [codigo, nombre] = partirRubro(rubro);
        return (
          <section key={rubro} className="overflow-hidden rounded-xl border border-slate-200">
            <div className="flex items-center gap-3 bg-slate-100 px-3 py-2">
              {codigo && <span className="font-semibold text-celeste">{codigo}</span>}
              <h3 className="min-w-0 flex-1 font-semibold">{nombre}</h3>
              <span className="text-xs text-slate-500">
                {lista.length} {semanal ? (lista.length === 1 ? "trabajo" : "trabajos") : lista.length === 1 ? "tarea" : "tareas"}
              </span>
              {props.puedeEditar && (
                <button
                  type="button"
                  onClick={() => setAbierta({ id: null, rubro: rubro === "Otros" ? null : rubro })}
                  title={`Agregar en ${nombre}`}
                  aria-label={`Agregar en ${nombre}`}
                  className="no-print rounded-lg px-2 text-lg leading-none text-slate-500 hover:text-celeste"
                >
                  +
                </button>
              )}
            </div>
            <ul className="divide-y divide-slate-200">
              {lista.map((t) => {
                const enviada = !!t.clickup_task_id;
                const lugar = [t.subobra, t.ubicacion].filter(Boolean).join(" · ");
                const cantidad = cantidadDe(t);
                const limite = fechaTarea(t.fecha_limite);
                return (
                  <li key={t.id} className={`flex items-stretch hover:bg-slate-50 ${t.incluir ? "" : "opacity-50 print:hidden"}`}>
                    {!semanal && props.puedeEditar && (
                      <label className="no-print flex shrink-0 items-start py-3 pl-3 lg:items-center" title={enviada ? "Ya está en ClickUp" : "Incluir al enviar a ClickUp"}>
                        <input
                          type="checkbox"
                          className="mt-0.5 h-4 w-4 accent-orange-600 lg:mt-0"
                          aria-label={`Incluir: ${t.titulo}`}
                          checked={t.incluir}
                          disabled={enviada}
                          onChange={(e) => incluir(t, e.target.checked)}
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => setAbierta({ id: t.id, rubro: null })}
                      className={`grid min-w-0 flex-1 grid-cols-[1.5rem_minmax(0,1fr)_auto] items-start gap-x-2 px-3 py-2.5 text-left text-sm lg:items-center lg:gap-x-3 ${columnas}`}
                    >
                      <span className="text-xs leading-5 text-slate-500">{numero.get(t.id) ?? "–"}</span>
                      <span className="min-w-0 break-words font-medium">
                        {t.titulo}
                        {enviada && <span className="ml-1.5 text-xs font-normal text-emerald-700" title="Ya está en ClickUp">✓</span>}
                      </span>
                      {/* Computadora: una columna por dato */}
                      <span className="hidden min-w-0 break-words text-slate-600 lg:block">{lugar}</span>
                      <span className="hidden text-right text-slate-600 lg:block">{cantidad}</span>
                      <span className="hidden min-w-0 break-words text-slate-600 lg:block">{t.encargado}</span>
                      {!semanal && <span className="hidden text-slate-600 lg:block">{limite}</span>}
                      {!semanal && (
                        <span className={`justify-self-end rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${COLOR_PRIORIDAD[t.prioridad]}`}>{t.prioridad}</span>
                      )}
                      {/* Celular: los datos en un renglón debajo del nombre */}
                      {(lugar || cantidad || t.encargado || (!semanal && limite)) && (
                        <span className="col-span-2 col-start-2 text-xs text-slate-500 lg:hidden">
                          {[cantidad, lugar, t.encargado, !semanal && limite && `límite ${limite}`].filter(Boolean).join(" · ")}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {props.puedeEditar && (
        <button type="button" className="btn-secondary no-print" onClick={() => setAbierta({ id: null, rubro: null })}>
          {semanal ? "+ Agregar trabajo" : "+ Agregar tarea"}
        </button>
      )}

      {abierta && (!abierta.id || tareaAbierta) && (
        <EditarTarea
          key={abierta.id ?? "nueva"}
          tarea={tareaAbierta}
          rubroInicial={abierta.rubro}
          obraNombre={props.obraNombre}
          rubros={props.opciones.rubros}
          subobras={subobras}
          unidades={props.opciones.unidades}
          encargados={encargados}
          usuarioDe={usuarioDe}
          fotos={props.fotos}
          semanal={semanal}
          soloLectura={!props.puedeEditar}
          borrador={claveTarea(abierta.id)}
          onGuardar={(cambios) => guardarTarea(abierta.id, cambios)}
          onEliminar={() => eliminar(abierta.id!)}
          onCerrar={() => setAbierta(null)}
        />
      )}
    </div>
  );
}
