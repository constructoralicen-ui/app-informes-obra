"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { cambiarRubroUnidad, datosParaEditar, type DatosBase, type RubroBase, type TipoBase } from "@/app/configuracion/precios/acciones-base";
import { leerNumero } from "@/lib/presupuestos/busqueda";
import { pesos, UNIDADES } from "@/lib/presupuestos/formato";
import { UNIDADES_MATERIAL } from "@/lib/presupuestos/rubrosMateriales";
import { Ventana } from "./Ventana";

export interface CambioBase {
  /** "aca": solo en el presupuesto abierto. "base": quedó guardado en la planilla madre o el preciario. */
  alcance: "aca" | "base";
  /** null si no se eligió otro rubro. */
  rubro: RubroBase | null;
  unidad: string;
  unidadAnterior: string;
  /** 1 unidad anterior = factor unidades nuevas. */
  factor: number;
}

interface Pedido {
  tipo: TipoBase;
  id: string;
  /** Fila de un presupuesto: deja elegir entre cambiarla solo ahí o también en la base. */
  enPresupuesto?: { rubro_id: string | null; unidad: string };
  /** Unidad ya elegida al abrir la ventana. */
  unidad?: string;
  onCambio?: (c: CambioBase) => void;
}

const Contexto = createContext<((p: Pedido) => void) | null>(null);

/** Abre la ventana de rubro y unidad, o null si el usuario no puede editar la base. */
export const useEditarBase = () => useContext(Contexto);

/** Habilita los botones <EditarBase> de adentro. Sin permiso, no se muestran. */
export function EdicionBase({ permitida, children }: { permitida: boolean; children: React.ReactNode }) {
  const [pedido, setPedido] = useState<Pedido | null>(null);
  return (
    <Contexto.Provider value={permitida ? setPedido : null}>
      {children}
      {pedido && <VentanaBase key={`${pedido.tipo}|${pedido.id}`} pedido={pedido} onCerrar={() => setPedido(null)} />}
    </Contexto.Provider>
  );
}

/** Botón para cambiar el rubro o la unidad de una tarea o un material en la base. Si no hay permiso muestra solo `children`. */
export function EditarBase({ tipo, id, onCambio, children, className = "" }: {
  tipo: TipoBase;
  id: string;
  onCambio?: (c: CambioBase) => void;
  children?: React.ReactNode;
  className?: string;
}) {
  const abrir = useEditarBase();
  if (!abrir) return children;
  const titulo = `Cambiar rubro o unidad ${tipo === "tarea" ? "de la tarea" : "del material"}`;
  return (
    <button type="button" title={titulo} aria-label={children ? undefined : titulo} onClick={() => abrir({ tipo, id, onCambio })} className={`group/base text-left hover:text-celeste ${className}`}>
      {children} <span className="text-xs text-slate-400 group-hover/base:text-celeste">✎</span>
    </button>
  );
}

function VentanaBase({ pedido, onCerrar }: { pedido: Pedido; onCerrar: () => void }) {
  const { tipo, id, enPresupuesto } = pedido;
  const [datos, setDatos] = useState<DatosBase | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let vigente = true;
    datosParaEditar(tipo, id)
      .then((r) => {
        if (!vigente) return;
        if (r.ok) setDatos(r.datos);
        else setError(r.mensaje);
      })
      .catch(() => vigente && setError("No se pudieron traer los datos. Revisá la conexión y probá de nuevo."));
    return () => { vigente = false; };
  }, [tipo, id]);

  return (
    <Ventana titulo="Cambiar rubro o unidad" onCerrar={onCerrar}>
      {datos ? (
        <Formulario pedido={pedido} datos={datos} actual={enPresupuesto ?? datos} onCerrar={onCerrar} />
      ) : (
        <p className={`text-sm ${error ? "text-red-700" : "text-slate-500"}`}>{error || "Cargando…"}</p>
      )}
    </Ventana>
  );
}

function Formulario({ pedido, datos, actual, onCerrar }: {
  pedido: Pedido;
  datos: DatosBase;
  actual: { rubro_id: string | null; unidad: string };
  onCerrar: () => void;
}) {
  const { tipo, id, enPresupuesto } = pedido;
  const esTarea = tipo === "tarea";
  const [alcance, setAlcance] = useState<"aca" | "base">(enPresupuesto ? "aca" : "base");
  // Lo que no se toca queda como está en el presupuesto o en la base, según dónde se cambie
  const [rubroElegido, setRubroId] = useState<string | null>(null);
  const [unidadElegida, setUnidad] = useState<string | null>(pedido.unidad ?? null);
  const [elegido, setElegido] = useState<"igual" | "convertir" | null>(null);
  const [equivale, setEquivale] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const origen = alcance === "aca" ? actual : datos;
  const rubroId = rubroElegido ?? origen.rubro_id ?? "";
  const unidad = unidadElegida ?? origen.unidad;
  const otraUnidad = unidad.toUpperCase() !== origen.unidad.toUpperCase();
  const otroRubro = (rubroId || null) !== origen.rubro_id;
  // En la base hay que decirlo siempre, para no dejar un precio que no corresponde a la unidad
  const modo = elegido ?? (alcance === "aca" ? "igual" : null);
  const factor = !otraUnidad || modo === "igual" ? 1 : modo === "convertir" ? leerNumero(equivale) : null;
  const factorValido = factor != null && Number.isFinite(factor) && factor > 0;
  const rubro = datos.rubros.find((r) => r.id === rubroId) ?? null;
  const unidades = [...new Set([actual.unidad, datos.unidad, unidad, ...(esTarea ? UNIDADES : UNIDADES_MATERIAL)])];

  const guardar = async () => {
    if (!factorValido) return;
    setGuardando(true);
    setError("");
    if (alcance === "base") {
      const r = await cambiarRubroUnidad(tipo, id, { rubro_id: rubroId || null, unidad, factor }).catch(() => ({
        ok: false as const,
        mensaje: "No se pudo guardar. Revisá la conexión y probá de nuevo.",
      }));
      if (!r.ok) {
        setGuardando(false);
        return setError(r.mensaje);
      }
    }
    pedido.onCambio?.({ alcance, rubro: rubroElegido == null ? null : rubro, unidad: unidadElegida ?? actual.unidad, unidadAnterior: origen.unidad, factor });
    onCerrar();
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); guardar(); }} className="space-y-4">
      <p className="font-semibold">
        {datos.codigo && <span className="mr-2 text-celeste">{datos.codigo}</span>}
        {datos.nombre}
      </p>

      {enPresupuesto && (
        <fieldset className="space-y-1 text-sm">
          <legend className="label">¿Dónde se cambia?</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="alcance" checked={alcance === "aca"} onChange={() => setAlcance("aca")} className="accent-[#1ab6ce]" />
            Solo en este presupuesto
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="alcance" checked={alcance === "base"} onChange={() => setAlcance("base")} className="accent-[#1ab6ce]" />
            También en la planilla madre, para toda la app
          </label>
        </fieldset>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
        <label>
          <span className="label">Rubro</span>
          <select value={rubroId} onChange={(e) => setRubroId(e.target.value)} className="input">
            {(!esTarea || !rubro) && <option value={rubro ? "" : rubroId}>{rubroId && !rubro ? "Rubro desactivado" : "Sin rubro"}</option>}
            {datos.rubros.map((r) => <option key={r.id} value={r.id}>{r.codigo} - {r.nombre}</option>)}
          </select>
        </label>
        <label>
          <span className="label">Unidad</span>
          <select value={unidad} onChange={(e) => setUnidad(e.target.value)} className="input">
            {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
      </div>

      {otraUnidad && (
        <fieldset className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
          <legend className="sr-only">Precios al cambiar la unidad</legend>
          <p className="font-semibold">Los precios {alcance === "base" && datos.usos > 0 ? "y consumos " : ""}están cargados por {origen.unidad}. ¿Qué hacemos?</p>
          <label className="flex items-start gap-2">
            <input type="radio" name="modo" checked={modo === "igual"} onChange={() => setElegido("igual")} className="mt-0.5 accent-[#1ab6ce]" />
            Dejarlos igual: la unidad estaba mal puesta y ya eran por {unidad}
          </label>
          <label className="flex flex-wrap items-center gap-2">
            <input type="radio" name="modo" checked={modo === "convertir"} onChange={() => setElegido("convertir")} className="accent-[#1ab6ce]" />
            Convertirlos: 1 {origen.unidad} equivale a
            <input value={equivale} onFocus={() => setElegido("convertir")} onChange={(e) => setEquivale(e.target.value)} inputMode="decimal" className="input w-24 px-2 py-1" aria-label={`Cuántos ${unidad} equivalen a 1 ${origen.unidad}`} />
            {unidad}
          </label>
          {modo === "convertir" && factorValido && alcance === "base" && datos.precios.map((p) => (
            <p key={p.nombre} className="pl-6">{p.nombre} sin IVA: {pesos(p.valor)} por {origen.unidad} pasa a <b>{pesos(p.valor / factor)}</b> por {unidad}</p>
          ))}
          {modo === "convertir" && factorValido && alcance === "aca" && <p className="pl-6">También se convierte la cantidad, así el total no cambia.</p>}
        </fieldset>
      )}

      {alcance === "base" ? (
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-500">
          <li>El cambio vale para toda la app. Los presupuestos ya guardados no cambian.</li>
          {!esTarea && datos.usos > 0 && <li>Lo {datos.usos === 1 ? "usa 1 tarea" : `usan ${datos.usos} tareas`}.</li>}
          {!esTarea && datos.codigo && otroRubro && rubro && <li>El código {datos.codigo} se reemplaza por uno del rubro {rubro.codigo}.</li>}
          {(otraUnidad || otroRubro) && <li>Si después subís un Excel con el dato anterior, se mantiene lo que elijas acá.</li>}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">La planilla madre no cambia. Se aplica a todas las ubicaciones de esta tarea en el presupuesto.</p>
      )}

      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} className="btn-secondary">Cancelar</button>
        <button disabled={guardando || !factorValido || (!otraUnidad && !otroRubro)} className="btn-primary">{guardando ? "Guardando…" : "Guardar"}</button>
      </div>
    </form>
  );
}
