"use client";

import { useEffect, useRef } from "react";

/** Ventana sobre la pantalla. Se cierra con Escape, con la ✕ o tocando afuera. */
export function Ventana({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={titulo}
      onCancel={(e) => { e.preventDefault(); onCerrar(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}
      className="m-auto w-[calc(100vw-2rem)] max-w-3xl rounded-2xl border border-slate-300 bg-panel p-0 text-slate-900 shadow-xl backdrop:bg-black/60"
    >
      <div className="flex max-h-[85vh] flex-col">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="text-slate-500 hover:text-slate-900">✕</button>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto p-5">{children}</div>
      </div>
    </dialog>
  );
}
