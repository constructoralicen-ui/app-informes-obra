"use client";

export function BotonImprimir() {
  return <button className="btn-secondary" onClick={() => window.print()}>Descargar PDF</button>;
}
