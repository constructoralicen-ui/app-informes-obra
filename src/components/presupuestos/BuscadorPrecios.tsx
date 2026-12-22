"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { coincide } from "@/lib/presupuestos/busqueda";
import { claveTexto } from "@/lib/presupuestos/texto";

export interface Sugerencia { tipo: "Rubro" | "Tarea" | "Material"; texto: string }

const MAXIMO = 10;

/** Buscador de Consulta de precios: sugiere rubros, tareas y materiales mientras se escribe. */
export function BuscadorPrecios({ inicial, ver, placeholder, sugerencias }: { inicial: string; ver: string | null; placeholder: string; sugerencias: Sugerencia[] }) {
  const router = useRouter();
  const id = useId();
  const [q, setQ] = useState(inicial);
  const [abierto, setAbierto] = useState(false);
  const [marcada, setMarcada] = useState(-1);
  const buscado = claveTexto(q);

  const opciones = useMemo(() => {
    if (!buscado) return [];
    // Primero lo que empieza con lo escrito, después donde empieza una palabra y al final el resto
    const puesto = (texto: string) => {
      const t = claveTexto(texto);
      return t.startsWith(buscado) ? 0 : ` ${t}`.includes(` ${buscado}`) ? 1 : 2;
    };
    const orden = sugerencias
      .filter((s) => coincide(s.texto, buscado))
      .map((s) => ({ s, p: puesto(s.texto) - (s.tipo === "Rubro" ? 0.5 : 0) }))
      .sort((a, b) => a.p - b.p);
    // Si hay de los dos, que los materiales no tapen a las tareas ni al revés
    const tareas = orden.filter((x) => x.s.tipo === "Tarea");
    const otras = orden.filter((x) => x.s.tipo !== "Tarea");
    const lugar = Math.max(MAXIMO / 2, MAXIMO - tareas.length);
    return [...otras.slice(0, lugar), ...tareas].slice(0, MAXIMO).sort((a, b) => a.p - b.p).map((x) => x.s);
  }, [sugerencias, buscado]);
  const mostrar = abierto && opciones.length > 0;

  const ir = (texto: string) => {
    setQ(texto);
    setAbierto(false);
    setMarcada(-1);
    const p = new URLSearchParams({ ...(ver && { ver }), ...(texto.trim() && { q: texto.trim() }) }).toString();
    router.push(`/presupuestos/precios${p && `?${p}`}`);
  };
  const tecla = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setAbierto(false);
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if (!opciones.length) return;
    e.preventDefault();
    setAbierto(true);
    const total = opciones.length + 1; // la posición extra es el campo, sin ninguna marcada
    setMarcada((m) => ((m + 1 + (e.key === "ArrowDown" ? 1 : -1) + total) % total) - 1);
  };

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); ir(mostrar && marcada >= 0 ? opciones[marcada].texto : q); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAbierto(false); }}
      className="relative flex gap-2"
    >
      <input
        value={q}
        onChange={(e) => { setQ(e.target.value); setAbierto(true); setMarcada(-1); }}
        onKeyDown={tecla}
        autoFocus
        autoComplete="off"
        role="combobox"
        aria-expanded={mostrar}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={mostrar && marcada >= 0 ? `${id}-${marcada}` : undefined}
        aria-label={placeholder}
        className="input"
        placeholder={placeholder}
      />
      <button className="btn-primary">Buscar</button>
      {inicial && <button type="button" onClick={() => ir("")} className="btn-secondary">Limpiar</button>}
      {mostrar && (
        <ul id={id} role="listbox" aria-label="Sugerencias" className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-300 bg-panel p-1 shadow-2xl">
          {opciones.map((s, i) => (
            <li
              key={`${s.tipo}|${s.texto}`}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === marcada}
              onMouseDown={(e) => e.preventDefault()} // que el campo no pierda el foco antes del clic
              onClick={() => ir(s.texto)}
              className={`flex cursor-pointer items-baseline gap-3 rounded-lg px-3 py-2 text-sm hover:bg-slate-100 ${i === marcada ? "bg-slate-100" : ""}`}
            >
              <span className="min-w-0 flex-1">{s.texto}</span>
              <span className="shrink-0 text-xs text-slate-500">{s.tipo}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
