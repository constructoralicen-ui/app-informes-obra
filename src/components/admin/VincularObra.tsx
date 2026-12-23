"use client";

import { useState, useTransition } from "react";
import { vincularObra, type Resultado } from "@/app/acciones";
import type { Obra } from "@/lib/tipos";
import { Aviso } from "./Aviso";

export type ObraVinculo = Pick<Obra, "id" | "nombre" | "activa" | "clickup_list_id">;

/** Una obra con su lista de ClickUp. Siempre avisa cómo quedó. */
export function VincularObra({ obra }: { obra: ObraVinculo }) {
  const guardada = obra.clickup_list_id ?? "";
  const [lista, setLista] = useState(guardada);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [guardando, iniciar] = useTransition();

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    setResultado(null);
    iniciar(async () => {
      try {
        const r = await vincularObra(obra.id, lista);
        setResultado(r);
        if (r.ok) setLista(r.lista ?? "");
      } catch {
        setResultado({ ok: false, mensaje: "No se pudo guardar. Revisá la conexión y probá de nuevo." });
      }
    });
  }

  return (
    <form onSubmit={enviar} className="grid items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_16rem_7rem]">
      <span className="min-w-0 break-words text-sm">
        <b>{obra.nombre}</b> {!obra.activa && <span className="text-xs text-slate-400">(archivada)</span>}{" "}
        {guardada ? <span className="text-xs text-emerald-700">✓ vinculada</span> : <span className="text-xs text-amber-600">sin lista</span>}
      </span>
      <input
        value={lista}
        onChange={(e) => { setLista(e.target.value); setResultado(null); }}
        className="input"
        placeholder="Enlace o número de la lista"
        aria-label={`Lista de ClickUp de ${obra.nombre}`}
      />
      <button disabled={guardando || lista.trim() === guardada} className="btn-secondary py-2 disabled:opacity-40">{guardando ? "Guardando…" : "Guardar"}</button>
      {resultado && <Aviso {...resultado} className="col-span-full" />}
    </form>
  );
}
