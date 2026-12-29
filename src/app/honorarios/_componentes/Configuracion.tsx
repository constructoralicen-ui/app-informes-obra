"use client";

import { useActionState, useState } from "react";
import { nombreMes, pesosDeActividad, proponer, type Actividad, type Colaborador, type Config, type ObraHon } from "../_lib/calculo";
import { guardarColaborador, guardarConfig, guardarObra, guardarObrasDe } from "../acciones";
import { CampoImporte, pesos, Salida, useAccion } from "./campos";

const Casilla = ({ nombre, texto, marcada }: { nombre: string; texto: string; marcada: boolean }) => (
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={nombre} defaultChecked={marcada} className="h-4 w-4" />{texto}</label>
);

function FormColaborador({ c, razones }: { c?: Colaborador; razones: string[] }) {
  const [r, accion, ocupado] = useActionState(guardarColaborador, null);
  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="id" value={c?.id ?? ""} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">Nombre</span><input name="nombre" className="input" defaultValue={c?.nombre} required /></label>
        <label><span className="label">Puesto</span><input name="puesto" className="input" defaultValue={c?.puesto ?? ""} /></label>
        <label><span className="label">Factura a</span>
          <select name="razon_social" className="input" defaultValue={c?.razon_social ?? razones[0]}>
            {[...new Set([...razones, ...(c ? [c.razon_social] : [])])].map((x) => <option key={x}>{x}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Casilla nombre="ajusta" texto="Tiene ajuste mensual" marcada={c?.ajusta ?? true} />
        <Casilla nombre="iva" texto="Factura con IVA" marcada={c?.iva ?? false} />
        {c && <Casilla nombre="activo" texto="Activo" marcada={c.activo} />}
        <button className="btn-secondary px-3 py-1.5" disabled={ocupado}>{c ? "Guardar" : "Agregar"}</button>
      </div>
      <Salida r={r} />
    </form>
  );
}

/** Qué obras maneja un colaborador, con lo que le tocaría a cada una este mes. Se guardan todas juntas con el botón. */
function ObrasDe({ c, obras, asignadas, periodo, costo, pagos }: { c: Colaborador; obras: ObraHon[]; asignadas: Set<string>; periodo: string; costo: number; pagos: Map<string, number> }) {
  const { ocupado, resultado, setResultado, correr } = useAccion();
  const [buscar, setBuscar] = useState("");
  const [elegidas, setElegidas] = useState(asignadas);
  const agregar = [...elegidas].filter((id) => !asignadas.has(id));
  const quitar = [...asignadas].filter((id) => !elegidas.has(id));
  const cambios = agregar.length + quitar.length;
  const reparto = proponer(costo, obras.filter((o) => o.activa && elegidas.has(o.id)), pagos);
  const lista = obras.filter((o) => (o.activa || asignadas.has(o.id)) && o.nombre.toLowerCase().includes(buscar.toLowerCase()));
  const mes = nombreMes(periodo).toLowerCase();
  return (
    <fieldset className="space-y-3">
      <legend className="label">Obras que maneja ({elegidas.size})</legend>
      {!obras.length && <p className="text-sm text-slate-500">Todavía no hay obras cargadas.</p>}
      <p className="text-sm text-slate-600">
        {!costo ? `Todavía no tiene honorario cargado en ${mes}, así que no se puede calcular cuánto va a cada obra.`
          : Object.keys(reparto).length ? <>Honorario de {mes}: <strong>{pesos(costo)}</strong>. Al lado de cada obra, lo que le tocaría según los pagos del mes. Los importes finales se confirman en la planilla.</>
          : `Honorario de ${mes}: ${pesos(costo)}. Ninguna de las obras marcadas tiene pagos en el mes, así que no hay reparto recomendado.`}
      </p>
      <input className="input max-w-sm" placeholder="Buscar obra…" aria-label="Buscar obra" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
      <div className="grid gap-x-8 gap-y-1 lg:grid-cols-2">
        {lista.map((o) => (
          <label key={o.id} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={elegidas.has(o.id)} disabled={ocupado}
              onChange={(e) => {
                const si = e.target.checked;
                setResultado(null);
                setElegidas((x) => { const n = new Set(x); if (si) n.add(o.id); else n.delete(o.id); return n; });
              }}
            />
            <span className="min-w-0 flex-1">{o.nombre}</span>
            {reparto[o.id] ? <span className="font-semibold tabular-nums">{pesos(reparto[o.id])}</span> : elegidas.has(o.id) && <span className="text-slate-400">sin pagos</span>}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn-primary px-3 py-1.5" disabled={ocupado || !cambios} onClick={() => correr(() => guardarObrasDe([{ colaborador_id: c.id, agregar, quitar }]))}>
          {ocupado ? "Guardando…" : "Confirmar obras"}
        </button>
        {cambios > 0 && !ocupado && (
          <>
            <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => setElegidas(asignadas)}>Descartar</button>
            <span className="text-sm font-semibold text-amber-700">{cambios === 1 ? "1 cambio sin confirmar" : `${cambios} cambios sin confirmar`}</span>
          </>
        )}
      </div>
      <Salida r={resultado} />
    </fieldset>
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
        {o && <Casilla nombre="activa" texto="Activa" marcada={o.activa} />}
        <button className="btn-secondary px-3 py-1.5" disabled={ocupado}>{o ? "Guardar" : "Agregar"}</button>
      </div>
      <Salida r={r} />
    </form>
  );
}

function Generales({ config }: { config: Config }) {
  const [d, setD] = useState({ ...config, razones: config.razones.join(", "), lista_clickup: config.lista_clickup ?? "" });
  const { ocupado, resultado, correr } = useAccion();
  const cambiar = (x: Partial<typeof d>) => setD((a) => ({ ...a, ...x }));
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label><span className="label">Valor del sábado, domingo o feriado</span><CampoImporte className="input text-right" moneda valor={d.valor_dia} onCambio={(n) => cambiar({ valor_dia: n ?? 0 })} /></label>
        <label><span className="label">Redondear honorarios a</span><CampoImporte className="input text-right" moneda valor={d.redondeo} onCambio={(n) => cambiar({ redondeo: n ?? 0 })} /></label>
        <label><span className="label">IVA (%)</span><CampoImporte className="input text-right" valor={Math.round(d.iva * 10000) / 100} onCambio={(n) => cambiar({ iva: (n ?? 0) / 100 })} /></label>
        <label><span className="label">Razones sociales (separadas por coma)</span><input className="input" value={d.razones} onChange={(e) => cambiar({ razones: e.target.value })} /></label>
      </div>
      <p className="pt-2 text-sm text-slate-600">
        Los pagos de cada mes se leen de esta lista de ClickUp: los que tienen fecha de creación en el mes y son de las razones sociales de arriba.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label><span className="label">Lista Integrador de costos (enlace o ID)</span><input className="input" value={d.lista_clickup} onChange={(e) => cambiar({ lista_clickup: e.target.value })} /></label>
        <label><span className="label">Campo del importe</span><input className="input" value={d.campo_pago} onChange={(e) => cambiar({ campo_pago: e.target.value })} /></label>
        <label><span className="label">Campo de la obra</span><input className="input" value={d.campo_obra} onChange={(e) => cambiar({ campo_obra: e.target.value })} /></label>
        <label><span className="label">Campo de la empresa</span><input className="input" value={d.campo_empresa} onChange={(e) => cambiar({ campo_empresa: e.target.value })} /></label>
      </div>
      <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => correr(() => guardarConfig(d))}>Guardar</button>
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

export function Configuracion({ config, colaboradores, obras, asignaciones, periodo, costos, actividad }: {
  config: Config; colaboradores: Colaborador[]; obras: ObraHon[]; asignaciones: { colaborador_id: string; obra_id: string }[];
  periodo: string; costos: Record<string, number>; actividad: Actividad[];
}) {
  const pagos = pesosDeActividad(actividad);
  return (
    <div className="space-y-4">
      {!colaboradores.length && (
        <p className="card text-slate-600">
          Para empezar, cargá los colaboradores. Después, en <strong>Ajuste del mes</strong>, el honorario base de cada uno. Las obras se agregan solas al traer los pagos de ClickUp en la planilla, y ahí mismo se marca quién maneja cada una.
        </p>
      )}
      <Seccion titulo={`Colaboradores y sus obras (${colaboradores.filter((c) => c.activo).length})`} abierta>
        {colaboradores.map((c) => {
          const asignadas = new Set(asignaciones.filter((a) => a.colaborador_id === c.id).map((a) => a.obra_id));
          return (
            <details key={c.id} className="rounded-xl border border-slate-200 px-4 py-3">
              <summary className="cursor-pointer">
                <span className={`font-semibold ${c.activo ? "" : "text-slate-400"}`}>{c.nombre}</span>
                <span className="ml-2 text-sm text-slate-500">{[c.puesto, c.razon_social, `${asignadas.size} obras`, !c.activo && "inactivo"].filter(Boolean).join(" · ")}</span>
              </summary>
              <div className="mt-4 space-y-5">
                <FormColaborador c={c} razones={config.razones} />
                <ObrasDe {...{ c, obras, asignadas, periodo, pagos }} costo={costos[c.id] ?? 0} />
              </div>
            </details>
          );
        })}
        <details className="rounded-xl border border-slate-200 px-4 py-3"><summary className="cursor-pointer font-semibold text-celeste">+ Agregar colaborador</summary><div className="mt-4"><FormColaborador razones={config.razones} /></div></details>
      </Seccion>
      <Seccion titulo={`Obras (${obras.filter((o) => o.activa).length})`}>
        <p className="text-sm text-slate-600">Las que tienen pagos en ClickUp se agregan solas desde la planilla. Agregá a mano las demás, por ejemplo la oficina.</p>
        {obras.map((o) => (
          <details key={o.id} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">
            <summary className="cursor-pointer">
              <span className={o.activa ? "" : "text-slate-400"}>{o.nombre}</span>
              <span className="ml-2 text-xs text-slate-500">{[o.grupo, o.fija && "todos los meses", !o.activa && "inactiva"].filter(Boolean).join(" · ")}</span>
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
