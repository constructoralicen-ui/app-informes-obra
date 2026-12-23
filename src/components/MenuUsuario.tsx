"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

/** En la web: lo propio de cada usuario (ingreso con huella o PIN y salir), en un menú con su nombre. */
export function MenuUsuario({ nombre }: { nombre: string }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [abierto]);

  const item = "block w-full rounded-lg px-3 py-2 text-left text-slate-800 hover:bg-slate-100";
  return (
    <div ref={caja} className="relative">
      <button
        className="flex items-center gap-1 text-slate-600 hover:text-slate-900"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
      >
        👤 <span className="max-w-32 truncate">{nombre}</span> <span className="text-xs">▾</span>
      </button>
      {abierto && (
        <div className="absolute right-0 top-8 z-30 w-56 space-y-1 rounded-xl border border-slate-300 bg-panel p-2 shadow-2xl">
          <Link href="/seguridad" className={item} onClick={() => setAbierto(false)}>🔒 Ingreso con huella o PIN</Link>
          <form action="/logout" method="post">
            <button className={`${item} text-red-600`}>↩ Salir</button>
          </form>
        </div>
      )}
    </div>
  );
}
