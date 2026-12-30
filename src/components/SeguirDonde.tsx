"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { leerAbiertos, quitarAbierto, type Abierto } from "@/lib/abiertos";

/** En el inicio: lo último que quedó abierto en este dispositivo (la ✕ solo lo saca de acá, no lo borra). */
export function SeguirDonde() {
  const [lista, setLista] = useState<Abierto[]>([]);
  useEffect(() => queueMicrotask(() => setLista(leerAbiertos().slice(0, 3))), []);
  if (!lista.length) return null;
  return (
    <section aria-label="Seguir donde quedaste" className="card space-y-2 p-4">
      <h2 className="font-semibold">Seguir donde quedaste</h2>
      <ul className="flex flex-wrap gap-2">
        {lista.map((a) => (
          <li key={a.href} className="flex min-w-0 max-w-full items-center rounded-xl border border-slate-300">
            <Link href={a.href} className="min-w-0 break-words py-2 pl-3 text-sm hover:text-celeste">{a.texto} →</Link>
            <button
              type="button"
              aria-label={`Quitar ${a.texto} de esta lista`}
              title="Quitar de esta lista (no lo borra)"
              onClick={() => { quitarAbierto(a.href); setLista((xs) => xs.filter((x) => x.href !== a.href)); }}
              className="px-3 py-2 text-slate-500 hover:text-slate-900"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
