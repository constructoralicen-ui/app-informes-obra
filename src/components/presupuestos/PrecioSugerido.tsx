"use client";

import { useState, useTransition } from "react";
import { resolverSugerencia } from "@/app/configuracion/precios/acciones";
import { numeroCampo, pesos } from "@/lib/presupuestos/formato";

export interface FilaSugerencia {
  id: string;
  tipo: "tarea" | "material";
  /** false: la tarea o el material se borró después de la sugerencia. */
  existe: boolean;
  nombre: string;
  unidad: string;
  unidadSugerida: string;
  actualMaterial: number | null;
  actualManoObra: number | null;
  material: number | null;
  manoObra: number | null;
  motivo: string | null;
  autor: string;
  detalle: string;
  /** El precio de material de la tarea sale de sumar sus materiales del preciario. */
  delPreciario: boolean;
}

/** Una sugerencia de precio pendiente, para aprobar (con el precio que quede escrito) o rechazar. */
export function PrecioSugerido({ s }: { s: FilaSugerencia }) {
  const [error, setError] = useState("");
  const [guardando, iniciar] = useTransition();
  const esTarea = s.tipo === "tarea";
  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const datos = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    setError("");
    iniciar(async () => {
      const r = await resolverSugerencia(datos).catch(() => ({ ok: false as const, mensaje: "No se pudo guardar. Revisá la conexión y probá de nuevo." }));
      if (!r.ok) setError(r.mensaje);
    });
  };
  return (
    <form onSubmit={enviar} className="card space-y-3 p-4">
      <input type="hidden" name="id" value={s.id} />
      <div>
        <p className="text-xs text-celeste">{esTarea ? "Tarea de la planilla madre" : "Material del preciario"}</p>
        <p className="font-semibold">{s.nombre} <span className="font-normal text-slate-500">({s.unidad})</span></p>
        <p className="text-sm text-slate-600">Sugerida por <b className="font-semibold">{s.autor}</b> <span className="text-slate-500">· {s.detalle}</span></p>
        {s.motivo && <p className="text-sm text-slate-600">Motivo: {s.motivo}</p>}
      </div>
      {!s.existe && <Aviso>Esta tarea o material ya no existe: solo se puede rechazar.</Aviso>}
      {s.existe && s.unidad.toUpperCase() !== s.unidadSugerida.toUpperCase() && (
        <Aviso>El precio se sugirió por {s.unidadSugerida} y ahora la unidad es {s.unidad}. Convertilo antes de aprobar.</Aviso>
      )}
      {s.delPreciario && s.material != null && (
        <Aviso>El material de esta tarea sale del preciario. Si aprobás un precio a mano, deja de actualizarse con el preciario. Para mantenerlo, vaciá ese campo y cambiá el precio del material en el preciario.</Aviso>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Campo nombre="precio_material" titulo={esTarea ? "$ Materiales s/IVA" : "$ s/IVA"} actual={s.actualMaterial} sugerido={s.material} />
        {esTarea && <Campo nombre="precio_mano_obra" titulo="$ Mano de obra s/IVA" actual={s.actualManoObra} sugerido={s.manoObra} />}
        <label className="min-w-40 flex-1">
          <span className="label">Observaciones</span>
          <input name="observaciones" className="input px-2" />
        </label>
        <div className="ml-auto flex gap-2">
          <button name="accion" value="aprobar" disabled={guardando || !s.existe} className="btn-primary px-3">{guardando ? "Guardando…" : "✓ Aprobar"}</button>
          <button name="accion" value="rechazar" disabled={guardando} className="btn-secondary px-3 text-red-600">✕ Rechazar</button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}

const Aviso = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{children}</p>;

function Campo({ nombre, titulo, actual, sugerido }: { nombre: string; titulo: string; actual: number | null; sugerido: number | null }) {
  const cambio = actual && sugerido != null ? sugerido / actual - 1 : null;
  return (
    <label className="w-44">
      <span className="label">{titulo}</span>
      <input name={nombre} defaultValue={numeroCampo(sugerido)} inputMode="decimal" placeholder="Sin cambios" className="input px-2 text-right" />
      <span className="block text-xs text-slate-500">
        Hoy: {actual == null ? "sin precio" : pesos(actual)}
        {cambio != null && ` (${cambio > 0 ? "+" : ""}${(cambio * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })} %)`}
      </span>
    </label>
  );
}
