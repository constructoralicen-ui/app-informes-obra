"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { buscarParaSugerir, datosParaSugerir, sugerirPrecio } from "@/app/presupuestos/acciones-sugerencias";
import { pesos } from "@/lib/presupuestos/formato";
import { sacarIva } from "@/lib/presupuestos/iva";
import type { ItemCatalogo, SectorSugerencia, SugerenciaPendiente, TipoSugerencia } from "@/lib/presupuestos/sugerenciasPrecio";
import { CampoNumero } from "./Campos";
import { Ventana } from "./Ventana";

/** Con `id` abre directo esa tarea o material; con `texto`, busca los parecidos para elegir. */
export type PedidoSugerencia = { tipo: TipoSugerencia; id: string } | { texto: string };

const Contexto = createContext<((p: PedidoSugerencia) => void) | null>(null);
const NO_RESPONDE = "No se pudo conectar. Revisá la conexión y probá de nuevo.";

export const useSugerirPrecio = () => useContext(Contexto);

/**
 * Habilita los <BotonSugerir> de adentro, para que cualquier usuario sugiera otro precio de la planilla madre
 * o del preciario. `origen` dice desde dónde se sugirió (ej. "Presupuesto: Baños PB") y se ve al revisarla.
 */
export function SugerirPrecios({ sector, origen, children }: { sector: SectorSugerencia; origen: string; children: React.ReactNode }) {
  const [pedido, setPedido] = useState<PedidoSugerencia | null>(null);
  return (
    <Contexto.Provider value={setPedido}>
      {children}
      {pedido && <VentanaSugerir pedido={pedido} sector={sector} origen={origen} onCerrar={() => setPedido(null)} />}
    </Contexto.Provider>
  );
}

/** Abre la ventana para sugerir un precio. Fuera de <SugerirPrecios> no se muestra. */
export function BotonSugerir({ children, className = "text-slate-500 hover:text-celeste", ...pedido }: PedidoSugerencia & { children?: React.ReactNode; className?: string }) {
  const abrir = useSugerirPrecio();
  if (!abrir) return null;
  return (
    <button type="button" title="Sugerir otro precio" aria-label={children ? undefined : "Sugerir otro precio"} onClick={() => abrir(pedido as PedidoSugerencia)} className={`no-print ${className}`}>
      {children ?? "$"}
    </button>
  );
}

function VentanaSugerir({ pedido, sector, origen, onCerrar }: { pedido: PedidoSugerencia; sector: SectorSugerencia; origen: string; onCerrar: () => void }) {
  const [elegido, setElegido] = useState<{ tipo: TipoSugerencia; id: string } | null>("id" in pedido ? pedido : null);
  const [enviada, setEnviada] = useState(false);
  const texto = "texto" in pedido ? pedido.texto : null;
  return (
    <Ventana titulo="Sugerir un precio" onCerrar={onCerrar}>
      {enviada ? (
        <>
          <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
            Listo, la sugerencia quedó para revisar. El precio cambia recién cuando se aprueba.
          </p>
          <div className="flex justify-end"><button type="button" onClick={onCerrar} className="btn-primary">Cerrar</button></div>
        </>
      ) : elegido ? (
        <Precio key={elegido.id} {...elegido} sector={sector} origen={origen} onCambiar={texto == null ? undefined : () => setElegido(null)} onEnviada={() => setEnviada(true)} onCerrar={onCerrar} />
      ) : (
        <Elegir texto={texto ?? ""} onElegir={setElegido} />
      )}
    </Ventana>
  );
}

function Elegir({ texto, onElegir }: { texto: string; onElegir: (i: ItemCatalogo) => void }) {
  const [buscado, setBuscado] = useState("");
  const [r, setR] = useState<{ para: string; items: ItemCatalogo[]; hayMas: boolean; error?: string } | null>(null);
  const clave = buscado.trim();
  useEffect(() => {
    let vigente = true;
    const t = setTimeout(async () => {
      const res = await buscarParaSugerir(clave || texto, !clave).catch(() => ({ ok: false as const, mensaje: NO_RESPONDE }));
      if (vigente) setR(res.ok ? { para: clave, items: res.items, hayMas: res.hayMas } : { para: clave, items: [], hayMas: false, error: res.mensaje });
    }, clave ? 300 : 0);
    return () => { vigente = false; clearTimeout(t); };
  }, [clave, texto]);
  const buscando = r?.para !== clave;

  return (
    <>
      {texto && <p className="text-sm text-slate-600">Tarea: <b className="font-semibold">{texto}</b></p>}
      <p className="text-sm text-slate-500">Elegí a qué tarea de la planilla madre o material del preciario le corresponde el precio.</p>
      <input className="input" value={buscado} onChange={(e) => setBuscado(e.target.value)} placeholder="🔍 Buscar otra tarea o material…" aria-label="Buscar tarea o material" />
      {buscando ? (
        <p className="text-sm text-slate-500">Buscando…</p>
      ) : r.error ? (
        <p role="alert" className="text-sm text-red-700">{r.error}</p>
      ) : r.items.length ? (
        <>
          {!clave && <p className="label">Las más parecidas</p>}
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
            {r.items.map((i) => (
              <li key={`${i.tipo}|${i.id}`}>
                <button type="button" onClick={() => onElegir(i)} className="w-full px-3 py-2 text-left text-sm hover:bg-slate-100">
                  <span className="block text-xs text-celeste">{i.tipo === "tarea" ? "Tarea" : "Material"} · {i.rubro}</span>
                  {i.nombre} <span className="text-slate-500">({i.unidad})</span>
                  {i.ve_precio && <span className="block text-xs text-slate-500">{precioActual(i)}</span>}
                </button>
              </li>
            ))}
          </ul>
          {r.hayMas && <p className="text-xs text-slate-500">Hay más resultados: escribí otra palabra para afinar.</p>}
        </>
      ) : (
        <p className="text-sm text-slate-500">{clave ? "No hay tareas ni materiales con esas palabras." : "No encontré ninguna parecida. Buscala por nombre."}</p>
      )}
    </>
  );
}

const precioActual = (i: ItemCatalogo) =>
  i.tipo === "tarea" ? `Mat. ${pesos(i.material)} · M.O. ${pesos(i.mano_obra)} · sin IVA` : i.material == null ? "Sin precio" : `${pesos(i.material)} sin IVA`;

type Datos = { item: ItemCatalogo; pendiente: SugerenciaPendiente | null };
type PropsPrecio = { tipo: TipoSugerencia; id: string; sector: SectorSugerencia; origen: string; onCambiar?: () => void; onEnviada: () => void; onCerrar: () => void };

function Precio(props: PropsPrecio) {
  const { tipo, id } = props;
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let vigente = true;
    datosParaSugerir(tipo, id)
      .then((r) => { if (vigente) { if (r.ok) setDatos(r); else setError(r.mensaje); } })
      .catch(() => vigente && setError(NO_RESPONDE));
    return () => { vigente = false; };
  }, [tipo, id]);
  if (!datos) return <p className={`text-sm ${error ? "text-red-700" : "text-slate-500"}`}>{error || "Cargando…"}</p>;
  return <Formulario {...props} datos={datos} />;
}

function Formulario({ datos: { item, pendiente }, sector, origen, onCambiar, onEnviada, onCerrar }: PropsPrecio & { datos: Datos }) {
  const esTarea = item.tipo === "tarea";
  const [material, setMaterial] = useState<number | null>(pendiente?.precio_material ?? null);
  const [manoObra, setManoObra] = useState<number | null>(pendiente?.precio_mano_obra ?? null);
  const [conIva, setConIva] = useState(false);
  const [motivo, setMotivo] = useState(pendiente?.motivo ?? "");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const neto = conIva ? sacarIva(material) : material;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true);
    setError("");
    const r = await sugerirPrecio({ tipo: item.tipo, id: item.id, material: neto, mano_obra: esTarea ? manoObra : null, motivo, sector, origen }).catch(() => ({ ok: false as const, mensaje: NO_RESPONDE }));
    setEnviando(false);
    if (r.ok) onEnviada();
    else setError(r.mensaje);
  };

  const actual = (n: number | null) => item.ve_precio && <span className="block text-xs text-slate-500">Hoy: {n == null ? "sin precio" : `${pesos(n)} sin IVA`}</span>;
  return (
    <form onSubmit={enviar} className="space-y-3">
      <div>
        <p className="text-xs text-celeste">{esTarea ? "Tarea de la planilla madre" : "Material del preciario"} · {item.rubro}</p>
        <p className="font-semibold">{item.nombre} <span className="font-normal text-slate-500">({item.unidad})</span></p>
        {onCambiar && <button type="button" onClick={onCambiar} className="text-sm text-celeste hover:underline">Elegir otra</button>}
      </div>
      {pendiente && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Ya sugeriste un precio que está sin revisar. Si mandás otro, lo reemplaza.</p>}
      <div className={`grid gap-3 ${esTarea ? "sm:grid-cols-2" : ""}`}>
        <label>
          <span className="label">{esTarea ? "$ Materiales" : "$ Material"} por {item.unidad}, {conIva ? "con" : "sin"} IVA</span>
          <CampoNumero valor={material} onCambio={setMaterial} className="input text-right" placeholder="Sin cambios" />
          {actual(item.material)}
        </label>
        {esTarea && (
          <label>
            <span className="label">$ Mano de obra por {item.unidad}, sin IVA</span>
            <CampoNumero valor={manoObra} onCambio={setManoObra} className="input text-right" placeholder="Sin cambios" />
            {actual(item.mano_obra)}
          </label>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={conIva} onChange={(e) => setConIva(e.target.checked)} className="accent-[#1ab6ce]" />
        El precio de material que escribí incluye IVA
        {conIva && neto != null && <span className="text-slate-500">(sin IVA: {pesos(neto)})</span>}
      </label>
      <label className="block">
        <span className="label">Motivo (opcional)</span>
        <input className="input" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="Ej.: presupuesto de un proveedor, precio de esta semana" />
      </label>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} className="btn-secondary">Cancelar</button>
        <button disabled={enviando || (material == null && manoObra == null)} className="btn-primary">{enviando ? "Enviando…" : "Enviar sugerencia"}</button>
      </div>
    </form>
  );
}
