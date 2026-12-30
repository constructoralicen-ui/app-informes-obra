"use client";

import { useState, useTransition } from "react";
import { vincularObra, type Resultado } from "@/app/acciones";
import type { ObraAsociada } from "@/lib/obrasNuevas";
import { Aviso } from "./Aviso";
import { CampoOpcion } from "./CampoOpcion";

/** Una obra con su lista de ClickUp y su opción del desplegable Obra. Siempre avisa cómo quedó. */
export function VincularObra({ obra, opciones }: { obra: ObraAsociada; opciones: string[] }) {
  const guardada = obra.lista ?? "";
  const [lista, setLista] = useState(guardada);
  const [opcion, setOpcion] = useState(obra.opcion ?? "");
  const sinCambios = lista.trim() === guardada && (obra.confirmada ? opcion === obra.opcion : !opcion);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [guardando, iniciar] = useTransition();

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setResultado(null);
    iniciar(async () => {
      try {
        const r = await vincularObra(obra.id, lista, opcion || null);
        setResultado(r);
        if (r.ok) setLista(r.lista ?? "");
      } catch {
        setResultado({ ok: false, mensaje: "No se pudo guardar. Revisá la conexión y probá de nuevo." });
      }
    });
  }

  return (
    <form onSubmit={enviar} className="grid items-end gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_14rem_18rem_7rem]">
      <span className="min-w-0 self-center break-words text-sm">
        <b>{obra.nombre}</b> {!obra.activa && <span className="text-xs text-slate-400">(archivada)</span>}{" "}
        {guardada ? <span className="text-xs text-emerald-700">✓ vinculada</span> : <span className="text-xs text-amber-600">sin lista</span>}
        {!obra.confirmada && <span className="block text-xs text-amber-600">{obra.opcion ? "Opción sugerida: revisala y guardá" : "Falta elegir la opción del desplegable"}</span>}
        {obra.comparte && <span className="block text-xs text-amber-600">{obra.comparte} usa la misma opción</span>}
      </span>
      <label className="min-w-0">
        <span className="label">Lista de ClickUp</span>
        <input
          value={lista}
          onChange={(e) => { setLista(e.target.value); setResultado(null); }}
          className="input"
          placeholder="Enlace o número de la lista"
          aria-label={`Lista de ClickUp de ${obra.nombre}`}
        />
      </label>
      <CampoOpcion opciones={opciones} valor={opcion} cambiar={(o) => { setOpcion(o); setResultado(null); }} obra={obra.nombre} />
      <button disabled={guardando || sinCambios} className="btn-secondary py-2 disabled:opacity-40">{guardando ? "Guardando…" : "Guardar"}</button>
      {resultado && <Aviso {...resultado} className="col-span-full" />}
    </form>
  );
}
