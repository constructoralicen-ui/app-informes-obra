"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { GrupoConfiguracion } from "@/lib/configuracion";
import type { Pendientes } from "@/lib/pendientes";
import { Numero } from "@/components/Numero";

function useActual(grupos: GrupoConfiguracion[]) {
  const ruta = usePathname();
  for (const g of grupos) {
    const seccion = g.secciones.find((s) => ruta === s.href);
    if (seccion) return { grupo: g.nombre, seccion };
  }
  return null;
}

/** Menú de Configuración: fijo a la izquierda en la web, desplegable en pantallas chicas. */
export function MenuConfiguracion({ grupos, pendientes }: { grupos: GrupoConfiguracion[]; pendientes: Pendientes }) {
  const actual = useActual(grupos);
  const movil = useRef<HTMLDetailsElement>(null);
  const total = Object.values(pendientes).reduce((a, b) => a + b, 0);

  const lista = grupos.map((g) => (
    <div key={g.nombre}>
      <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{g.nombre}</p>
      {g.secciones.map((s) => {
        const activa = s === actual?.seccion;
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={activa ? "page" : undefined}
            onClick={() => { if (movil.current) movil.current.open = false; }}
            className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 lg:py-1.5 ${
              activa ? "bg-navy font-semibold text-white" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            {s.texto}
            {s.aviso && <Numero n={pendientes[s.aviso]} />}
          </Link>
        );
      })}
    </div>
  ));

  return (
    <>
      <nav aria-label="Configuración" className="no-print sticky top-18 hidden max-h-[calc(100vh-5.5rem)] space-y-4 self-start overflow-y-auto border-r border-slate-200 pr-3 text-sm lg:block">
        {lista}
      </nav>
      {actual && (
        <details ref={movil} className="group/menu no-print card p-0 lg:hidden">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
            <span className="flex-1">☰ Menú de configuración</span>
            <Numero n={total} />
            <span className="text-xs transition-transform group-open/menu:rotate-180">▾</span>
          </summary>
          <nav aria-label="Configuración" className="space-y-4 border-t border-slate-200 p-3">{lista}</nav>
        </details>
      )}
    </>
  );
}

export function TituloConfiguracion({ grupos }: { grupos: GrupoConfiguracion[] }) {
  const actual = useActual(grupos);
  return (
    <div>
      {actual && <p className="text-xs font-semibold uppercase tracking-widest text-celeste">{actual.grupo}</p>}
      <h1 className="text-2xl font-bold">{actual ? (actual.seccion.titulo ?? actual.seccion.texto) : "Configuración"}</h1>
    </div>
  );
}
