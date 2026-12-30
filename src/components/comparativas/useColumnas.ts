"use client";

import { useCallback, useRef, useState } from "react";
import { zoomJusto } from "@/components/BarraZoom";

const TAREA_MIN = 220;
const TAREA_MAX = 480;
const TOTAL_MIN = 148;
const UNITARIO_MIN = 128;

/**
 * Anchos de la tabla de una comparativa, para que entre en la pantalla sin barra horizontal. El precio unitario de
 * cada proveedor se puede ocultar, y si no entran todos se ven solo los últimos que se pidieron.
 * Con la tabla achicada (zoom) entran más columnas, y sigue ocupando todo el ancho.
 * Devuelve también el ref de la caja que contiene la tabla. `fijas` es el ancho de las columnas que no cambian (unidad, cantidad).
 */
export function useColumnas(proveedores: string[], fijas: number) {
  // Primero los últimos proveedores: si no entran todos, quedan a la vista los primeros
  const [pedidos, setPedidos] = useState(() => [...proveedores].reverse());
  const [ancho, setAncho] = useState(1300);
  const [zoom, setZoom] = useState(1);
  const contenedor = useRef<HTMLDivElement>(null);
  const medir = useCallback((caja: HTMLDivElement | null) => {
    contenedor.current = caja;
    if (!caja) return;
    const observador = new ResizeObserver(() => setAncho(caja.clientWidth));
    observador.observe(caja);
    return () => observador.disconnect();
  }, []);

  const libre = Math.floor(ancho / zoom) - fijas - TAREA_MIN - proveedores.length * TOTAL_MIN;
  const entran = Math.max(1, Math.floor(libre / UNITARIO_MIN));
  const visibles = new Set(pedidos.filter((id) => proveedores.includes(id)).slice(-entran));
  // Lo que sobra se reparte: un tercio a la tarea y el resto a los proveedores
  const sobra = Math.max(0, libre - visibles.size * UNITARIO_MIN);
  const paraTarea = proveedores.length ? Math.min(TAREA_MAX - TAREA_MIN, Math.floor(sobra / 3)) : sobra;
  const extra = proveedores.length ? Math.floor((sobra - paraTarea) / (proveedores.length + visibles.size)) : 0;

  const mostrar = (id: string) => setPedidos((xs) => [...xs.filter((x) => x !== id), id]);
  const ocultar = (id: string) => setPedidos((xs) => xs.filter((x) => x !== id));
  /** Muestra todos los unitarios y achica la tabla hasta que entre completa. */
  const verEntera = () => {
    const tabla = contenedor.current?.querySelector("table")?.getBoundingClientRect();
    if (!tabla) return;
    const completa = fijas + TAREA_MIN + proveedores.length * (TOTAL_MIN + UNITARIO_MIN);
    setPedidos([...proveedores].reverse());
    setZoom(zoomJusto(Math.min(ancho / completa, (window.innerHeight * 0.75 * zoom) / tabla.height)));
  };
  const columnas = {
    zoom,
    setZoom,
    verEntera,
    /** Si se ve el precio unitario del proveedor. */
    abierto: (id: string) => visibles.has(id),
    columnas: (id: string) => (visibles.has(id) ? 2 : 1),
    /** Si se pueden ver los unitarios de todos a la vez. */
    entranTodos: entran >= proveedores.length,
    algunoAbierto: visibles.size > 0,
    mostrar,
    ocultar,
    mostrarTodos: () => setPedidos([...proveedores].reverse()),
    ocultarTodos: () => setPedidos([]),
    anchoTarea: TAREA_MIN + paraTarea,
    anchoUnitario: UNITARIO_MIN + extra,
    anchoTotal: TOTAL_MIN + extra,
  };
  return [columnas, medir] as const;
}
