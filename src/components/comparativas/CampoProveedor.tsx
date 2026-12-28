"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { OpcionProveedor } from "@/lib/directorio";
import { claveTexto } from "@/lib/presupuestos/texto";
import { CLASE_LISTADO, useListado } from "./useListado";

/**
 * Nombre de un proveedor. Al entrar muestra los contratistas por rubro y, mientras se escribe, los más parecidos.
 * Si se escribe uno que no está, queda como proveedor nuevo.
 */
export function CampoProveedor({ valor, onCambio, contratistas, buscar, posicion, disabled, className }: {
  valor: string;
  onCambio: (nombre: string) => void;
  contratistas: string[];
  buscar: (texto: string) => OpcionProveedor[];
  posicion: number;
  disabled: boolean;
  className: string;
}) {
  const { campo, lugar, marcada, abrir, cerrar, flechas } = useListado<HTMLTextAreaElement>(360);
  /** Lo que se está escribiendo; null mientras no se cambió nada. Recién al terminar pasa a la comparativa. */
  const [escrito, setEscrito] = useState<string | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  const opciones = lugar ? buscar(escrito ?? "") : [];
  const esta = (nombre: string) => contratistas.find((c) => claveTexto(c) === claveTexto(nombre));
  const texto = (escrito ?? "").trim();
  useEffect(() => {
    if (marcada >= 0) lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [marcada]);

  const elegir = (nombre: string) => {
    if (nombre !== valor) onCambio(nombre);
    setEscrito(null);
    cerrar();
  };
  // Si lo que se escribió ya está en ClickUp, queda con el nombre de allá
  const terminar = () => (escrito == null ? cerrar() : elegir(esta(texto) ?? texto));

  return (
    <span className="block min-w-0 flex-1">
      <textarea
        ref={campo}
        rows={1}
        value={escrito ?? valor}
        disabled={disabled}
        role="combobox"
        aria-expanded={!!lugar}
        aria-controls={`proveedores-${posicion}`}
        aria-label={`Nombre del proveedor ${posicion}`}
        placeholder="Buscá el proveedor"
        className={`${className} field-sizing-content resize-none`}
        // Queda seleccionado: al escribir se reemplaza el que estaba
        onFocus={(e) => { e.target.select(); abrir(); }}
        onClick={(e) => { if (escrito == null) e.currentTarget.select(); if (!lugar) abrir(); }}
        onChange={(e) => { setEscrito(e.target.value.replace(/\n/g, " ")); abrir(); }}
        onBlur={terminar}
        onKeyDown={(e) => {
          if (e.key === "Escape") { setEscrito(null); cerrar(); }
          else if (e.key === "Enter") {
            e.preventDefault();
            if (opciones[marcada]) elegir(opciones[marcada].nombre);
            else terminar();
          } else flechas(e, opciones.length);
        }}
      />
      {!lugar && valor && contratistas.length > 0 && !esta(valor) && <span className="mt-1 block text-left text-[0.65rem] font-normal leading-tight text-amber-700">No está entre los contratistas de ClickUp</span>}
      {lugar && (opciones.length > 0 || texto) && createPortal(
        <div ref={lista} id={`proveedores-${posicion}`} data-sugerencias role="listbox" aria-label="Proveedores" style={lugar} onMouseDown={(e) => e.preventDefault()} className={CLASE_LISTADO}>
          {opciones.map((o, i) => (
            <div key={`${o.grupo}|${o.nombre}`}>
              {o.grupo !== opciones[i - 1]?.grupo && <p className="px-3 pb-1 pt-2 text-[0.65rem] font-bold uppercase tracking-wide text-celeste">{o.grupo}</p>}
              <button
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === marcada}
                // Antes que el campo pierda el foco: si no, el listado se cierra y no se llega a elegir
                onMouseDown={(e) => { e.preventDefault(); elegir(o.nombre); }}
                className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-200 ${i === marcada ? "bg-slate-200" : ""}`}
              >
                {o.nombre}
                {o.detalle && <span className="block text-xs text-slate-500">{o.detalle}</span>}
              </button>
            </div>
          ))}
          {texto && !opciones.some((o) => claveTexto(o.nombre) === claveTexto(texto)) && (
            <button type="button" tabIndex={-1} onMouseDown={(e) => { e.preventDefault(); terminar(); }} className="mt-1 block w-full border-t border-slate-300 px-3 py-2 text-left text-sm text-celeste hover:bg-slate-200">
              ✏️ Usar «{texto}» como proveedor nuevo
            </button>
          )}
        </div>,
        document.body,
      )}
    </span>
  );
}
