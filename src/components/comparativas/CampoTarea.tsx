"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SugerenciaPrecio } from "@/lib/comparativas/sugerencias";
import { pesos } from "@/lib/presupuestos/formato";

/**
 * Opciones agrupadas por fuente, cada una con su rubro, su precio y de dónde sale. Arriba, cuántas hay de cada fuente:
 * al tocar una se va directo a ese grupo. Con `soloPrecio`, las que no tienen precio no se eligen.
 */
export function OpcionesPrecio({ opciones, marcada, soloPrecio, onElegir }: { opciones: SugerenciaPrecio[]; marcada?: number; soloPrecio?: boolean; onElegir: (s: SugerenciaPrecio) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const fuentes = [...new Set(opciones.map((s) => s.fuente))];
  useEffect(() => {
    if (marcada != null && marcada >= 0) caja.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [marcada]);
  if (!opciones.length) return null;
  return (
    <div ref={caja}>
      <div className="sticky top-0 z-10 flex flex-wrap gap-x-4 gap-y-1 border-b border-slate-300 bg-slate-100 px-3 py-2 text-xs">
        {fuentes.map((f) => (
          <button
            key={f}
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => caja.current?.querySelector(`[data-fuente="${f}"]`)?.scrollIntoView({ block: "start" })}
            className="text-slate-600 hover:text-celeste"
          >
            {f} <b className="font-semibold text-slate-900">{opciones.filter((s) => s.fuente === f).length}</b>
          </button>
        ))}
      </div>
      {opciones.map((s, i) => (
        <div key={s.clave}>
          {s.fuente !== opciones[i - 1]?.fuente && <p data-fuente={s.fuente} className="scroll-mt-9 px-3 pb-1 pt-2 text-[0.65rem] font-bold uppercase tracking-wide text-celeste">{s.fuente}</p>}
          <button
            type="button"
            role="option"
            aria-selected={i === marcada}
            disabled={soloPrecio && s.precio == null}
            // Antes que el campo pierda el foco: si no, el listado se cierra y no se llega a elegir
            onMouseDown={(e) => { e.preventDefault(); onElegir(s); }}
            onClick={(e) => { if (e.detail === 0) onElegir(s); }}
            className={`flex w-full scroll-mt-9 items-start gap-3 px-3 py-1.5 text-left text-sm enabled:hover:bg-slate-200 disabled:opacity-60 ${i === marcada ? "bg-slate-200" : ""}`}
          >
            <span className="min-w-0 flex-1">
              {s.nombre}
              {s.fuente !== "Preciario de materiales" && (
                <span className="block text-xs text-slate-500">
                  {s.rubro && `${s.rubro} · `}
                  <span className={s.precio == null ? "text-amber-700" : ""}>{s.origen}</span>
                </span>
              )}
            </span>
            <span className="shrink-0 whitespace-nowrap font-semibold">{s.precio == null ? "Sin precio" : pesos(s.precio)}<span className="text-xs font-normal text-slate-500"> / {s.unidad || "—"}</span></span>
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Nombre de una tarea con sugerencias de precio mientras se escribe. Si se pega una lista (de Excel o de un
 * mensaje), cada renglón pasa a ser una tarea.
 */
export function CampoTarea({ id, valor, disabled, buscar, onCambio, onElegir, onPegar }: {
  id: string;
  valor: string;
  disabled: boolean;
  buscar: (texto: string) => SugerenciaPrecio[];
  onCambio: (texto: string) => void;
  onElegir: (s: SugerenciaPrecio) => void;
  onPegar: (filas: string[][]) => void;
}) {
  const campo = useRef<HTMLTextAreaElement>(null);
  const [lugar, setLugar] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null>(null);
  const [marcada, setMarcada] = useState(-1);
  const opciones = lugar ? buscar(valor) : [];
  const cerrar = () => { setLugar(null); setMarcada(-1); };

  // El listado va suelto sobre la página (la tabla se desplaza y lo cortaría): si se mueve la página, se cierra
  const abierto = !!lugar;
  useEffect(() => {
    if (!abierto) return;
    const mover = (e: Event) => { if (!(e.target instanceof Element && e.target.closest("[data-sugerencias]"))) setLugar(null); };
    window.addEventListener("scroll", mover, true);
    return () => window.removeEventListener("scroll", mover, true);
  }, [abierto]);

  const abrir = () => {
    const r = campo.current!.getBoundingClientRect();
    const abajo = window.innerHeight - r.bottom;
    const arriba = abajo < 360 && r.top > abajo;
    setLugar({
      left: r.left,
      width: Math.max(r.width, 560),
      maxHeight: Math.min(480, (arriba ? r.top : abajo) - 12),
      ...(arriba ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
  };

  return (
    <>
      <textarea
        ref={campo}
        id={id}
        rows={1}
        value={valor}
        disabled={disabled}
        aria-label="Tarea"
        placeholder="Escribí la tarea o pegá una lista"
        className="input field-sizing-content resize-none px-2 py-1.5"
        onChange={(e) => { onCambio(e.target.value.replace(/\n/g, " ")); setMarcada(-1); abrir(); }}
        onBlur={cerrar}
        onPaste={(e) => {
          const filas = e.clipboardData.getData("text").split(/\r?\n/).map((l) => l.split("\t").map((x) => x.trim())).filter((f) => f[0]);
          if (filas.length < 2 && (filas[0]?.length ?? 0) < 2) return;
          e.preventDefault();
          cerrar();
          onPegar(filas);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") cerrar();
          else if (e.key === "Enter") {
            e.preventDefault();
            if (opciones[marcada]) { onElegir(opciones[marcada]); cerrar(); }
          } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && opciones.length) {
            e.preventDefault();
            const n = opciones.length + 1; // la posición extra es el campo, sin ninguna marcada
            setMarcada((m) => ((m + 1 + (e.key === "ArrowDown" ? 1 : -1) + n) % n) - 1);
          }
        }}
      />
      {lugar && opciones.length > 0 && createPortal(
        <div data-sugerencias role="listbox" style={lugar} className="fixed z-40 overflow-y-auto rounded-xl border border-slate-300 bg-slate-100 pb-2 shadow-2xl">
          <OpcionesPrecio opciones={opciones} marcada={marcada} onElegir={(s) => { onElegir(s); cerrar(); }} />
        </div>,
        document.body,
      )}
    </>
  );
}
