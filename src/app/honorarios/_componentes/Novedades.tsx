"use client";

import { useState } from "react";
import { centavos, mesCorto, nombreMes, TIPOS_NOVEDAD, totalDe, type Novedad, type TipoNovedad, type TotalColaborador } from "../_lib/calculo";
import { guardarNovedades } from "../acciones";
import { CampoImporte, miles, pesos, Salida, TD, TH, useAccion } from "./campos";

const nombreTipo = (t: TipoNovedad) => TIPOS_NOVEDAD.find((x) => x.clave === t)!.nombre;
const dia = (f: string | null) => (f ? f.split("-").reverse().join("/") : "");

type ViaticoPrevio = Pick<Novedad, "periodo" | "colaborador_id" | "importe" | "km">;
interface Persona { id: string; nombre: string; base: number; iva: boolean }
/** Una novedad mientras se escribe: puede faltarle la cantidad o el importe. */
interface Escrita { id: string; colaborador_id: string; tipo: TipoNovedad; fecha: string | null; cantidad: number | null; unitario: number | null; detalle: string | null; km: number | null }
const importeDe = (n: Escrita) => centavos((n.cantidad ?? 0) * (n.unitario ?? 0));

/** Un viático es un solo importe, calculado con los km o escrito a mano. */
const deGuardada = (n: Novedad): Escrita => (n.tipo === "viatico" ? { ...n, cantidad: 1, unitario: n.importe, km: n.km ?? null } : { ...n, km: null });

/** Un importe de la planilla con su nota: cantidad por valor o, en los viáticos, km e importe. */
function Casillero({ n, quien, valorKm, onCambio, onQuitar }: { n: Escrita | null; quien: string; valorKm: number | null; onCambio: (x: Partial<Escrita>) => void; onQuitar: () => void }) {
  const [nota, setNota] = useState(false);
  const porKm = valorKm && n?.km ? centavos(n.km * valorKm) : null;
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1">
        {valorKm == null ? (
          <>
            <CampoImporte aria-label={`Cantidad, ${quien}`} title="Cantidad" className="input w-12 px-1.5 py-1 text-right" valor={n?.cantidad ?? null} onCambio={(v) => onCambio({ cantidad: v })} />
            <span className="text-slate-500">×</span>
          </>
        ) : (
          <>
            <CampoImporte aria-label={`Km, ${quien}`} title="Kilómetros" className="input w-16 px-1.5 py-1 text-right" valor={n?.km ?? null} onCambio={(v) => (v || n?.unitario || n?.detalle ? onCambio({ km: v || null, ...(v && valorKm ? { unitario: centavos(v * valorKm) } : {}) }) : onQuitar())} />
            <span className="text-xs text-slate-500">km</span>
          </>
        )}
        <CampoImporte aria-label={`Importe, ${quien}`} title={valorKm == null ? "Importe por unidad" : "Importe: se calcula con los km y se puede cambiar"} className="input min-w-28 flex-1 px-2 py-1 text-right" moneda valor={n?.unitario ?? null} onCambio={(v) => (v || n?.detalle || n?.km ? onCambio({ unitario: v }) : onQuitar())} />
      </div>
      <div className="flex items-center gap-1">
        {porKm != null && porKm !== n?.unitario && (
          <button type="button" className="text-xs text-celeste hover:underline" title={`${miles(n!.km!)} km × ${pesos(valorKm!)}`} onClick={() => onCambio({ unitario: porKm })}>usar {pesos(porKm)}</button>
        )}
        <span className="flex-1" />
        <button type="button" aria-label={`Nota, ${quien}`} title={n?.detalle || "Agregar una nota"} className={`rounded-lg border px-1.5 py-0.5 text-xs ${n?.detalle ? "border-amber-500 bg-amber-100" : "border-slate-200 opacity-60 hover:opacity-100"}`} onClick={() => setNota((x) => !x)}>📝</button>
        {n && <button type="button" aria-label={`Quitar, ${quien}`} title="Quitar" className="px-1 text-red-700" onClick={onQuitar}>✕</button>}
      </div>
      {nota ? (
        <textarea autoFocus rows={2} aria-label={`Texto de la nota, ${quien}`} className="input px-2 py-1 text-left text-xs" placeholder="Nota…" value={n?.detalle ?? ""} onChange={(e) => onCambio({ detalle: e.target.value || null })} onBlur={() => setNota(false)} />
      ) : n?.detalle && <p className="max-w-48 truncate text-left text-xs text-amber-700" title={n.detalle}>{n.detalle}</p>}
    </div>
  );
}

/** Colaboradores en filas y novedades en columnas. El total se calcula al escribir; se guarda todo junto. */
export function NovedadesMes({ periodo, cerrado, valores, alicuota, guardadas, viaticosPrevios, personas }: {
  periodo: string; cerrado: boolean; valores: { dia: number; domingo: number; km: number }; alicuota: number; guardadas: Novedad[];
  viaticosPrevios: ViaticoPrevio[]; personas: Persona[];
}) {
  const { ocupado, resultado, setResultado, correr } = useAccion();
  const [lista, setLista] = useState<Escrita[]>(() => guardadas.map(deGuardada));
  const [sinGuardar, setSinGuardar] = useState(false);
  if (!personas.length) return <p className="card text-slate-600">Primero guardá los honorarios base de {nombreMes(periodo).toLowerCase()} en la pestaña 1.</p>;

  const cambiar = (f: (l: Escrita[]) => Escrita[]) => { setLista(f); setSinGuardar(true); setResultado(null); };
  const nueva = (colaborador_id: string, tipo: TipoNovedad): Escrita => ({ id: crypto.randomUUID(), colaborador_id, tipo, fecha: null, cantidad: 1, unitario: (tipo === "dia" ? valores.dia : tipo === "domingo" ? valores.domingo : 0) || null, detalle: null, km: null });
  const totales = new Map(personas.map((p) => [p.id, totalDe({ colaborador_id: p.id, base: p.base, iva: p.iva }, lista.map((n) => ({ ...n, importe: importeDe(n) })), alicuota)]));
  const suma = (f: (t: TotalColaborador) => number) => personas.reduce((a, p) => a + f(totales.get(p.id)!), 0);
  const porCopiar = viaticosPrevios.filter((v) => personas.some((p) => p.id === v.colaborador_id) && !lista.some((n) => n.tipo === "viatico" && n.colaborador_id === v.colaborador_id));
  const conSigno = (t: TipoNovedad, v: number) => (v ? `${t === "adelanto" ? "−" : ""}${pesos(v)}` : "—");

  function guardar() {
    const incompleta = lista.find((n) => !importeDe(n) || importeDe(n) < 0);
    if (incompleta) {
      setResultado({ ok: false, mensaje: `Falta la cantidad o el importe: ${nombreTipo(incompleta.tipo)} de ${personas.find((p) => p.id === incompleta.colaborador_id)?.nombre}.` });
      return;
    }
    const borradas = guardadas.filter((g) => !lista.some((n) => n.id === g.id)).map((g) => g.id);
    correr(() => guardarNovedades(periodo, lista.map((n) => ({ id: n.id, colaborador_id: n.colaborador_id, tipo: n.tipo, fecha: n.fecha, detalle: n.detalle, cantidad: n.cantidad!, unitario: n.unitario!, km: n.km })), borradas), () => setSinGuardar(false));
  }

  return (
    <div className="space-y-4">
      {cerrado ? (
        <p className="text-sm text-slate-500">Este mes está confirmado. Para modificarlo, reabrilo desde la planilla de obras.</p>
      ) : (
        <div className="card flex flex-wrap items-center gap-2">
          <button type="button" className="btn-primary" disabled={ocupado} onClick={guardar}>{ocupado ? "Guardando…" : "Guardar novedades"}</button>
          {porCopiar.length > 0 && (
            <button type="button" className="btn-secondary" disabled={ocupado} onClick={() => cambiar((l) => [...l, ...porCopiar.map((v) => ({ ...nueva(v.colaborador_id, "viatico"), km: v.km ?? null, unitario: v.km && valores.km ? centavos(v.km * valores.km) : v.importe }))])}>
              Copiar viáticos de {nombreMes(porCopiar[0].periodo).toLowerCase()}
            </button>
          )}
          {sinGuardar && !ocupado && <span className="text-sm font-semibold text-amber-700">Hay cambios sin guardar.</span>}
        </div>
      )}
      <Salida r={resultado} />
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm [&_:is(td,th)+:is(td,th)]:border-l [&_:is(td,th)]:border-slate-300">
          <thead className="border-b border-slate-200">
            <tr>
              <th className={`${TH} sticky left-0 z-10 bg-panel`}>Colaborador</th><th className={TH}>Base ajustado<span className="block normal-case text-celeste">{nombreMes(periodo)}</span></th>
              {TIPOS_NOVEDAD.map((t) => <th key={t.clave} className={TH}>{t.plural}{t.clave === "adelanto" && <span className="block normal-case">se descuentan</span>}{t.clave === "viatico" && <span className="block normal-case">{valores.km ? `${pesos(valores.km)} por km` : "falta el valor por km"}</span>}</th>)}
              <th className={TH}>Base + novedades</th><th className={TH}>IVA</th><th className={TH}>A pagar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {personas.map((p) => {
              const t = totales.get(p.id)!;
              return (
                <tr key={p.id} className="align-top">
                  <td className={`${TD} sticky left-0 z-10 bg-panel pt-3 font-semibold`}>{p.nombre}</td><td className={`${TD} pt-3`}>{pesos(p.base)}</td>
                  {TIPOS_NOVEDAD.map(({ clave: tipo, nombre }) => {
                    const suyas = lista.filter((n) => n.colaborador_id === p.id && n.tipo === tipo);
                    if (cerrado)
                      return (
                        <td key={tipo} className={TD}>
                          {!suyas.length && "—"}
                          {suyas.map((n) => (
                            <div key={n.id} className="py-0.5">
                              <span className={tipo === "adelanto" ? "text-red-700" : ""}>{conSigno(tipo, importeDe(n))}</span>
                              <span className="block whitespace-normal text-xs text-slate-500">{[n.km && `${miles(n.km)} km`, n.cantidad !== 1 && `${miles(n.cantidad ?? 0)} × ${pesos(n.unitario ?? 0)}`, dia(n.fecha), n.detalle].filter(Boolean).join(" · ")}</span>
                            </div>
                          ))}
                        </td>
                      );
                    return (
                      <td key={tipo} className="space-y-2 px-2 py-2 text-right">
                        {(suyas.length ? suyas : [null]).map((n, i) => (
                          <Casillero
                            key={i} n={n} valorKm={tipo === "viatico" ? valores.km : null} quien={`${nombre} de ${p.nombre}`}
                            onCambio={(x) => cambiar((l) => (n ? l.map((o) => (o.id === n.id ? { ...o, ...x } : o)) : [...l, { ...nueva(p.id, tipo), ...x }]))}
                            onQuitar={() => { if (n) cambiar((l) => l.filter((o) => o.id !== n.id)); }}
                          />
                        ))}
                        {suyas.length > 0 && (
                          <p className="flex items-center justify-between gap-2 text-xs">
                            <button type="button" className="text-celeste hover:underline" onClick={() => cambiar((l) => [...l, nueva(p.id, tipo)])}>+ otro</button>
                            <span className={`font-semibold tabular-nums ${tipo === "adelanto" ? "text-red-700" : "text-slate-900"}`}>{conSigno(tipo, t.porTipo[tipo])}</span>
                          </p>
                        )}
                      </td>
                    );
                  })}
                  <td className={`${TD} pt-3 font-semibold`}>{pesos(t.neto)}</td><td className={`${TD} pt-3`}>{t.iva ? pesos(t.iva) : "—"}</td><td className={`${TD} pt-3 font-bold`}>{pesos(t.neto + t.iva)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t border-slate-300 font-bold">
            <tr>
              <td className={`${TD} sticky left-0 z-10 bg-panel`}>Total</td><td className={TD}>{pesos(suma((t) => t.base))}</td>
              {TIPOS_NOVEDAD.map(({ clave }) => <td key={clave} className={TD}>{conSigno(clave, suma((t) => t.porTipo[clave]))}</td>)}
              <td className={TD}>{pesos(suma((t) => t.neto))}</td><td className={TD}>{pesos(suma((t) => t.iva))}</td><td className={TD}>{pesos(suma((t) => t.neto + t.iva))}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export function HistoricoNovedades({ novedades, nombres }: { novedades: Novedad[]; nombres: Record<string, string> }) {
  const [quien, setQuien] = useState("");
  const [tipo, setTipo] = useState("");
  const lista = novedades.filter((n) => (!quien || n.colaborador_id === quien) && (!tipo || n.tipo === tipo)).reverse();
  const conNovedades = [...new Set(novedades.map((n) => n.colaborador_id))].sort((a, b) => (nombres[a] ?? "").localeCompare(nombres[b] ?? "", "es"));
  if (!novedades.length) return <p className="card text-slate-600">Todavía no hay novedades cargadas.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Colaborador" className="input w-auto" value={quien} onChange={(e) => setQuien(e.target.value)}>
          <option value="">Todos los colaboradores</option>
          {conNovedades.map((id) => <option key={id} value={id}>{nombres[id]}</option>)}
        </select>
        <select aria-label="Tipo" className="input w-auto" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          <option value="">Todas las novedades</option>
          {TIPOS_NOVEDAD.map((t) => <option key={t.clave} value={t.clave}>{t.plural}</option>)}
        </select>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200"><tr><th className={TH}>Mes</th><th className={`${TH} text-left`}>Colaborador</th><th className={`${TH} text-left`}>Novedad</th><th className={`${TH} text-left`}>Nota</th><th className={TH}>Importe</th></tr></thead>
          <tbody className="divide-y divide-slate-200">
            {lista.map((n) => (
              <tr key={n.id}>
                <td className={TD}>{mesCorto(n.periodo)}</td><td className={`${TD} text-left font-semibold`}>{nombres[n.colaborador_id]}</td>
                <td className={`${TD} text-left`}>{nombreTipo(n.tipo)}{n.km ? ` (${miles(n.km)} km)` : n.cantidad !== 1 && ` (${miles(n.cantidad)})`}</td>
                <td className="px-3 py-1.5 text-slate-500">{[dia(n.fecha), n.detalle].filter(Boolean).join(" · ")}</td><td className={TD}>{pesos(n.importe)}</td>
              </tr>
            ))}
          </tbody>
          {tipo && <tfoot className="border-t border-slate-300 font-bold"><tr><td className={TD} colSpan={4}>Total</td><td className={TD}>{pesos(lista.reduce((a, n) => a + n.importe, 0))}</td></tr></tfoot>}
        </table>
      </div>
    </div>
  );
}
