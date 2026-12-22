"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface Pestana {
  href: string;
  texto: string;
  /** Pendientes para mostrar al lado del nombre. */
  aviso?: number;
}

/** Pestañas de un sector: cada una es una página. La primera es la dirección base del sector. */
export function Pestanas({ pestanas }: { pestanas: Pestana[] }) {
  const ruta = usePathname();
  return (
    <nav className="no-print flex gap-1 overflow-x-auto border-b border-slate-200 text-sm">
      {pestanas.map((p, i) => {
        const activa = i === 0 ? ruta === p.href : ruta.startsWith(p.href);
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={activa ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2 ${
              activa ? "border-celeste font-semibold text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {p.texto}
            {!!p.aviso && <span className="ml-2 rounded-full bg-coral px-2 py-0.5 text-xs font-bold text-white">{p.aviso}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
