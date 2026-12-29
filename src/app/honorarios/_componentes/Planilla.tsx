"use client";

import { useMemo, useState } from "react";
import {
  aCeldas, aFilas, clave, columnasDe, conIva, diferencias, nombreMes, pesosDeActividad, proponer, totalPorRazon,
  type Actividad, type Celdas, type Colaborador, type ObraHon, type Prorrateo, type TotalColaborador,
} from "../_lib/calculo";
import { confirmarMes, exportar, guardarPlanilla, ordenar, reabrirMes, traerActividad } from "../acciones";
import { CampoImporte, pesos, Salida, useAccion } from "./campos";

interface Persona { colaborador: Pick<Colaborador, "id" | "nombre" | "puesto">; razon: string; total: TotalColaborador }

export function Planilla({ periodo, cerrado, personas: recibidas, obras, conClickUp, razones, guardado, actividad, asignaciones, ivaPrevio }: {
  periodo: string; cerrado: boolean; personas: Persona[]; obras: ObraHon[]; conClickUp: boolean; razones: string[];
  guardado: Prorrateo[]; actividad: Actividad[]; asignaciones: { colaborador_id: string; obra_id: string }[];
  ivaPrevio: { colaborador_id: string; obra_id: string }[];
}) {
  const { ocupado, resultado, setResultado, correr } = useAccion();
  const [escritas, setCeldas] = useState<Celdas>(() => aCeldas(guardado));
  const [orden, setOrden] = useState<string[] | null>(null);
  const [arrastrada, setArrastrada] = useState<string | null>(null);
  const personas = useMemo(
    () => (orden ? [...recibidas].sort((a, b) => orden.indexOf(a.colaborador.id) - orden.indexOf(b.colaborador.id)) : recibidas),
    [recibidas, orden],
  );
  // Qué obras llevan el IVA de cada uno: las guardadas en este mes o, si todavía no hay, las de la última vez
  const [llevanIva, setLlevanIva] = useState(() => {
    const guardadas = guardado.filter((f) => f.concepto === "iva");
    const previas = ivaPrevio.filter((f) => !guardadas.some((g) => g.colaborador_id === f.colaborador_id) && obras.some((o) => o.id === f.obra_id && o.activa));
    return new Set([...guardadas, ...previas].map((f) => `${f.obra_id}|${f.colaborador_id}`));
  });
  // Lo confirmado se muestra tal como quedó
  const celdas = useMemo(() => (cerrado ? escritas : conIva(escritas, personas, llevanIva)), [cerrado, escritas, personas, llevanIva]);
  const [factura, setFactura] = useState<Record<string, string>>(() => Object.fromEntries(personas.map((p) => [p.colaborador.id, p.razon])));
  const [maneja, setManeja] = useState(() => new Set(asignaciones.map((a) => `${a.obra_id}|${a.colaborador_id}`)));
  const [agregadas, setAgregadas] = useState<string[]>([]);
  /** Cómo estaba todo al empezar a elegir obras, para poder descartarlo. */
  const [antes, setAntes] = useState<{ escritas: Celdas; maneja: Set<string>; llevanIva: Set<string>; sinGuardar: boolean } | null>(null);
  const eligiendo = !!antes;
  const [sinGuardar, setSinGuardar] = useState(false);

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

  /** Marca o desmarca una obra y vuelve a repartir a ese colaborador. Nada se guarda hasta confirmar. */
  function marcar(p: Persona, obra: string, si: boolean) {
    const id = p.colaborador.id;
    const n = new Set(maneja);
    if (si) n.add(`${obra}|${id}`);
    else n.delete(`${obra}|${id}`);
    setManeja(n);
    const reparto = proponer(p.total.costo, obras.filter((o) => o.activa && n.has(`${o.id}|${id}`)), pesosDeActividad(actividad));
    setCeldas((c) => {
      const hay = Object.keys(reparto).length > 0;
      const quedan = Object.fromEntries(Object.entries(c).filter(([k]) => !(hay ? k.endsWith(`|${id}|honorario`) : !si && k === clave(obra, id, "honorario"))));
      for (const [o, v] of Object.entries(reparto)) quedan[clave(o, id, "honorario")] = v;
      return quedan;
    });
    setSinGuardar(true);
  }

  function marcarIva(par: string, si: boolean) {
    setLlevanIva((m) => { const n = new Set(m); if (si) n.add(par); else n.delete(par); return n; });
    setSinGuardar(true);
  }

  function empezarAElegir() {
    // Las filas que se ven ahora se quedan aunque se desmarquen
    setAgregadas(visibles.map((o) => o.id));
    setAntes({ escritas, maneja, llevanIva, sinGuardar });
    setResultado(null);
  }
  function descartar() {
    if (antes) { setCeldas(antes.escritas); setManeja(antes.maneja); setLlevanIva(antes.llevanIva); setSinGuardar(antes.sinGuardar); }
    setAntes(null);
  }

  /** Mueve a un colaborador al lugar de otro; se guarda solo y sin frenar la planilla. */
  function mover(id: string, destino: string | undefined) {
    if (!destino || id === destino) return;
    const ids = personas.map((p) => p.colaborador.id);
    const [de, a] = [ids.indexOf(id), ids.indexOf(destino)];
    ids.splice(a, 0, ...ids.splice(de, 1));
    setOrden(ids);
    guardarOrden(ids);
  }
  async function guardarOrden(ids: string[]) {
    const r = await ordenar(ids).catch(() => ({ ok: false, mensaje: "No se pudo guardar el orden. Probá de nuevo." }));
    if (!r.ok) setResultado(r);
  }

  /** Reparte de nuevo a los elegidos. */
  function recomendar(quienes: Persona[]) {
    const pesosObra = pesosDeActividad(actividad);
    const sinReparto: string[] = [];
    const nuevas = { ...celdas };
    for (const p of quienes) {
      const id = p.colaborador.id;
      const suyas = obras.filter((o) => o.activa && maneja.has(`${o.id}|${id}`));
      const reparto = proponer(p.total.costo, suyas, pesosObra);
      if (!Object.keys(reparto).length) {
        if (p.total.costo > 0) sinReparto.push(p.colaborador.nombre);
        continue;
      }
      for (const k of Object.keys(nuevas)) if (k.split("|")[1] === id) delete nuevas[k];
      for (const [obra, v] of Object.entries(reparto)) nuevas[clave(obra, id, "honorario")] = v;
    }
    setCeldas(nuevas);
    setSinGuardar(true);
    setResultado({
      ok: true,
      mensaje: "Reparto recomendado listo. Revisalo y guardalo.",
      avisos: sinReparto.length ? [`Sin recomendación, porque ninguna de las obras que manejan tuvo pagos: ${sinReparto.join(", ")}. Quedaron como estaban.`] : [],
    });
  }

  const cambiosDeObras = () => {
    const previas = new Set(asignaciones.map((a) => `${a.obra_id}|${a.colaborador_id}`));
    return personas.map(({ colaborador: { id } }) => {
      const de = (x: Set<string>, y: Set<string>) => [...x].filter((k) => k.endsWith(`|${id}`) && !y.has(k)).map((k) => k.split("|")[0]);
      return { colaborador_id: id, agregar: de(maneja, previas), quitar: de(previas, maneja) };
    }).filter((c) => c.agregar.length || c.quitar.length);
  };
  const guardar = () => guardarPlanilla(periodo, aFilas(celdas), factura, cambiosDeObras());
  const trabajando = ocupado;
  const sinObrasDeIva = personas.filter((p) => p.total.iva && ![...llevanIva].some((k) => k.endsWith(`|${p.colaborador.id}`)));
  const ids = personas.map((p) => p.colaborador.id);
  const puestos = new Map(personas.map((p) => [p.colaborador.id, p.colaborador.puesto]));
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
        ) : eligiendo ? (
          <>
            <button type="button" className="btn-primary" disabled={trabajando} onClick={() => correr(guardar, () => { setSinGuardar(false); setAntes(null); })}>{trabajando ? "Guardando…" : "Confirmar obras"}</button>
            <button type="button" className="btn-secondary" disabled={trabajando} onClick={descartar}>Descartar</button>
            <span className="min-w-0 flex-1 text-sm text-slate-600">Marcá las obras que maneja cada uno y, en las columnas de IVA, las que lo llevan. Los importes se recalculan al marcar. Se guarda todo junto al confirmar.</span>
          </>
        ) : (
          <>
            <button type="button" className="btn-secondary" disabled={trabajando || !conClickUp} onClick={() => correr(() => traerActividad(periodo))}>1. Traer pagos de ClickUp</button>
            <button type="button" className="btn-secondary" disabled={trabajando} onClick={() => { if (!conImporte.size || confirm("Se reemplaza el reparto actual por el recomendado. ¿Seguir?")) recomendar(personas); }}>2. Recomendar reparto</button>
            <button type="button" className="btn-secondary" disabled={trabajando || !sinGuardar} onClick={() => correr(guardar, () => setSinGuardar(false))}>3. Guardar</button>
            <button
              type="button" className="btn-primary" disabled={trabajando || !!faltan.length}
              title={faltan.length ? "Primero tiene que cerrar el reparto de todos" : undefined}
              onClick={() => correr(async () => { const r = await guardar(); return r.ok ? confirmarMes(periodo) : r; }, () => setSinGuardar(false))}
            >
              4. Confirmar planilla
            </button>
            <button type="button" className="btn-secondary ml-auto" disabled={trabajando} onClick={empezarAElegir}>Elegir obras de cada uno</button>
          </>
        )}
      </div>
      {!cerrado && !conClickUp && (
        <p className="text-sm text-amber-700">Falta indicar la lista de ClickUp con los pagos, en Ajuste mensual &gt; Configuración &gt; Valores generales.</p>
      )}
      {sinGuardar && !eligiendo && <p className="text-sm font-semibold text-amber-700">Hay cambios sin guardar.</p>}
      <Salida r={resultado} />
      {!cerrado && faltan.length > 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {sinObrasDeIva.length > 0 && <span className="block">Falta marcar qué obras llevan el IVA de {sinObrasDeIva.map((p) => p.colaborador.nombre).join(", ")}, en Elegir obras de cada uno.</span>}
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
                <span className="block font-normal text-slate-500">{leida ? `Pagos leídos el ${leida.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}` : "Pagos sin leer"}</span>
              </th>
              <th className={`${TH} text-right`}>Pagos del mes</th>
              {todasLasRazones.map((r) => <th key={r} className={`${TH} text-right text-celeste`}>{r}</th>)}
              {columnas.map((c) => (
                <th
                  key={c.clave} className={`${TH} min-w-32 text-right ${arrastrada === c.colaborador_id ? "opacity-50" : ""}`}
                  onDragOver={(e) => { if (arrastrada) e.preventDefault(); }}
                  onDrop={() => { if (arrastrada) mover(arrastrada, c.colaborador_id); setArrastrada(null); }}
                >
                  {c.concepto === "honorario" && (
                    <span className="mb-1 flex items-center justify-between font-normal text-slate-500">
                      <button type="button" className="rounded px-1.5 hover:bg-slate-100 disabled:opacity-30" aria-label={`Mover ${c.nombre} a la izquierda`} disabled={ids[0] === c.colaborador_id} onClick={() => mover(c.colaborador_id, ids[ids.indexOf(c.colaborador_id) - 1])}>←</button>
                      <span draggable className="cursor-grab select-none px-2" title="Arrastrá para cambiar de lugar" onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.nombre); setArrastrada(c.colaborador_id); }} onDragEnd={() => setArrastrada(null)}>⠿</span>
                      <button type="button" className="rounded px-1.5 hover:bg-slate-100 disabled:opacity-30" aria-label={`Mover ${c.nombre} a la derecha`} disabled={ids.at(-1) === c.colaborador_id} onClick={() => mover(c.colaborador_id, ids[ids.indexOf(c.colaborador_id) + 1])}>→</button>
                    </span>
                  )}
                  {c.nombre}
                  {c.concepto === "honorario" && <span className="block font-normal text-slate-500">{puestos.get(c.colaborador_id) || "Sin puesto"}</span>}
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
                  <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-500" title={a && [`${a.cantidad} pagos`, ...Object.entries(a.detalle).map(([k, n]) => `${k}: ${pesos(n)}`)].join("\n")}>
                    {a ? pesos(Math.round(a.monto)) : "—"}
                  </td>
                  {todasLasRazones.map((r) => <td key={r} className="whitespace-nowrap px-2 py-1 text-right font-semibold tabular-nums">{porObra[o.id][r] ? pesos(porObra[o.id][r]) : "—"}</td>)}
                  {columnas.map((c) => {
                    const k = clave(o.id, c.colaborador_id, c.concepto);
                    const par = `${o.id}|${c.colaborador_id}`;
                    const esIva = c.concepto === "iva";
                    const suya = (esIva ? llevanIva : maneja).has(par);
                    const fijo = cerrado || esIva || (eligiendo && !suya);
                    return (
                      <td key={c.clave} className={`whitespace-nowrap px-1 py-1 text-right tabular-nums ${suya ? "bg-celeste/10" : ""}`}>
                        <span className="flex items-center justify-end gap-2">
                          {eligiendo && (
                            <input
                              type="checkbox" className="h-4 w-4 shrink-0" checked={suya} disabled={trabajando} aria-label={esIva ? `${c.nombre} en ${o.nombre}` : `${c.nombre} maneja ${o.nombre}`}
                              onChange={(e) => (esIva ? marcarIva(par, e.target.checked) : marcar(personas.find((p) => p.colaborador.id === c.colaborador_id)!, o.id, e.target.checked))}
                            />
                          )}
                          {fijo ? <span className="min-w-24 px-1">{celdas[k] ? pesos(celdas[k]) : "—"}</span> : (
                            <CampoImporte aria-label={`${c.nombre} en ${o.nombre}`} className="input min-w-32 px-2 py-1 text-right" moneda valor={celdas[k] || null} onCambio={(v) => poner(k, v)} />
                          )}
                        </span>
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
              {todasLasRazones.map((r) => <td key={r} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{pesos(totalRazon(r))}</td>)}
              {columnas.map((c) => {
                const falta = faltan.find((f) => f.columna.clave === c.clave)?.falta ?? 0;
                return <td key={c.clave} className={`whitespace-nowrap px-2 py-2 text-right tabular-nums ${falta ? "text-amber-700" : "text-emerald-700"}`}>{pesos(c.total - falta)}</td>;
              })}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm text-slate-500">
        <span><span className="mr-1 inline-block h-3 w-3 rounded bg-celeste/30 align-middle" />Obra que maneja ese colaborador o que lleva su IVA</span>
        <span>Se reparte el honorario completo: los adelantos no bajan el costo de las obras. El IVA va en partes iguales a las obras marcadas.</span>
        <button type="button" className="text-celeste hover:underline" onClick={async () => { await guardarOrden([]); setOrden(null); }}>Ordenar colaboradores por puesto</button>
        {!cerrado && ocultas.length > 0 && (
          <select aria-label="Agregar otra obra" className="input w-auto" value="" onChange={(e) => setAgregadas((a) => [...a, e.target.value])}>
            <option value="">+ Agregar una obra sin pagos…</option>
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
