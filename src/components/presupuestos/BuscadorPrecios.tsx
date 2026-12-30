"use client";

import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { buscadorConsulta, porRubro, type Consultable } from "@/lib/presupuestos/consulta";
import { pesos } from "@/lib/presupuestos/formato";

const PLURAL = { Tarea: "tareas", Material: "materiales" } as const;

/** Buscador de Consulta de precios: mientras se escribe sugiere todo lo que corresponde, dividido por rubro. */
export function BuscadorPrecios({ inicial, ver, placeholder, lista }: { inicial: string; ver: string | null; placeholder: string; lista: Consultable[] }) {
  const router = useRouter();
  const id = useId();
  const [q, setQ] = useState(inicial);
  const [abierto, setAbierto] = useState(false);
  const [marcada, setMarcada] = useState(-1);
  const caja = useRef<HTMLDivElement>(null);
  const buscar = useMemo(() => buscadorConsulta(lista), [lista]);
  // Con cientos de opciones, que dibujarlas no trabe la escritura
  const buscado = useDeferredValue(q);

  const grupos = useMemo(() => {
    // El título de cada rubro también se elige: por eso cuenta como una posición más
    const armados: (ReturnType<typeof porRubro>[number] & { desde: number })[] = [];
    let desde = 0;
    for (const g of porRubro(buscar(buscado))) {
      armados.push({ ...g, desde });
      desde += g.lista.length + 1;
    }
    return armados;
  }, [buscar, buscado]);
  const opciones = useMemo(() => grupos.flatMap((g) => [g.rubro, ...g.lista.map((x) => x.nombre)]), [grupos]);
  const dosTipos = new Set(grupos.map((g) => g.tipo)).size > 1;
  const mostrar = abierto && opciones.length > 0;

  useEffect(() => {
    if (marcada >= 0) caja.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [marcada]);

  /** `elegida`: se busca ese nombre tal cual, sin sumar los parecidos. */
  const ir = (texto: string, elegida = false) => {
    setQ(texto);
    setAbierto(false);
    setMarcada(-1);
    const p = new URLSearchParams({ ...(ver && { ver }), ...(texto.trim() && { q: texto.trim() }), ...(elegida && { exacta: "1" }) }).toString();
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
  const opcion = (i: number) => ({
    id: `${id}-${i}`,
    role: "option",
    "aria-selected": i === marcada,
    onClick: () => ir(opciones[i], true),
  });

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (mostrar && opciones[marcada]) ir(opciones[marcada], true); else ir(q); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setAbierto(false); }}
      className="relative flex gap-2"
    >
      <input
        value={q}
        onChange={(e) => { setQ(e.target.value); setAbierto(true); setMarcada(-1); caja.current?.scrollTo(0, 0); }}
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
        // Que el campo no pierda el foco antes del clic
        <div ref={caja} onMouseDown={(e) => e.preventDefault()} className="absolute inset-x-0 top-full z-20 mt-1 max-h-[60vh] overflow-y-auto rounded-xl border border-slate-300 bg-slate-100 pb-2 shadow-2xl">
          {grupos.length > 1 && (
            <div className="sticky top-0 z-10 flex gap-x-4 overflow-x-auto whitespace-nowrap border-b border-slate-300 bg-slate-100 px-3 py-2 text-xs">
              {grupos.map((g) => (
                <button key={g.clave} type="button" tabIndex={-1} onClick={() => document.getElementById(`${id}-${g.desde}`)?.scrollIntoView({ block: "start" })} className="text-slate-600 hover:text-celeste">
                  {g.rubro}{dosTipos && ` (${PLURAL[g.tipo]})`} <b className="font-semibold text-slate-900">{g.lista.length}</b>
                </button>
              ))}
            </div>
          )}
          <div id={id} role="listbox" aria-label="Sugerencias">
            {grupos.map((g) => (
              <div key={g.clave} role="group" aria-label={g.rubro}>
                <div {...opcion(g.desde)} title="Ver todo el rubro" className={`flex cursor-pointer scroll-mt-9 items-baseline gap-3 px-3 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-celeste hover:underline ${g.desde === marcada ? "bg-slate-200" : ""}`}>
                  <span className="min-w-0 flex-1">{g.rubro}{dosTipos && ` · ${PLURAL[g.tipo]}`}</span>
                  <span className="shrink-0 font-normal normal-case tracking-normal">Ver todo el rubro</span>
                </div>
                {g.lista.map((x, n) => {
                  const i = g.desde + n + 1;
                  return (
                    <div key={x.id} {...opcion(i)} className={`flex cursor-pointer scroll-mt-9 items-baseline gap-3 px-3 py-1.5 text-sm hover:bg-slate-200 ${i === marcada ? "bg-slate-200" : ""}`}>
                      <span className="min-w-0 flex-1">{x.nombre}</span>
                      <span className="shrink-0 whitespace-nowrap font-semibold">{x.precio == null ? <span className="font-normal text-slate-500">Sin precio</span> : pesos(x.precio)}<span className="text-xs font-normal text-slate-500"> / {x.unidad || "—"}</span></span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
