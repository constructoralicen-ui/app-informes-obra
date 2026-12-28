"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Listado de opciones suelto sobre la página, pegado a un campo (la tabla se desplaza y lo cortaría). Se abre hacia
 * donde haya lugar, se cierra si se mueve la página y se recorre con las flechas.
 */
export function useListado<C extends HTMLElement>(anchoMinimo: number) {
  const campo = useRef<C>(null);
  const [lugar, setLugar] = useState<{ left: number; top?: number; bottom?: number; width: number; maxHeight: number } | null>(null);
  const [marcada, setMarcada] = useState(-1);
  const cerrar = () => { setLugar(null); setMarcada(-1); };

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
    const width = Math.max(r.width, anchoMinimo);
    setMarcada(-1);
    setLugar({
      left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
      width,
      maxHeight: Math.min(480, (arriba ? r.top : abajo) - 12),
      ...(arriba ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
    });
  };
  /** Mueve la marca con las flechas. La posición extra es el campo, sin ninguna marcada. */
  const flechas = (e: React.KeyboardEvent, cuantas: number) => {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !cuantas) return;
    e.preventDefault();
    const n = cuantas + 1;
    setMarcada((m) => ((m + 1 + (e.key === "ArrowDown" ? 1 : -1) + n) % n) - 1);
  };
  return { campo, lugar, marcada, abrir, cerrar, flechas };
}

export const CLASE_LISTADO = "fixed z-40 overflow-y-auto rounded-xl border border-slate-300 bg-slate-100 pb-2 shadow-2xl";
