"use client";

import { useState } from "react";
import { coincide, parecido } from "@/lib/presupuestos/busqueda";

export interface MaterialOpcion { id: string; codigo: string | null; nombre: string; unidad: string; rubro_id: string | null }

/**
 * Buscador de materiales que muestra resultados mientras se escribe.
 * Sin texto sugiere los de nombre parecido a `parecidoA`. Con `onNuevo` ofrece crear lo que se escribió.
 */
export function ElegirMaterial({ materiales, parecidoA, onElegir, onNuevo, placeholder }: {
  materiales: MaterialOpcion[];
  parecidoA?: string;
  onElegir: (m: MaterialOpcion) => void;
  onNuevo?: (nombre: string) => void;
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const buscado = q.trim();
  const opciones = buscado
    ? materiales.filter((m) => coincide(`${m.nombre} ${m.codigo ?? ""}`, buscado))
    : parecidoA
      ? materiales
          .map((m) => ({ m, p: parecido(m.nombre, parecidoA) }))
          .filter((x) => x.p >= 0.3)
          .sort((a, b) => b.p - a.p)
          .slice(0, 8)
          .map((x) => x.m)
      : [];
  return (
    <div className="space-y-1">
      <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder={placeholder ?? "Buscar material…"} aria-label="Buscar material" />
      {(buscado || opciones.length > 0) && (
        <div className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 p-1">
          {!buscado && <p className="px-2 py-1 text-xs text-slate-500">Nombres parecidos</p>}
          {opciones.slice(0, 50).map((m) => (
            <button key={m.id} type="button" onClick={() => { setQ(""); onElegir(m); }} className="flex w-full gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100">
              <span className="w-16 shrink-0 text-xs text-celeste">{m.codigo}</span>
              <span className="flex-1">{m.nombre}</span>
              <span className="text-slate-500">{m.unidad}</span>
            </button>
          ))}
          {buscado && !opciones.length && <p className="px-2 py-1.5 text-sm text-slate-500">Ningún material coincide.</p>}
          {buscado && onNuevo && (
            <button type="button" onClick={() => { setQ(""); onNuevo(buscado); }} className="w-full rounded-lg px-2 py-1.5 text-left text-sm font-semibold text-celeste hover:bg-slate-100">
              + Crear el material &quot;{buscado}&quot;
            </button>
          )}
        </div>
      )}
    </div>
  );
}
