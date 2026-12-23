"use client";

import { useState } from "react";

/** Copia un texto y avisa que se copió. */
export function Copiar({ texto, children = "Copiar enlace", className = "btn-secondary" }: { texto: string; children?: React.ReactNode; className?: string }) {
  const [estado, setEstado] = useState<"" | "ok" | "error">("");
  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setEstado("ok");
    } catch {
      setEstado("error");
    }
    setTimeout(() => setEstado(""), 2500);
  }
  return (
    <button type="button" className={className} onClick={copiar}>
      {estado === "ok" ? "✓ Copiado" : estado === "error" ? "No se pudo copiar" : children}
    </button>
  );
}
