"use client";

import { useRef, useState, useSyncExternalStore } from "react";

const CLAVE = "presupuestos-ancho-panel";
const MINIMO = 240;
const oyentes = new Set<() => void>();
const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => void oyentes.delete(f);
};
const leer = () => {
  try {
    return localStorage.getItem(CLAVE);
  } catch {
    return null; // almacenamiento bloqueado: queda el ancho de siempre
  }
};
const guardar = (ancho: number | null) => {
  try {
    if (ancho == null) localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, String(ancho));
  } catch {}
  oyentes.forEach((f) => f());
};

/**
 * Ancho del panel de rubros y tareas: se arrastra la barra (o flechas con el teclado), doble clic vuelve
 * al ancho original, y se recuerda en el navegador. ancho = null es el ancho original.
 */
export function useAnchoPanel() {
  const guardado = Number(useSyncExternalStore(suscribir, leer, () => null)) || null;
  const [arrastre, setArrastre] = useState<number | null>(null);
  const contenedor = useRef<HTMLDivElement>(null);

  const limitar = (px: number) => Math.round(Math.max(MINIMO, Math.min(px, (contenedor.current?.clientWidth ?? 1000) * 0.6)));
  const barra = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => e.currentTarget.setPointerCapture(e.pointerId),
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId) || !contenedor.current) return;
      setArrastre(limitar(e.clientX - contenedor.current.getBoundingClientRect().left));
    },
    onLostPointerCapture: () => {
      if (arrastre != null) guardar(arrastre);
      setArrastre(null);
    },
    onDoubleClick: () => guardar(null),
    onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const actual = e.currentTarget.getBoundingClientRect().left - (contenedor.current?.getBoundingClientRect().left ?? 0);
      guardar(limitar(actual + (e.key === "ArrowRight" ? 24 : -24)));
    },
  };
  return { ancho: arrastre ?? guardado, contenedor, barra };
}
