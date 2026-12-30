"use client";

import { useMemo, useRef, useState } from "react";
import { BarraZoom, zoomJusto } from "@/components/BarraZoom";
import {
  aCeldas, aFilas, clave, columnasDe, conIva, diferencias, nombreMes, pesosDeActividad, proponer, siempreVisible, totalPorRazon,
  type Actividad, type Celdas, type Colaborador, type ObraHon, type Prorrateo, type TotalColaborador,
} from "../_lib/calculo";
import { confirmarMes, exportar, guardarPlanilla, reabrirMes, traerActividad } from "../acciones";
import { CampoImporte, pesos, Salida, useAccion } from "./campos";

interface Persona { colaborador: Pick<Colaborador, "id" | "nombre" | "puesto" | "pct_oficina">; razon: string; total: TotalColaborador }

/** Un color por puesto: el fondo oscuro de la app admite estos sin perder contraste con el texto. */
const COLORES = ["#1d4369", "#5a2a22", "#1f5a3f", "#5c4a18", "#4a2f6b", "#1b4e57", "#6b2747", "#46502a", "#3d4a6b", "#6a4526"];

export function Planilla({ periodo, cerrado, personas, obras, conClickUp, razones, guardado, actividad, asignaciones, ivaPrevio, delMes }: {
  periodo: string; cerrado: boolean; personas: Persona[]; obras: ObraHon[]; conClickUp: boolean; razones: string[];
  guardado: Prorrateo[]; actividad: Actividad[]; asignaciones: { colaborador_id: string; obra_id: string }[];
  ivaPrevio: { colaborador_id: string; obra_id: string }[]; delMes: { agregadas: string[]; quitadas: string[] };
}) {
  const { ocupado, resultado, setResultado, correr } = useAccion();
  const [escritas, setCeldas] = useState<Celdas>(() => aCeldas(guardado));
  // Las obras que llevan siempre el IVA, según Configuración
  const obrasDeIva = obras.filter((o) => o.activa && o.iva).map((o) => o.id);
  // Qué obras llevan el IVA de cada uno: las guardadas en este mes; si todavía no hay, las de Configuración o, sin ninguna, las de la última vez
  const [llevanIva, setLlevanIva] = useState(() => {
    const guardadas = guardado.filter((f) => f.concepto === "iva");
    const previas = ivaPrevio.filter((f) => !guardadas.some((g) => g.colaborador_id === f.colaborador_id) && obras.some((o) => o.id === f.obra_id && o.activa) && !delMes.quitadas.includes(f.obra_id));
    const deSiempre = personas.filter((p) => p.total.iva && !guardadas.some((g) => g.colaborador_id === p.colaborador.id)).flatMap((p) => obrasDeIva.map((o) => `${o}|${p.colaborador.id}`));
    return new Set([...[...guardadas, ...(obrasDeIva.length ? [] : previas)].map((f) => `${f.obra_id}|${f.colaborador_id}`), ...deSiempre]);
  });
  // Lo confirmado se muestra tal como quedó
  const celdas = useMemo(() => (cerrado ? escritas : conIva(escritas, personas, llevanIva)), [cerrado, escritas, personas, llevanIva]);
  const [factura, setFactura] = useState<Record<string, string>>(() => Object.fromEntries(personas.map((p) => [p.colaborador.id, p.razon])));
  const [maneja, setManeja] = useState(() => new Set(asignaciones.map((a) => `${a.obra_id}|${a.colaborador_id}`)));
  // Obras que se suman o se sacan a mano en este mes, digan lo que digan los pagos de ClickUp
  const [agregadas, setAgregadas] = useState(delMes.agregadas);
  const [quitadas, setQuitadas] = useState(() => delMes.quitadas.filter((id) => !obras.some((o) => o.id === id && siempreVisible(o))));
  /** Las filas que se ven al empezar a elegir obras, para que no desaparezcan al desmarcarlas. */
  const [quedan, setQuedan] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [verGastos, setVerGastos] = useState(false);
  const marco = useRef<HTMLDivElement>(null);
  /** Cómo estaba todo al empezar a elegir obras, para poder descartarlo. */
  const [antes, setAntes] = useState<{ escritas: Celdas; maneja: Set<string>; llevanIva: Set<string>; sinGuardar: boolean } | null>(null);
  const eligiendo = !!antes;
  const [sinGuardar, setSinGuardar] = useState(false);

  const columnas = useMemo(() => columnasDe(personas), [personas]);
  const faltan = diferencias(columnas, celdas);
  const deActividad = new Map(actividad.map((a) => [a.obra_id, a]));
  const conImporte = new Set(Object.entries(celdas).filter(([, v]) => v).map(([k]) => k.split("|")[0]));
  const tuvoActividad = (id: string) => { const a = deActividad.get(id); return !!a && (a.cantidad > 0 || a.monto > 0); };
  const visibles = obras.filter((o) => !quitadas.includes(o.id) && (conImporte.has(o.id) || agregadas.includes(o.id) || quedan.includes(o.id) || (o.activa && (siempreVisible(o) || tuvoActividad(o.id)))));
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

  /** Las obras que maneja; la oficina también cuenta si le corresponde una parte fija o si no maneja ninguna. */
  function repartoDe({ colaborador: { id, pct_oficina }, total }: Persona, manejadas: Set<string>) {
    const enOficina = !!pct_oficina || ![...manejadas].some((k) => k.endsWith(`|${id}`));
    const suyas = obras.filter((o) => o.activa && !quitadas.includes(o.id) && (manejadas.has(`${o.id}|${id}`) || (o.oficina && enOficina)));
    return proponer(total.costo, suyas, pesosDeActividad(actividad), pct_oficina);
  }

  function agregarObra(id: string) {
    setQuitadas((l) => l.filter((x) => x !== id));
    if (!tuvoActividad(id)) setAgregadas((l) => [...new Set([...l, id])]);
    setSinGuardar(true);
  }
  /** Saca la obra de este mes con todo lo que tenía asignado. No cambia quién la maneja. */
  function quitarObra(o: ObraHon) {
    if (conImporte.has(o.id) && !confirm(`¿Quitar ${o.nombre} de este mes? Lo que tenía asignado queda por repartir.`)) return;
    setAgregadas((l) => l.filter((x) => x !== o.id));
    setQuitadas((l) => [...new Set([...l, o.id])]);
    setCeldas((c) => Object.fromEntries(Object.entries(c).filter(([k]) => !k.startsWith(`${o.id}|`))));
    setLlevanIva((m) => new Set([...m].filter((k) => !k.startsWith(`${o.id}|`))));
    setSinGuardar(true);
  }

  /** Achica la tabla hasta que entre completa. */
  function verEntera() {
    const caja = marco.current;
    const tabla = caja?.querySelector("table")?.getBoundingClientRect();
    if (!caja || !tabla) return;
    setZoom(zoomJusto(Math.min((caja.clientWidth * zoom) / tabla.width, (window.innerHeight * 0.75 * zoom) / tabla.height)));
  }

  /** Marca o desmarca una obra y vuelve a repartir a ese colaborador. Nada se guarda hasta confirmar. */
  function marcar(p: Persona, obra: string, si: boolean) {
    const id = p.colaborador.id;
    const n = new Set(maneja);
    if (si) n.add(`${obra}|${id}`);
    else n.delete(`${obra}|${id}`);
    setManeja(n);
    const reparto = repartoDe(p, n);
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
    setQuedan(visibles.map((o) => o.id));
    setAntes({ escritas, maneja, llevanIva, sinGuardar });
    setResultado(null);
  }
  function descartar() {
    if (antes) { setCeldas(antes.escritas); setManeja(antes.maneja); setLlevanIva(antes.llevanIva); setSinGuardar(antes.sinGuardar); }
    setAntes(null);
  }

  /** Reparte de nuevo a los elegidos. */
  function recomendar(quienes: Persona[]) {
    const sinReparto: string[] = [];
    const enOficina: string[] = [];
    const nuevas = { ...celdas };
    for (const p of quienes) {
      const id = p.colaborador.id;
      const reparto = repartoDe(p, maneja);
      if (!Object.keys(reparto).length) {
        if (p.total.costo > 0) sinReparto.push(p.colaborador.nombre);
        continue;
      }
      if (Object.keys(reparto).every((o) => obras.find((x) => x.id === o)?.oficina)) enOficina.push(p.colaborador.nombre);
      for (const k of Object.keys(nuevas)) if (k.split("|")[1] === id) delete nuevas[k];
      for (const [obra, v] of Object.entries(reparto)) nuevas[clave(obra, id, "honorario")] = v;
    }
    setCeldas(nuevas);
    if (obrasDeIva.length) {
      const conSuIva = new Set(quienes.filter((p) => p.total.iva).map((p) => p.colaborador.id));
      setLlevanIva((m) => new Set([...[...m].filter((k) => !conSuIva.has(k.split("|")[1])), ...[...conSuIva].flatMap((id) => obrasDeIva.map((o) => `${o}|${id}`))]));
    }
    setSinGuardar(true);
    setResultado({
      ok: true,
      mensaje: "Reparto recomendado listo. Revisalo y guardalo.",
      avisos: [
        ...(enOficina.length ? [`Van enteros a la oficina, porque no manejan otra obra con pagos: ${enOficina.join(", ")}.`] : []),
        ...(sinReparto.length ? [`Sin recomendación, porque ninguna de las obras que manejan tuvo pagos: ${sinReparto.join(", ")}. Quedaron como estaban: escribí el importe en la obra que quieras.`] : []),
      ],
    });
  }

  const cambiosDeObras = () => {
    const previas = new Set(asignaciones.map((a) => `${a.obra_id}|${a.colaborador_id}`));
    return personas.map(({ colaborador: { id } }) => {
      const de = (x: Set<string>, y: Set<string>) => [...x].filter((k) => k.endsWith(`|${id}`) && !y.has(k)).map((k) => k.split("|")[0]);
      return { colaborador_id: id, agregar: de(maneja, previas), quitar: de(previas, maneja) };
    }).filter((c) => c.agregar.length || c.quitar.length);
  };
  const guardar = () => guardarPlanilla(periodo, { filas: aFilas(celdas), razones: factura, obras: cambiosDeObras(), delMes: { agregadas, quitadas } });
  const trabajando = ocupado;
  const sinObrasDeIva = personas.filter((p) => p.total.iva && ![...llevanIva].some((k) => k.endsWith(`|${p.colaborador.id}`)));
  const porId = new Map(personas.map((p) => [p.colaborador.id, p]));
  const puestoDe = (id: string) => porId.get(id)?.colaborador.puesto?.trim() || "Sin puesto";
  const puestos = [...new Set(personas.map((p) => puestoDe(p.colaborador.id)))].sort((a, b) => a.localeCompare(b, "es"));
  const colorDe = (puesto: string) => (puesto === "Sin puesto" ? undefined : COLORES[puestos.filter((x) => x !== "Sin puesto").indexOf(puesto) % COLORES.length]);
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
            <button type="button" className="btn-secondary" disabled={trabajando} onClick={() => correr(guardar, () => setSinGuardar(false))}>3. Guardar</button>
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
        {sinGuardar && !eligiendo && <span className="w-full text-sm text-slate-600">Hay cambios sin guardar.</span>}
      </div>
      {resultado && <Salida r={{ ...resultado, avisos: undefined }} />}
      {cerrado && <Exportar periodo={periodo} personas={personas} />}

      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
        <BarraZoom zoom={zoom} onCambio={setZoom} verEntera={verEntera} />
        <button type="button" aria-pressed={verGastos} className="btn-secondary px-3 py-1" disabled={!actividad.length} title={actividad.length ? undefined : "Primero traé los pagos de ClickUp"} onClick={() => setVerGastos((x) => !x)}>
          {verGastos ? "Ocultar gastos de ClickUp" : "Ver gastos de ClickUp"}
        </button>
        {!cerrado && ocultas.length > 0 && (
          <select aria-label="Agregar obra a la planilla" className="input ml-auto w-auto max-w-xs py-1.5" value="" onChange={(e) => agregarObra(e.target.value)}>
            <option value="">+ Agregar obra a la planilla…</option>
            {ocultas.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
          </select>
        )}
      </div>

      <div ref={marco} className="max-h-[75vh] overflow-auto rounded-2xl border border-slate-200 bg-panel">
        <table className="text-sm [&_:is(td,th)+:is(td,th)]:border-l [&_:is(td,th)]:border-slate-300" style={{ zoom }}>
          <thead className="sticky top-0 z-20 bg-panel shadow-[0_1px_0_var(--color-slate-300)]">
            <tr>
              <th className={`${TH} ${fija} min-w-64 text-left`}>
                Obra
                <span className="block font-normal text-slate-500">{leida ? `Pagos leídos el ${leida.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Buenos_Aires" })}` : "Pagos sin leer"}</span>
              </th>
              {verGastos && <th className={`${TH} text-right`}>Gastos en ClickUp<span className="block font-normal">{nombreMes(periodo).toLowerCase()}</span></th>}
              {todasLasRazones.map((r) => <th key={r} className={`${TH} text-right text-celeste`}>{r}</th>)}
              {columnas.map((c) => (
                <th key={c.clave} className="min-w-32 px-2 py-2 text-right align-bottom text-xs font-semibold text-slate-900" style={{ backgroundColor: colorDe(puestoDe(c.colaborador_id)) }} title={puestoDe(c.colaborador_id)}>
                  {c.nombre}
                  {c.concepto === "honorario" ? (
                    <select
                      aria-label={`A quién factura ${c.nombre}`} className="input mt-1 px-1 py-0.5 text-xs" disabled={cerrado} value={factura[c.colaborador_id]}
                      onChange={(e) => { setFactura((f) => ({ ...f, [c.colaborador_id]: e.target.value })); setSinGuardar(true); }}
                    >
                      {todasLasRazones.map((r) => <option key={r}>{r}</option>)}
                    </select>
                  ) : <span className="mt-1 block py-0.5 font-normal text-slate-700">{factura[c.colaborador_id]}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {visibles.map((o) => (
              <tr key={o.id}>
                <th scope="row" className={`${fija} px-2 py-1 text-left font-medium`}>
                  <span className="flex items-start justify-between gap-2">
                    <span>{o.nombre}<span className="block text-xs font-normal text-slate-500">{o.grupo}</span></span>
                    {!cerrado && !siempreVisible(o) && <button type="button" className="px-1 text-slate-400 hover:text-red-700" title="Quitar de este mes" aria-label={`Quitar ${o.nombre}`} disabled={trabajando} onClick={() => quitarObra(o)}>✕</button>}
                  </span>
                </th>
                {verGastos && <Gasto a={deActividad.get(o.id)} />}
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
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 z-20 bg-panel font-bold shadow-[0_-1px_0_var(--color-slate-300)]">
            <tr>
              <th scope="row" className={`${fija} px-2 py-2 text-left`}>Total repartido</th>
              {verGastos && <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-600">{pesos(visibles.reduce((a, o) => a + (deActividad.get(o.id)?.monto ?? 0), 0))}</td>}
              {todasLasRazones.map((r) => <td key={r} className="whitespace-nowrap px-2 py-2 text-right tabular-nums">{pesos(totalRazon(r))}</td>)}
              {columnas.map((c) => {
                const falta = faltan.find((f) => f.columna.clave === c.clave)?.falta ?? 0;
                return <td key={c.clave} className={`whitespace-nowrap px-2 py-2 text-right tabular-nums ${falta ? "text-amber-700" : "text-emerald-700"}`}>{pesos(c.total - falta)}</td>;
              })}
            </tr>
            <tr className="border-t border-slate-200">
              <th scope="row" className={`${fija} px-2 py-1.5 text-left`}>Total a pagar<span className="block text-xs font-normal text-slate-500">con los adelantos descontados</span></th><td colSpan={todasLasRazones.length + (verGastos ? 1 : 0)} />
              {columnas.map((c) => {
                const { neto, porTipo } = porId.get(c.colaborador_id)!.total;
                return (
                  <td key={c.clave} className="whitespace-nowrap px-2 py-1.5 text-right align-top tabular-nums">
                    {pesos(c.concepto === "iva" ? c.total : neto)}
                    {c.concepto === "honorario" && porTipo.adelanto > 0 && <span className="block text-xs font-normal text-slate-500">adelanto −{pesos(porTipo.adelanto)}</span>}
                  </td>
                );
              })}
            </tr>
            <tr className="border-t border-slate-200">
              <th scope="row" className={`${fija} px-2 py-1.5 text-left`}>Falta o sobra repartir</th><td colSpan={todasLasRazones.length + (verGastos ? 1 : 0)} />
              {columnas.map((c) => {
                const falta = faltan.find((f) => f.columna.clave === c.clave)?.falta ?? 0;
                return (
                  <td key={c.clave} className={`whitespace-nowrap px-2 py-1.5 text-right tabular-nums ${falta ? "text-amber-700" : "text-emerald-700"}`}>
                    {falta ? `${falta > 0 ? "Falta" : "Sobra"} ${pesos(Math.abs(falta))}` : "$ 0,00"}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-500">
        {puestos.map((x) => <span key={x}><span className="mr-1 inline-block h-3 w-3 rounded border border-slate-300 align-middle" style={{ backgroundColor: colorDe(x) }} />{x}</span>)}
        <span><span className="mr-1 inline-block h-3 w-3 rounded bg-celeste/30 align-middle" />Obra que maneja o que lleva su IVA</span>
      </div>
      <p className="text-sm text-slate-500">
        Podés escribir un importe en cualquier obra, aunque el colaborador no la maneje. A las obras va el honorario completo: por eso lo que falta o sobra se cuenta antes de descontar los adelantos. El IVA va en partes iguales a las obras marcadas.
      </p>
      {!cerrado && !conClickUp && (
        <p className="text-sm text-amber-700">Falta indicar la lista de ClickUp con los pagos, en Ajuste mensual &gt; Configuración &gt; Valores generales.</p>
      )}
      {!cerrado && sinObrasDeIva.length > 0 && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          Falta marcar qué obras llevan el IVA de {sinObrasDeIva.map((p) => p.colaborador.nombre).join(", ")}, en Elegir obras de cada uno.
        </p>
      )}
      {!!resultado?.avisos?.length && <Salida r={{ ...resultado, mensaje: "" }} />}
    </div>
  );
}

/** Lo que se pagó en la obra ese mes, según ClickUp. */
function Gasto({ a }: { a: Actividad | undefined }) {
  if (!a?.cantidad) return <td className="px-2 py-1 text-right text-slate-500">—</td>;
  return (
    <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-600" title={Object.entries(a.detalle).map(([k, n]) => `${k}: ${pesos(n)}`).join("\n")}>
      {pesos(a.monto)}<span className="block text-xs text-slate-500">{a.cantidad === 1 ? "1 pago" : `${a.cantidad} pagos`}</span>
    </td>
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
