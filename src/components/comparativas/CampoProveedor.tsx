"use client";

import { useState } from "react";
import type { agruparContratistas } from "@/lib/directorio";
import { opcionParecida } from "@/lib/presupuestos/parecidas";
import { claveTexto } from "@/lib/presupuestos/texto";

const OTRO = "\u0000otro";

/**
 * Nombre de un proveedor: se elige entre los contratistas de ClickUp o se escribe uno que todavía no está.
 * Un nombre ya cargado que no figura entre las opciones se respeta.
 */
export function CampoProveedor({ valor, onCambio, contratistas, porRubro, rubro, posicion, disabled, className }: {
  valor: string;
  onCambio: (nombre: string) => void;
  contratistas: string[];
  /** Los mismos contratistas separados por rubro. Null: todavía no se leyó el directorio. */
  porRubro: ReturnType<typeof agruparContratistas> | null;
  /** Rubro de la comparativa: sus proveedores van primero. */
  rubro: string;
  posicion: number;
  disabled: boolean;
  className: string;
}) {
  const [escribiendo, setEscribiendo] = useState(false);
  const etiqueta = `Nombre del proveedor ${posicion}`;
  // Sin las opciones de ClickUp (no respondió o no hay listas vinculadas) se escribe a mano
  if (escribiendo || !contratistas.length)
    return (
      <input
        autoFocus={escribiendo}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        onBlur={() => {
          // Si lo que se escribió ya está en ClickUp, queda con el nombre de allá
          const igual = contratistas.find((c) => claveTexto(c) === claveTexto(valor));
          if (igual && igual !== valor) onCambio(igual);
          setEscribiendo(false);
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        list="proveedores-conocidos"
        disabled={disabled}
        className={className}
        placeholder={escribiendo ? "Nombre del proveedor" : `Proveedor ${posicion}`}
        aria-label={etiqueta}
      />
    );
  const preferido = porRubro && rubro ? opcionParecida(rubro, porRubro.grupos.map((g) => g.rubro)) : null;
  const opciones = (nombres: string[]) => nombres.map((c) => <option key={c} value={c}>{c}</option>);
  // El desplegable del navegador corta los nombres largos: se muestra el texto completo y el desplegable va encima, invisible
  return (
    <span className="relative block min-w-0 flex-1 rounded-lg focus-within:outline-2 focus-within:outline-celeste">
      <span aria-hidden className={`${className} flex items-center gap-1 text-left leading-tight ${disabled ? "opacity-60" : ""}`}>
        <span className={`min-w-0 flex-1 break-words ${valor ? "" : "font-normal text-slate-500"}`}>{valor || "Elegí el proveedor"}</span>
        <span className="text-xs text-slate-500">▾</span>
      </span>
      <select
        value={valor}
        onChange={(e) => {
          if (e.target.value !== OTRO) return onCambio(e.target.value);
          onCambio("");
          setEscribiendo(true);
        }}
        disabled={disabled}
        title={valor || undefined}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
        aria-label={etiqueta}
      >
        <option value="">Elegí el proveedor {posicion}</option>
        {valor && !contratistas.includes(valor) && <option value={valor}>{valor}</option>}
        <option value={OTRO}>✏️ Escribir uno que no está…</option>
        {porRubro?.grupos.length ? (
          <>
            {[...porRubro.grupos].sort((a, b) => Number(b.rubro === preferido) - Number(a.rubro === preferido)).map((g) => <optgroup key={g.rubro} label={g.rubro}>{opciones(g.nombres)}</optgroup>)}
            {porRubro.sinRubro.length > 0 && <optgroup label="Sin rubro">{opciones(porRubro.sinRubro)}</optgroup>}
          </>
        ) : opciones(contratistas)}
      </select>
    </span>
  );
}
