"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { buscarParaSugerir } from "@/app/presupuestos/acciones-sugerencias";
import { descartarSugerenciaIA, ensenarIA, incorporarComoNueva, reabrirSugerenciaIA } from "@/app/configuracion/ia/acciones";
import { Aviso } from "@/components/admin/Aviso";
import { Ventana } from "@/components/presupuestos/Ventana";
import { opcionParecida } from "@/lib/presupuestos/parecidas";
import { NOMBRE_TIPO, TIPOS_DUDA, renglonIndicacion, type SugerenciaIA, type TipoDuda } from "@/lib/tiposSugerencias";

export type Vinculo = { tipo: "tarea" | "material"; id: string; nombre: string; rubro: string };
export type SugerenciaConParecidas = SugerenciaIA & { parecidas: Vinculo[] };
type Resultado = { ok: boolean; mensaje: string };
type Abierta = { modo: "ensenar" | "nueva"; s: SugerenciaConParecidas; vinculo?: Vinculo };

const fecha = (f: string) => new Date(f).toLocaleDateString("es-AR", { day: "numeric", month: "numeric", timeZone: "America/Argentina/Buenos_Aires" });

export function SugerenciasIA({ pendientes, resueltas, rubros, rubrosMadre, unidades }: {
  pendientes: SugerenciaConParecidas[];
  resueltas: SugerenciaIA[];
  rubros: string[];
  rubrosMadre: { id: string; nombre: string }[];
  unidades: string[];
}) {
  const [filtro, setFiltro] = useState<TipoDuda | null>(null);
  const [abierta, setAbierta] = useState<Abierta | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ocupado, iniciar] = useTransition();
  const hacer = (f: () => Promise<Resultado>) =>
    iniciar(async () => {
      const r = await f().catch(() => ({ ok: false, mensaje: "No hubo respuesta. Probá de nuevo." }));
      setResultado(r);
      if (r.ok) setAbierta(null);
    });
  const abrir = (a: Abierta) => { setResultado(null); setAbierta(a); };

  const cuantas = (t: TipoDuda) => pendientes.filter((s) => s.tipo === t).length;
  const elegido = filtro && cuantas(filtro) ? filtro : null;
  const visibles = elegido ? pendientes.filter((s) => s.tipo === elegido) : pendientes;

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Sugerencias ({pendientes.length})</h2>
      <p className="text-sm text-slate-600">
        Lo que apareció en los informes y partes y la IA no supo resolver, o que no está en la planilla madre. Explicáselo para la próxima, incorporalo como algo nuevo o descartalo.
      </p>
      {resultado && !abierta && <Aviso {...resultado} />}
      {pendientes.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar sugerencias">
          <Filtro activo={!elegido} onClick={() => setFiltro(null)}>Todas</Filtro>
          {TIPOS_DUDA.filter(cuantas).map((t) => (
            <Filtro key={t} activo={elegido === t} onClick={() => setFiltro(t)}>{NOMBRE_TIPO[t].varios} ({cuantas(t)})</Filtro>
          ))}
        </div>
      )}
      {visibles.length ? (
        <ul className="card divide-y divide-slate-200 p-0">
          {visibles.map((s) => (
            <li key={s.id} className="flex flex-wrap items-start gap-x-4 gap-y-3 px-5 py-4 text-sm">
              <div className="min-w-0 flex-1 basis-72 space-y-1">
                <p className="break-words">
                  <span className="mr-2 text-xs font-semibold text-celeste">{NOMBRE_TIPO[s.tipo].uno}</span>
                  <b className="font-semibold">{s.expresion}</b>
                </p>
                {s.motivo && <p className="text-slate-600">{s.motivo}</p>}
                {s.propuesta && <p className="text-slate-600">La IA cree que es: {s.propuesta}</p>}
                {s.parecidas.length > 0 && (
                  <p className="text-slate-600">
                    ¿Es alguna de estas?{" "}
                    {s.parecidas.map((v, i) => (
                      <span key={v.id}>
                        {i > 0 && " · "}
                        <button type="button" className="text-left text-celeste hover:underline" title={v.tipo === "tarea" ? "Tarea de la planilla madre" : "Material del preciario"} onClick={() => abrir({ modo: "ensenar", s, vinculo: v })}>{v.nombre}{v.tipo === "material" && " (material)"}</button>
                      </span>
                    ))}
                  </p>
                )}
                <Usos usos={s.ia_sugerencias_usos} />
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary px-3 py-1.5 text-xs" disabled={ocupado} onClick={() => abrir({ modo: "ensenar", s })}>Explicarle a la IA</button>
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs" disabled={ocupado} onClick={() => abrir({ modo: "nueva", s })}>Incorporar como nueva</button>
                <button type="button" className="btn-secondary px-3 py-1.5 text-xs text-red-600" disabled={ocupado} title="No se vuelve a sugerir" onClick={() => hacer(() => descartarSugerenciaIA(s.id))}>Descartar</button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="card text-sm text-slate-500">No hay sugerencias para revisar. Aparecen solas a medida que se cargan informes y partes.</p>
      )}

      {resueltas.length > 0 && (
        <details className="card p-0 text-sm">
          <summary className="cursor-pointer px-5 py-3 font-semibold">Ya resueltas</summary>
          <ul className="divide-y divide-slate-200 border-t border-slate-200">
            {resueltas.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                <span className="min-w-0 flex-1 basis-60 break-words">
                  <b className="font-semibold">{s.expresion}</b>
                  <span className="block text-xs text-slate-500">{s.respuesta}</span>
                </span>
                <button type="button" className="text-celeste hover:underline" disabled={ocupado} onClick={() => hacer(() => reabrirSugerenciaIA(s.id))}>Volver a revisar</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {abierta && (
        <Ventana titulo={abierta.modo === "ensenar" ? "Explicarle a la IA" : "Incorporar como nueva"} onCerrar={() => { setAbierta(null); setResultado(null); }}>
          {abierta.modo === "ensenar" ? (
            <Ensenar key={abierta.s.id} s={abierta.s} inicial={abierta.vinculo ?? null} rubros={rubros} ocupado={ocupado} error={resultado} onGuardar={(d) => hacer(() => ensenarIA(abierta.s.id, d))} />
          ) : (
            <Nueva key={abierta.s.id} s={abierta.s} rubros={rubrosMadre} unidades={unidades} ocupado={ocupado} error={resultado} onGuardar={(d) => hacer(() => incorporarComoNueva(abierta.s.id, d))} />
          )}
        </Ventana>
      )}
    </section>
  );
}

function Filtro({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={activo} onClick={onClick} className={`${activo ? "btn-primary" : "btn-secondary"} px-3 py-1.5 text-xs`}>{children}</button>
  );
}

/** Las últimas veces que apareció, con la frase y un acceso al informe. */
function Usos({ usos }: { usos: SugerenciaIA["ia_sugerencias_usos"] }) {
  if (!usos.length) return null;
  return (
    <div className="space-y-1 text-xs text-slate-500">
      {usos.slice(0, 3).map((u) => (
        <p key={u.informe_id} className="break-words">
          {u.frase && <>“{u.frase}” · </>}
          <Link href={`/informes/${u.informe_id}`} className="hover:underline">
            {[u.informes?.obras?.nombre ?? "Sin obra", u.informes && fecha(u.informes.created_at)].filter(Boolean).join(", ")}
          </Link>
        </p>
      ))}
      {usos.length > 3 && <p>Apareció en {usos.length} informes.</p>}
    </div>
  );
}

function Ensenar({ s, inicial, rubros, ocupado, error, onGuardar }: {
  s: SugerenciaIA;
  inicial: Vinculo | null;
  rubros: string[];
  ocupado: boolean;
  error: Resultado | null;
  onGuardar: (d: Parameters<typeof renglonIndicacion>[0]) => void;
}) {
  const [expresion, setExpresion] = useState(s.expresion);
  const [significado, setSignificado] = useState(inicial ? "" : (s.propuesta ?? ""));
  const [rubro, setRubro] = useState(() => rubros.find((r) => r === s.rubro) ?? "");
  const [vinculo, setVinculo] = useState<Omit<Vinculo, "id"> | null>(inicial);
  const datos = { expresion, significado, rubro, vinculo };
  const renglon = renglonIndicacion(datos);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onGuardar(datos); }}>
      <label className="block">
        <span className="label">Cuando digan</span>
        <input className="input" value={expresion} onChange={(e) => setExpresion(e.target.value)} required maxLength={200} />
      </label>
      <label className="block">
        <span className="label">Qué significa o cómo se escribe</span>
        <input className="input" value={significado} onChange={(e) => setSignificado(e.target.value)} maxLength={400} placeholder="Ej.: adhesivo para cerámicos; cargarlo como Provisión y colocación de cerámico" />
      </label>
      <label className="block">
        <span className="label">Rubro (opcional)</span>
        <select className="input" value={rubro} onChange={(e) => setRubro(e.target.value)}>
          <option value="">Sin indicar</option>
          {rubros.map((r) => <option key={r}>{r}</option>)}
        </select>
      </label>
      <div className="space-y-2">
        <p className="label">Tarea de la planilla madre o material del preciario (opcional)</p>
        {vinculo ? (
          <p className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1"><span className="block text-xs text-celeste">{vinculo.tipo === "tarea" ? "Tarea" : "Material"} · {vinculo.rubro}</span>{vinculo.nombre}</span>
            <button type="button" className="text-celeste hover:underline" onClick={() => setVinculo(null)}>Quitar</button>
          </p>
        ) : (
          <Buscar onElegir={setVinculo} />
        )}
      </div>
      {renglon && <p className="rounded-xl bg-slate-100 p-3 text-sm">Se agrega a las indicaciones: <span className="font-mono text-xs">{renglon.slice(2)}</span></p>}
      {error && !error.ok && <Aviso {...error} />}
      <div className="flex justify-end"><button className="btn-primary" disabled={ocupado || !renglon}>{ocupado ? "Guardando…" : "Agregar a las indicaciones"}</button></div>
    </form>
  );
}

function Buscar({ onElegir }: { onElegir: (v: Vinculo) => void }) {
  const [buscado, setBuscado] = useState("");
  const [r, setR] = useState<{ para: string; items: Vinculo[]; error?: string }>({ para: "", items: [] });
  const clave = buscado.trim();
  useEffect(() => {
    if (!clave) return;
    let vigente = true;
    const t = setTimeout(async () => {
      const res = await buscarParaSugerir(clave).catch(() => ({ ok: false as const, mensaje: "No se pudo buscar. Probá de nuevo." }));
      if (vigente) setR(res.ok ? { para: clave, items: res.items } : { para: clave, items: [], error: res.mensaje });
    }, 300);
    return () => { vigente = false; clearTimeout(t); };
  }, [clave]);
  return (
    <>
      <input className="input" value={buscado} onChange={(e) => setBuscado(e.target.value)} placeholder="🔍 Buscar por nombre o rubro…" aria-label="Buscar tarea o material" />
      {clave && (r.para !== clave ? (
        <p className="text-sm text-slate-500">Buscando…</p>
      ) : r.items.length ? (
        <ul className="max-h-60 divide-y divide-slate-200 overflow-y-auto rounded-xl border border-slate-200">
          {r.items.map((i) => (
            <li key={`${i.tipo}|${i.id}`}>
              <button type="button" onClick={() => onElegir(i)} className="w-full px-3 py-2 text-left text-sm hover:bg-slate-100">
                <span className="block text-xs text-celeste">{i.tipo === "tarea" ? "Tarea" : "Material"} · {i.rubro}</span>
                {i.nombre}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={`text-sm ${r.error ? "text-red-700" : "text-slate-500"}`}>{r.error ?? "No hay tareas ni materiales con esas palabras."}</p>
      ))}
    </>
  );
}

function Nueva({ s, rubros, unidades, ocupado, error, onGuardar }: {
  s: SugerenciaIA;
  rubros: { id: string; nombre: string }[];
  unidades: string[];
  ocupado: boolean;
  error: Resultado | null;
  onGuardar: (d: { nombre: string; rubro_id: string; unidad: string }) => void;
}) {
  const [nombre, setNombre] = useState(s.expresion);
  const [rubroId, setRubroId] = useState(() => {
    const parecido = s.rubro ? opcionParecida(s.rubro, rubros.map((r) => r.nombre)) : null;
    return rubros.find((r) => r.nombre === parecido)?.id ?? "";
  });
  const [unidad, setUnidad] = useState("");
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onGuardar({ nombre, rubro_id: rubroId, unidad }); }}>
      <p className="text-sm text-slate-600">Pasa a Por aprobar &gt; Tareas nuevas. Ahí le cargás el precio y elegís si va a la planilla madre o al preciario de materiales.</p>
      <label className="block">
        <span className="label">Nombre de la tarea o del material</span>
        <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={300} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Rubro</span>
          <select className="input" value={rubroId} onChange={(e) => setRubroId(e.target.value)}>
            <option value="">Lo elijo al aprobar</option>
            {rubros.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="label">Unidad</span>
          <input className="input" list="unidades-ia" value={unidad} onChange={(e) => setUnidad(e.target.value)} maxLength={20} placeholder="Ej.: m2" />
          <datalist id="unidades-ia">{unidades.map((u) => <option key={u} value={u} />)}</datalist>
        </label>
      </div>
      {error && !error.ok && <Aviso {...error} />}
      <div className="flex justify-end"><button className="btn-primary" disabled={ocupado || !nombre.trim()}>{ocupado ? "Enviando…" : "Mandar a Tareas nuevas"}</button></div>
    </form>
  );
}
