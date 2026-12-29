"use client";

import { useActionState, useEffect, useState } from "react";
import { siempreVisible, type Colaborador, type Config, type ObraHon } from "../_lib/calculo";
import { guardarColaborador, guardarConfig, guardarObra, guardarObrasDe, ordenar, traerObras } from "../acciones";
import { CampoImporte, Salida, useAccion } from "./campos";

const Casilla = ({ nombre, texto, marcada }: { nombre: string; texto: string; marcada: boolean }) => (
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={nombre} defaultChecked={marcada} className="h-4 w-4" />{texto}</label>
);

function FormColaborador({ c }: { c?: Colaborador }) {
  const [r, accion, ocupado] = useActionState(guardarColaborador, null);
  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="id" value={c?.id ?? ""} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Nombre</span><input name="nombre" className="input" defaultValue={c?.nombre} required /></label>
        <label><span className="label">Puesto</span><input name="puesto" className="input" defaultValue={c?.puesto ?? ""} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Casilla nombre="ajusta" texto="Tiene ajuste mensual" marcada={c?.ajusta ?? true} />
        <Casilla nombre="iva" texto="Factura con IVA" marcada={c?.iva ?? false} />
        <label className="flex items-center gap-2 text-sm">
          Parte fija a la oficina
          <input name="pct_oficina" inputMode="decimal" className="input w-16 px-2 py-1 text-right" placeholder="—" defaultValue={c?.pct_oficina == null ? "" : String(Math.round(c.pct_oficina * 10000) / 100).replace(".", ",")} />%
        </label>
        {c && <Casilla nombre="activo" texto="Activo" marcada={c.activo} />}
        <button className="btn-secondary px-3 py-1.5" disabled={ocupado}>{ocupado ? "Guardando…" : c ? "Guardar" : "Agregar"}</button>
      </div>
      <Salida r={r} />
    </form>
  );
}

function TraerObras() {
  const { ocupado, resultado, correr } = useAccion();
  return (
    <div className="space-y-2">
      <button type="button" className="btn-secondary px-3 py-1.5" disabled={ocupado} onClick={() => correr(traerObras)}>{ocupado ? "Trayendo…" : "Traer todas las obras de ClickUp"}</button>
      <Salida r={resultado} />
    </div>
  );
}

/** Menú con todas las obras para marcar las que coordina un colaborador. Se guardan juntas con el botón. */
function ObrasDe({ c, obras, asignadas }: { c: Colaborador; obras: ObraHon[]; asignadas: Set<string> }) {
  const { ocupado, resultado, setResultado, correr } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [buscar, setBuscar] = useState("");
  const [elegidas, setElegidas] = useState(asignadas);
  const agregar = [...elegidas].filter((id) => !asignadas.has(id));
  const quitar = [...asignadas].filter((id) => !elegidas.has(id));
  const cambios = agregar.length + quitar.length;
  const lista = obras.filter((o) => (o.activa || asignadas.has(o.id)) && o.nombre.toLowerCase().includes(buscar.toLowerCase()));
  const cerrar = () => { setAbierto(false); setBuscar(""); };
  return (
    <div className="relative" onKeyDown={(e) => { if (e.key === "Escape") cerrar(); }}>
      <button type="button" aria-expanded={abierto} aria-label={`Obras de ${c.nombre}`} className="input flex w-56 items-center justify-between gap-2 text-left" onClick={() => (abierto ? cerrar() : setAbierto(true))}>
        <span>{elegidas.size === 1 ? "1 obra" : `${elegidas.size} obras`}{cambios > 0 && <span className="text-amber-700"> · sin confirmar</span>}</span><span aria-hidden>▾</span>
      </button>
      {abierto && (
        <div className="absolute right-0 z-30 mt-1 w-[min(32rem,85vw)] space-y-3 rounded-2xl border border-slate-300 bg-panel p-4 shadow-xl">
          <input autoFocus className="input" placeholder={`Buscar entre ${obras.length} obras…`} aria-label="Buscar obra" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          <div className="max-h-72 space-y-1 overflow-y-auto">
            {!lista.length && <p className="text-sm text-slate-500">No hay obras con ese nombre.</p>}
            {lista.map((o) => (
              <label key={o.id} className="flex items-start gap-2 rounded-lg px-1 py-0.5 text-sm hover:bg-slate-100">
                <input
                  type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={elegidas.has(o.id)} disabled={ocupado}
                  onChange={(e) => {
                    const si = e.target.checked;
                    setResultado(null);
                    setElegidas((x) => { const n = new Set(x); if (si) n.add(o.id); else n.delete(o.id); return n; });
                  }}
                />
                {o.nombre}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
            <button type="button" className="btn-primary px-3 py-1.5" disabled={ocupado || !cambios} onClick={() => correr(() => guardarObrasDe([{ colaborador_id: c.id, agregar, quitar }]), cerrar)}>{ocupado ? "Guardando…" : "Confirmar obras"}</button>
            <button type="button" className="btn-secondary px-3 py-1.5" disabled={ocupado} onClick={() => { setElegidas(asignadas); cerrar(); }}>Descartar</button>
          </div>
          {resultado && !resultado.ok && <Salida r={resultado} />}
        </div>
      )}
    </div>
  );
}

/** Los colaboradores, en el orden que tienen de izquierda a derecha en la planilla de obras. */
function Colaboradores({ lista: recibida, obras, asignaciones }: { lista: Colaborador[]; obras: ObraHon[]; asignaciones: { colaborador_id: string; obra_id: string }[] }) {
  const [orden, setOrden] = useState<string[] | null>(null);
  const [arrastrado, setArrastrado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const puesto = (id: string) => { const i = orden?.indexOf(id) ?? -1; return i < 0 ? Infinity : i; };
  const lista = orden ? [...recibida].sort((a, b) => (puesto(a.id) === puesto(b.id) ? 0 : puesto(a.id) - puesto(b.id))) : recibida;

  async function guardar(ids: string[]) {
    setError(null);
    const r = await ordenar(ids).catch(() => ({ ok: false, mensaje: "No se pudo guardar el orden. Probá de nuevo." }));
    if (!r.ok) setError(r.mensaje);
  }
  function mover(id: string, destino: string | undefined) {
    if (!destino || id === destino) return;
    const ids = lista.map((c) => c.id);
    const a = ids.indexOf(destino);
    ids.splice(a, 0, ...ids.splice(ids.indexOf(id), 1));
    setOrden(ids);
    guardar(ids);
  }
  return (
    <>
      {lista.length > 1 && (
        <p className="text-sm text-slate-600">
          De arriba hacia abajo es el orden de izquierda a derecha en la planilla de obras. Movelos con las flechas o arrastrando.{" "}
          <button type="button" className="text-celeste hover:underline" onClick={async () => { await guardar([]); setOrden(null); }}>Ordenar por puesto</button>
        </p>
      )}
      {error && <p className="text-sm text-red-700">{error}</p>}
      {lista.map((c, i) => (
        <div
          key={c.id} className={`flex flex-wrap items-start gap-3 rounded-xl border border-slate-200 px-4 py-3 ${arrastrado === c.id ? "opacity-50" : ""}`}
          onDragOver={(e) => { if (arrastrado) e.preventDefault(); }}
          onDrop={() => { if (arrastrado) mover(arrastrado, c.id); setArrastrado(null); }}
        >
          <span className="flex items-center gap-1 pt-1.5 text-slate-500">
            <span draggable className="cursor-grab select-none px-1" title="Arrastrá para cambiar de lugar" onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.nombre); setArrastrado(c.id); }} onDragEnd={() => setArrastrado(null)}>⠿</span>
            <button type="button" className="rounded px-1.5 hover:bg-slate-100 disabled:opacity-30" aria-label={`Subir a ${c.nombre}`} disabled={!i} onClick={() => mover(c.id, lista[i - 1]?.id)}>↑</button>
            <button type="button" className="rounded px-1.5 hover:bg-slate-100 disabled:opacity-30" aria-label={`Bajar a ${c.nombre}`} disabled={i === lista.length - 1} onClick={() => mover(c.id, lista[i + 1]?.id)}>↓</button>
          </span>
          <details className="min-w-60 flex-1">
            <summary className="cursor-pointer py-1.5">
              <span className={`font-semibold ${c.activo ? "" : "text-slate-400"}`}>{c.nombre}</span>
              <span className="ml-2 text-sm text-slate-500">{[c.puesto || "sin puesto", c.iva && "con IVA", !c.activo && "inactivo"].filter(Boolean).join(" · ")}</span>
            </summary>
            <div className="mt-3"><FormColaborador c={c} /></div>
          </details>
          <ObrasDe c={c} obras={obras} asignadas={new Set(asignaciones.filter((a) => a.colaborador_id === c.id).map((a) => a.obra_id))} />
        </div>
      ))}
    </>
  );
}

function FormObra({ o }: { o?: ObraHon }) {
  const [r, accion, ocupado] = useActionState(guardarObra, null);
  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="id" value={o?.id ?? ""} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">Nombre</span><input name="nombre" className="input" defaultValue={o?.nombre} required /></label>
        <label><span className="label">Cliente</span><input name="grupo" className="input" defaultValue={o?.grupo ?? ""} /></label>
        <label><span className="label">Nombre en ClickUp, si es distinto</span><input name="clickup" className="input" defaultValue={o?.clickup ?? ""} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Casilla nombre="fija" texto="Mostrar todos los meses, aunque no tenga pagos" marcada={o?.fija ?? false} />
        <Casilla nombre="iva" texto="Lleva siempre el IVA" marcada={o?.iva ?? false} />
        <Casilla nombre="oficina" texto="Es la oficina" marcada={o?.oficina ?? false} />
        {o && <Casilla nombre="activa" texto="Activa" marcada={o.activa} />}
        <button className="btn-secondary px-3 py-1.5" disabled={ocupado}>{ocupado ? "Guardando…" : o ? "Guardar" : "Agregar"}</button>
      </div>
      <Salida r={r} />
    </form>
  );
}

/** Pregunta antes de irse a otra pantalla con cambios sin guardar. */
function useAvisoAlSalir(activo: boolean) {
  useEffect(() => {
    if (!activo) return;
    const alCerrar = (e: BeforeUnloadEvent) => e.preventDefault();
    const alTocar = (e: MouseEvent) => {
      const enlace = (e.target as Element).closest?.("a[href]");
      if (enlace && enlace.getAttribute("target") !== "_blank" && !confirm("Hay cambios sin guardar en Valores generales. ¿Salir igual?")) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", alCerrar);
    document.addEventListener("click", alTocar, true);
    return () => { window.removeEventListener("beforeunload", alCerrar); document.removeEventListener("click", alTocar, true); };
  }, [activo]);
}

function Generales({ config }: { config: Config }) {
  const [d, setD] = useState({ ...config, razones: config.razones.join(", "), lista_clickup: config.lista_clickup ?? "", valor_domingo: config.valor_domingo ?? 0, valor_km: config.valor_km ?? 0 });
  const { ocupado, resultado, setResultado, correr } = useAccion();
  const [sinGuardar, setSinGuardar] = useState(false);
  const cambiar = (x: Partial<typeof d>) => { setD((a) => ({ ...a, ...x })); setSinGuardar(true); setResultado(null); };
  useAvisoAlSalir(sinGuardar);
  return (
    // Los importes avisan recién al salir del campo: con esto cuenta como cambio desde la primera tecla
    <div className="space-y-3" onInput={() => { setSinGuardar(true); setResultado(null); }}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label><span className="label">Valor de cada sábado</span><CampoImporte className="input text-right" moneda valor={d.valor_dia} onCambio={(n) => cambiar({ valor_dia: n ?? 0 })} /></label>
        <label><span className="label">Valor de cada domingo o feriado</span><CampoImporte className="input text-right" moneda valor={d.valor_domingo} onCambio={(n) => cambiar({ valor_domingo: n ?? 0 })} /></label>
        <label><span className="label">Viáticos: valor por km</span><CampoImporte className="input text-right" moneda valor={d.valor_km} onCambio={(n) => cambiar({ valor_km: n ?? 0 })} /></label>
        <label><span className="label">Redondear honorarios a</span><CampoImporte className="input text-right" moneda valor={d.redondeo} onCambio={(n) => cambiar({ redondeo: n ?? 0 })} /></label>
        <label><span className="label">IVA (%)</span><CampoImporte className="input text-right" valor={Math.round(d.iva * 10000) / 100} onCambio={(n) => cambiar({ iva: (n ?? 0) / 100 })} /></label>
        <label><span className="label">Razones sociales (separadas por coma)</span><input className="input" value={d.razones} onChange={(e) => cambiar({ razones: e.target.value })} /></label>
      </div>
      <p className="pt-2 text-sm text-slate-600">
        Los pagos se leen de esta lista de ClickUp: las tareas terminadas o cerradas de las razones sociales de arriba, con el <strong>Año</strong> y el <strong>Mes de Pago</strong> del mes que se calcula. No cuentan Planificación, Presupuesto, Acopios ni Pedido Urgencia.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label><span className="label">Lista Integrador de costos (enlace o ID)</span><input className="input" value={d.lista_clickup} onChange={(e) => cambiar({ lista_clickup: e.target.value })} /></label>
        <label><span className="label">Campo del importe</span><input className="input" value={d.campo_pago} onChange={(e) => cambiar({ campo_pago: e.target.value })} /></label>
        <label><span className="label">Campo de la obra</span><input className="input" value={d.campo_obra} onChange={(e) => cambiar({ campo_obra: e.target.value })} /></label>
        <label><span className="label">Campo de la empresa</span><input className="input" value={d.campo_empresa} onChange={(e) => cambiar({ campo_empresa: e.target.value })} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary" disabled={ocupado} onClick={() => correr(() => guardarConfig(d), () => setSinGuardar(false))}>{ocupado ? "Guardando…" : "Guardar"}</button>
        {sinGuardar && !ocupado && <span className="text-sm font-semibold text-amber-700">Hay cambios sin guardar.</span>}
      </div>
      <Salida r={resultado} />
    </div>
  );
}

function Seccion({ titulo, abierta = false, children }: { titulo: string; abierta?: boolean; children: React.ReactNode }) {
  // Solo cómo arranca: si no, se cerraría sola al guardar
  const [inicial] = useState(abierta);
  return (
    <details open={inicial} className="card">
      <summary className="cursor-pointer text-lg font-semibold">{titulo}</summary>
      <div className="mt-4 space-y-3">{children}</div>
    </details>
  );
}

export function Configuracion({ config, colaboradores, obras, asignaciones }: {
  config: Config; colaboradores: Colaborador[]; obras: ObraHon[]; asignaciones: { colaborador_id: string; obra_id: string }[];
}) {
  return (
    <div className="space-y-4">
      {!colaboradores.length && (
        <p className="card text-slate-600">
          Para empezar, cargá los colaboradores. Después, en <strong>Ajuste del mes</strong>, el honorario base de cada uno. Con el botón de abajo, en Obras, traés todas las de ClickUp para marcar cuáles coordina cada uno.
        </p>
      )}
      <Seccion titulo={`Colaboradores y sus obras (${colaboradores.filter((c) => c.activo).length})`} abierta>
        <Colaboradores lista={colaboradores} {...{ obras, asignaciones }} />
        <details className="rounded-xl border border-slate-200 px-4 py-3"><summary className="cursor-pointer font-semibold text-celeste">+ Agregar colaborador</summary><div className="mt-4"><FormColaborador /></div></details>
      </Seccion>
      <Seccion titulo={`Obras (${obras.filter((o) => o.activa).length})`}>
        <p className="text-sm text-slate-600">Agregá a mano las que no estén en ClickUp. Las que llevan siempre el IVA y la oficina están todos los meses en la planilla, tengan o no pagos.</p>
        <TraerObras />
        {obras.map((o) => (
          <details key={o.id} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">
            <summary className="cursor-pointer">
              <span className={o.activa ? "" : "text-slate-400"}>{o.nombre}</span>
              <span className="ml-2 text-xs text-slate-500">{[o.grupo, o.oficina && "oficina", o.iva && "lleva el IVA", siempreVisible(o) && "todos los meses", !o.activa && "inactiva"].filter(Boolean).join(" · ")}</span>
            </summary>
            <div className="mt-3"><FormObra o={o} /></div>
          </details>
        ))}
        <details className="rounded-xl border border-slate-200 px-4 py-3"><summary className="cursor-pointer font-semibold text-celeste">+ Agregar obra</summary><div className="mt-4"><FormObra /></div></details>
      </Seccion>
      <Seccion titulo="Valores generales"><Generales config={config} /></Seccion>
    </div>
  );
}
