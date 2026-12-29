"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  aCeldas, aFilas, clave, columnasDe, diferencias, nombreMes, pesosDeActividad, proponer, totalPorRazon,
  type Actividad, type Celdas, type Colaborador, type ObraHon, type Prorrateo, type TotalColaborador,
} from "../_lib/calculo";
import { asignarObra, confirmarMes, exportar, guardarPlanilla, reabrirMes, traerActividad, type Resultado } from "../acciones";
import { CampoImporte, miles, pesos, Salida, useAccion } from "./campos";

interface Persona { colaborador: Pick<Colaborador, "id" | "nombre">; razon: string; total: TotalColaborador }

export function Planilla({ periodo, cerrado, personas, obras, conClickUp, razones, campoPago, guardado, actividad, asignaciones }: {
  periodo: string; cerrado: boolean; personas: Persona[]; obras: ObraHon[]; conClickUp: string[]; razones: string[]; campoPago: string;
  guardado: Prorrateo[]; actividad: Actividad[]; asignaciones: { colaborador_id: string; obra_id: string }[];
}) {
  const router = useRouter();
  const { ocupado, resultado, setResultado, correr } = useAccion();
  const [celdas, setCeldas] = useState<Celdas>(() => aCeldas(guardado));
  const [factura, setFactura] = useState<Record<string, string>>(() => Object.fromEntries(personas.map((p) => [p.colaborador.id, p.razon])));
  const [maneja, setManeja] = useState(() => new Set(asignaciones.map((a) => `${a.obra_id}|${a.colaborador_id}`)));
  const [agregadas, setAgregadas] = useState<string[]>([]);
  const [eligiendo, setEligiendo] = useState(false);
  const [sinGuardar, setSinGuardar] = useState(false);
  const [leyendo, setLeyendo] = useState<string | null>(null);

  const columnas = useMemo(() => columnasDe(personas), [personas]);
  const faltan = diferencias(columnas, celdas);
  const deActividad = new Map(actividad.map((a) => [a.obra_id, a]));
  const conImporte = new Set(Object.entries(celdas).filter(([, v]) => v).map(([k]) => k.split("|")[0]));
  const tuvoActividad = (id: string) => { const a = deActividad.get(id); return !!a && (a.cantidad > 0 || a.monto > 0); };
  const visibles = obras.filter((o) => conImporte.has(o.id) || agregadas.includes(o.id) || (o.activa && (o.fija || tuvoActividad(o.id))));
  const ocultas = obras.filter((o) => o.activa && !visibles.includes(o));
  const todasLasRazones = [...new Set([...razones, ...Object.values(factura)])];
  const porObra = Object.fromEntries(visibles.map((o) => [o.id, totalPorRazon(o.id, columnas, celdas, factura)]));
  const totalRazon = (r: string) => visibles.reduce((a, o) => a + (porObra[o.id][r] ?? 0), 0);
  const leida = actividad.length ? new Date(Math.max(...actividad.map((a) => new Date(a.actualizado_at).getTime()))) : null;

  if (!personas.length) return <p className="card text-slate-600">Primero guardá los honorarios base de {nombreMes(periodo).toLowerCase()} en la pestaña 1.</p>;

  const poner = (k: string, v: number | null) => {
    setCeldas((c) => ({ ...c, [k]: v ?? 0 }));
    setSinGuardar(true);
  };

  /** Reparte de nuevo a los elegidos; el IVA sigue la misma proporción que su honorario. */
  function recomendar(quienes: Persona[], asignadas = maneja) {
    const pesosObra = pesosDeActividad(actividad);
    const sinReparto: string[] = [];
    const nuevas = { ...celdas };
    for (const p of quienes) {
      const id = p.colaborador.id;
      const suyas = obras.filter((o) => o.activa && asignadas.has(`${o.id}|${id}`));
      const reparto = proponer(p.total.neto, suyas, pesosObra);
      if (!Object.keys(reparto).length) {
        if (p.total.neto > 0) sinReparto.push(p.colaborador.nombre);
        continue;
      }
      for (const k of Object.keys(nuevas)) if (k.split("|")[1] === id) delete nuevas[k];
      for (const [obra, v] of Object.entries(reparto)) nuevas[clave(obra, id, "honorario")] = v;
      if (p.total.iva)
        for (const [obra, v] of Object.entries(proponer(p.total.iva, suyas, new Map(Object.entries(reparto))))) nuevas[clave(obra, id, "iva")] = v;
    }
    setCeldas(nuevas);
    setSinGuardar(true);
    setResultado({
      ok: true,
      mensaje: "Reparto recomendado listo. Revisalo y guardalo.",
      avisos: sinReparto.length ? [`Sin recomendación, porque ninguna de sus obras tuvo actividad: ${sinReparto.join(", ")}. Quedaron como estaban.`] : [],
    });
  }

  async function leerClickUp() {
    const avisos: string[] = [];
    let error: Resultado | null = null;
    setResultado(null);
    for (let i = 0; i < conClickUp.length && !error; i += 5) {
      setLeyendo(`Leyendo ClickUp: ${i} de ${conClickUp.length} obras…`);
      const r = await traerActividad(periodo, conClickUp.slice(i, i + 5)).catch(() => ({ ok: false, mensaje: "No se pudo conectar. Probá de nuevo." }) as Resultado);
      if (r.ok) avisos.push(...(r.avisos ?? []));
      else error = r;
    }
    setLeyendo(null);
    setResultado(error ?? { ok: true, mensaje: `Actividad leída de ${conClickUp.length - avisos.length} obras.`, avisos });
    router.refresh();
  }

  const guardar = () => guardarPlanilla(periodo, aFilas(celdas), factura);
  const trabajando = ocupado || !!leyendo;
  const TH = "px-2 py-2 align-bottom text-xs font-semibold text-slate-600";
  const fija = "sticky left-0 z-10 bg-panel";

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-2">
        {cerrado ? (
          <>
            <span className="mr-2 font-semibold text-emerald-700">✓ Planilla confirmada</span>
            <button type="button" className="btn-secondary" disabled={trabajando} onClick={() => correr(() => reabrirMes(periodo))}>Reabrir para modificar</button>
          </>
        ) : (
          <>
            <button type="button" className="btn-secondary" disabled={trabajando || !conClickUp.length} onClick={leerClickUp}>{leyendo ?? "1. Traer actividad de ClickUp"}</button>
            <button type="button" className="btn-secondary" disabled={trabajando} onClick={() => { if (!conImporte.size || confirm("Se reemplaza el reparto actual por el recomendado. ¿Seguir?")) recomendar(personas); }}>2. Recomendar reparto</button>
            <button type="button" className="btn-secondary" disabled={trabajando || !sinGuardar} onClick={() => correr(guardar, () => setSinGuardar(false))}>3. Guardar</button>
            <button
              type="button" className="btn-primary" disabled={trabajando || !!faltan.length}
              title={faltan.length ? "Primero tiene que cerrar el reparto de todos" : undefined}
              onClick={() => correr(async () => { const r = await guardar(); return r.ok ? confirmarMes(periodo) : r; }, () => setSinGuardar(false))}
            >
              4. Confirmar planilla
            </button>
            <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={eligiendo} onChange={(e) => setEligiendo(e.target.checked)} />Cambiar qué obras maneja cada uno</label>
          </>
        )}
      </div>
      {!cerrado && !conClickUp.length && (
        <p className="text-sm text-amber-700">Ninguna obra está vinculada con ClickUp todavía. Vinculalas en Ajuste mensual &gt; Configuración &gt; Obras.</p>
      )}
      {sinGuardar && <p className="text-sm font-semibold text-amber-700">Hay cambios sin guardar.</p>}
      <Salida r={resultado} />
      {!cerrado && faltan.length > 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Falta cerrar: {faltan.map((f) => `${f.columna.nombre} (${f.falta > 0 ? "faltan" : "sobran"} ${pesos(Math.abs(f.falta))})`).join(", ")}.
        </p>
      )}
      {cerrado && <Exportar periodo={periodo} personas={personas} />}

      <div className="max-h-[75vh] overflow-auto rounded-2xl border border-slate-200 bg-panel">
        <table className="text-sm">
          <thead className="sticky top-0 z-20 bg-panel shadow-[0_1px_0_var(--color-slate-300)]">
            <tr>
              <th className={`${TH} ${fija} min-w-64 text-left`}>
                Obra
                <span className="block font-normal text-slate-500">{leida ? `Actividad leída el ${leida.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}` : "Actividad sin leer"}</span>
              </th>
              <th className={`${TH} text-right`}>Actividad</th>
              {todasLasRazones.map((r) => <th key={r} className={`${TH} text-right text-celeste`}>{r}</th>)}
              {columnas.map((c) => (
                <th key={c.clave} className={`${TH} min-w-32 text-right`}>
                  {c.nombre}
                  <span className="mt-1 block text-slate-900">{pesos(c.total)}</span>
                  {c.concepto === "honorario" ? (
                    <select
                      aria-label={`A quién factura ${c.nombre}`} className="input mt-1 px-1 py-0.5 text-xs" disabled={cerrado} value={factura[c.colaborador_id]}
                      onChange={(e) => { setFactura((f) => ({ ...f, [c.colaborador_id]: e.target.value })); setSinGuardar(true); }}
                    >
                      {todasLasRazones.map((r) => <option key={r}>{r}</option>)}
                    </select>
                  ) : <span className="mt-1 block py-0.5 font-normal text-slate-500">{factura[c.colaborador_id]}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visibles.map((o) => {
              const a = deActividad.get(o.id);
              return (
                <tr key={o.id}>
                  <th scope="row" className={`${fija} px-2 py-1 text-left font-medium`}>{o.nombre}<span className="block text-xs font-normal text-slate-500">{o.grupo}</span></th>
                  <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-500" title={a ? Object.entries(a.detalle).map(([k, n]) => `${k}: ${n}`).join("\n") : `Tareas del mes con el campo "${campoPago}" completo`}>
                    {!a ? "—" : a.monto > 0 ? pesos(a.monto) : miles(a.cantidad)}
                  </td>
                  {todasLasRazones.map((r) => <td key={r} className="whitespace-nowrap px-2 py-1 text-right font-semibold tabular-nums">{porObra[o.id][r] ? miles(porObra[o.id][r]) : "—"}</td>)}
                  {columnas.map((c) => {
                    const k = clave(o.id, c.colaborador_id, c.concepto);
                    const par = `${o.id}|${c.colaborador_id}`;
                    const suya = maneja.has(par);
                    if (eligiendo && !cerrado)
                      return (
                        <td key={c.clave} className="px-2 py-1 text-center">
                          {c.concepto === "honorario" && (
                            <input
                              type="checkbox" className="h-4 w-4" checked={suya} disabled={trabajando} aria-label={`${c.nombre} maneja ${o.nombre}`}
                              onChange={(e) => {
                                const si = e.target.checked;
                                const cambiar = (agregar: boolean) => setManeja((m) => { const n = new Set(m); if (agregar) n.add(par); else n.delete(par); return n; });
                                cambiar(si);
                                correr(async () => { const r = await asignarObra(c.colaborador_id, o.id, si); if (!r.ok) cambiar(!si); return r; });
                              }}
                            />
                          )}
                        </td>
                      );
                    return (
                      <td key={c.clave} className={`px-1 py-1 text-right tabular-nums ${suya ? "bg-celeste/10" : ""}`}>
                        {cerrado ? <span className="px-1">{celdas[k] ? miles(celdas[k]) : "—"}</span> : (
                          <CampoImporte aria-label={`${c.nombre} en ${o.nombre}`} className="input min-w-28 px-2 py-1 text-right" valor={celdas[k] || null} onCambio={(v) => poner(k, v)} />
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="sticky bottom-0 z-20 bg-panel font-bold shadow-[0_-1px_0_var(--color-slate-300)]">
            <tr>
              <th scope="row" className={`${fija} px-2 py-2 text-left`}>Total repartido</th><td />
              {todasLasRazones.map((r) => <td key={r} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{miles(totalRazon(r))}</td>)}
              {columnas.map((c) => {
                const falta = faltan.find((f) => f.columna.clave === c.clave)?.falta ?? 0;
                return <td key={c.clave} className={`whitespace-nowrap px-2 py-2 text-right tabular-nums ${falta ? "text-amber-700" : "text-emerald-700"}`}>{miles(c.total - falta)}</td>;
              })}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm text-slate-500">
        <span><span className="mr-1 inline-block h-3 w-3 rounded bg-celeste/30 align-middle" />Obra que maneja ese colaborador</span>
        {!cerrado && ocultas.length > 0 && (
          <select aria-label="Agregar otra obra" className="input w-auto" value="" onChange={(e) => setAgregadas((a) => [...a, e.target.value])}>
            <option value="">+ Agregar una obra sin actividad…</option>
            {ocultas.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        )}
      </div>
    </div>
  );
}

function Exportar({ periodo, personas }: { periodo: string; personas: Persona[] }) {
  const { ocupado, resultado, correr } = useAccion();
  const [quien, setQuien] = useState("planilla");
  const ids = personas.map((p) => p.colaborador.id);
  const pedir = (formato: "pdf" | "xlsx") => correr(() => exportar(periodo, formato, quien === "planilla" ? "planilla" : quien === "todos" ? ids : [quien]));
  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Exportar</span>
        <select aria-label="Qué exportar" className="input w-auto" value={quien} onChange={(e) => setQuien(e.target.value)}>
          <option value="planilla">Planilla entera</option>
          <option value="todos">Extracto de todos (un archivo por colaborador)</option>
          {personas.map((p) => <option key={p.colaborador.id} value={p.colaborador.id}>Extracto de {p.colaborador.nombre}</option>)}
        </select>
        <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => pedir("pdf")}>PDF</button>
        <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => pedir("xlsx")}>Excel</button>
        {ocupado && <span className="text-sm text-slate-500">Armando…</span>}
      </div>
      <Salida r={resultado} />
    </div>
  );
}
