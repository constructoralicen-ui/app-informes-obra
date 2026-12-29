"use client";

import { useActionState, useState } from "react";
import type { Colaborador, Config, ObraHon } from "../_lib/calculo";
import { asignarObra, guardarColaborador, guardarConfig, guardarObra, importarPlanilla, traerObras } from "../acciones";
import { CampoImporte, Salida, useAccion } from "./campos";

interface ObraApp { id: string; nombre: string; clickup_list_id: string | null }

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

/** Qué obras maneja un colaborador: cada casilla se guarda al tocarla. */
function ObrasDe({ c, obras, asignadas }: { c: Colaborador; obras: ObraHon[]; asignadas: Set<string> }) {
  const { ocupado, resultado, correr } = useAccion();
  const [buscar, setBuscar] = useState("");
  const lista = obras.filter((o) => (o.activa || asignadas.has(o.id)) && o.nombre.toLowerCase().includes(buscar.toLowerCase()));
  return (
    <fieldset className="space-y-2" disabled={ocupado}>
      <legend className="label">Obras que maneja</legend>
      <input className="input max-w-sm" placeholder="Buscar obra…" aria-label="Buscar obra" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2 xl:grid-cols-3">
        {lista.map((o) => (
          <label key={o.id} className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={asignadas.has(o.id)} onChange={(e) => { const si = e.target.checked; correr(() => asignarObra(c.id, o.id, si)); }} />
            {o.nombre}
          </label>
        ))}
      </div>
      {resultado && !resultado.ok && <Salida r={resultado} />}
    </fieldset>
  );
}

function FormObra({ o, obrasApp }: { o?: ObraHon; obrasApp: ObraApp[] }) {
  const [r, accion, ocupado] = useActionState(guardarObra, null);
  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="id" value={o?.id ?? ""} />
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">Nombre</span><input name="nombre" className="input" defaultValue={o?.nombre} required /></label>
        <label><span className="label">Cliente</span><input name="grupo" className="input" defaultValue={o?.grupo ?? ""} /></label>
        <label><span className="label">Obra de la app (de ahí sale su lista de ClickUp)</span>
          <select name="obra_id" className="input" defaultValue={o?.obra_id ?? ""}>
            <option value="">Sin vincular</option>
            {obrasApp.map((x) => <option key={x.id} value={x.id}>{x.nombre}{!x.clickup_list_id && " (sin lista de ClickUp)"}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Casilla nombre="fija" texto="Mostrar todos los meses, aunque no tenga actividad" marcada={o?.fija ?? false} />
        {o && <Casilla nombre="activa" texto="Activa" marcada={o.activa} />}
        <button className="btn-secondary px-3 py-1.5" disabled={ocupado}>{o ? "Guardar" : "Agregar"}</button>
      </div>
      <Salida r={r} />
    </form>
  );
}

function Generales({ config }: { config: Config }) {
  const [d, setD] = useState({ ...config, razones: config.razones.join(", ") });
  const { ocupado, resultado, correr } = useAccion();
  const cambiar = (x: Partial<typeof d>) => setD((a) => ({ ...a, ...x }));
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label><span className="label">Valor del sábado, domingo o feriado ($)</span><CampoImporte className="input text-right" valor={d.valor_dia} onCambio={(n) => cambiar({ valor_dia: n ?? 0 })} /></label>
        <label><span className="label">Redondear honorarios a ($)</span><CampoImporte className="input text-right" valor={d.redondeo} onCambio={(n) => cambiar({ redondeo: n ?? 0 })} /></label>
        <label><span className="label">IVA (%)</span><CampoImporte className="input text-right" valor={Math.round(d.iva * 10000) / 100} onCambio={(n) => cambiar({ iva: (n ?? 0) / 100 })} /></label>
        <label><span className="label">Razones sociales (separadas por coma)</span><input className="input" value={d.razones} onChange={(e) => cambiar({ razones: e.target.value })} /></label>
        <label><span className="label">Campo de ClickUp que mide la actividad</span><input className="input" value={d.campo_pago} onChange={(e) => cambiar({ campo_pago: e.target.value })} /></label>
        <label><span className="label">Una tarea cuenta en el mes de su</span>
          <select className="input" value={d.fecha_actividad} onChange={(e) => cambiar({ fecha_actividad: e.target.value as Config["fecha_actividad"] })}>
            <option value="creacion">fecha de creación</option>
            <option value="vencimiento">fecha límite</option>
            <option value="cierre">fecha de cierre</option>
            <option value="actualizacion">última modificación</option>
          </select>
        </label>
      </div>
      <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => correr(() => guardarConfig(d))}>Guardar</button>
      <Salida r={resultado} />
    </div>
  );
}

function Importar() {
  const [r, accion, ocupado] = useActionState(importarPlanilla, null);
  return (
    <form action={accion} className="space-y-3">
      <p className="text-sm text-slate-600">
        Carga los colaboradores, sus obras, los honorarios de cada mes y las novedades y el prorrateo del último. Los meses que ya están en la app no se modifican.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" name="archivo" accept=".xlsx,.xlsm" required aria-label="Planilla de honorarios" className="input w-auto" />
        <button className="btn-primary" disabled={ocupado}>{ocupado ? "Importando…" : "Importar planilla"}</button>
      </div>
      <Salida r={r} />
    </form>
  );
}

function Seccion({ titulo, abierta = false, children }: { titulo: string; abierta?: boolean; children: React.ReactNode }) {
  // Solo cómo arranca: si no, al terminar de importar se cerraría y no se vería cómo salió
  const [inicial] = useState(abierta);
  return (
    <details open={inicial} className="card">
      <summary className="cursor-pointer text-lg font-semibold">{titulo}</summary>
      <div className="mt-4 space-y-3">{children}</div>
    </details>
  );
}

export function Configuracion({ config, colaboradores, obras, asignaciones, obrasApp, hayMeses }: {
  config: Config; colaboradores: Colaborador[]; obras: ObraHon[]; asignaciones: { colaborador_id: string; obra_id: string }[]; obrasApp: ObraApp[]; hayMeses: boolean;
}) {
  const traer = useAccion();
  const conLista = (o: ObraHon) => !!obrasApp.find((x) => x.id === o.obra_id)?.clickup_list_id;
  return (
    <div className="space-y-4">
      <Seccion titulo="Importar mi planilla de Excel" abierta={!hayMeses}><Importar /></Seccion>
      <Seccion titulo={`Colaboradores y sus obras (${colaboradores.filter((c) => c.activo).length})`} abierta={hayMeses}>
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
                <ObrasDe {...{ c, obras, asignadas }} />
              </div>
            </details>
          );
        })}
        <details className="rounded-xl border border-slate-200 px-4 py-3"><summary className="cursor-pointer font-semibold text-celeste">+ Agregar colaborador</summary><div className="mt-4"><FormColaborador razones={config.razones} /></div></details>
      </Seccion>
      <Seccion titulo={`Obras (${obras.filter((o) => o.activa).length})`}>
        <p className="text-sm text-slate-600">{obras.filter((o) => o.activa && conLista(o)).length} tienen lista de ClickUp: de esas se puede leer la actividad del mes.</p>
        <button type="button" className="btn-secondary" disabled={traer.ocupado} onClick={() => traer.correr(traerObras)}>Traer y vincular las obras de la app</button>
        <Salida r={traer.resultado} />
        {obras.map((o) => (
          <details key={o.id} className="rounded-xl border border-slate-200 px-4 py-2 text-sm">
            <summary className="cursor-pointer">
              <span className={o.activa ? "" : "text-slate-400"}>{o.nombre}</span>
              <span className={`ml-2 text-xs ${conLista(o) ? "text-emerald-700" : "text-slate-500"}`}>{conLista(o) ? "✓ con ClickUp" : "sin ClickUp"}{o.fija && " · fija"}</span>
            </summary>
            <div className="mt-3"><FormObra o={o} obrasApp={obrasApp} /></div>
          </details>
        ))}
        <details className="rounded-xl border border-slate-200 px-4 py-3"><summary className="cursor-pointer font-semibold text-celeste">+ Agregar obra</summary><div className="mt-4"><FormObra obrasApp={obrasApp} /></div></details>
      </Seccion>
      <Seccion titulo="Valores generales"><Generales config={config} /></Seccion>
    </div>
  );
}
