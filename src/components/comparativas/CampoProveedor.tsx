"use client";

import { useState } from "react";
import { claveTexto } from "@/lib/presupuestos/texto";

const OTRO = "\u0000otro";

/**
 * Nombre de un proveedor: se elige entre los contratistas de ClickUp o se escribe uno que todavía no está.
 * Un nombre ya cargado que no figura entre las opciones se respeta.
 */
export function CampoProveedor({ valor, onCambio, contratistas, posicion, disabled, className }: {
  valor: string;
  onCambio: (nombre: string) => void;
  contratistas: string[];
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
  return (
    <select
      value={valor}
      onChange={(e) => {
        if (e.target.value !== OTRO) return onCambio(e.target.value);
        onCambio("");
        setEscribiendo(true);
      }}
      disabled={disabled}
      className={className}
      aria-label={etiqueta}
    >
      <option value="">Elegí el proveedor {posicion}</option>
      {valor && !contratistas.includes(valor) && <option value={valor}>{valor}</option>}
      <option value={OTRO}>✏️ Escribir uno que no está…</option>
      {contratistas.map((c) => <option key={c} value={c}>{c}</option>)}
    </select>
  );
}
