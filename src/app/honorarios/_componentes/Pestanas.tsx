"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { nombreMes } from "../_lib/calculo";

const PESTANAS = [
  { href: "/honorarios", texto: "1. Ajuste mensual" },
  { href: "/honorarios/novedades", texto: "2. Novedades" },
  { href: "/honorarios/planilla", texto: "3. Planilla de obras" },
  { href: "/honorarios/documentos", texto: "4. Documentos" },
  { href: "/honorarios/analisis", texto: "5. Análisis" },
];

const clase = (activa: boolean) =>
  `whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold ${activa ? "bg-navy text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`;

/** Las cinco pestañas. Al cambiar de una a otra se mantiene el mes elegido. */
export function Pestanas() {
  const ruta = usePathname();
  const mes = useSearchParams().get("mes");
  return (
    <nav aria-label="Honorarios" className="no-print flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-panel p-1">
      {PESTANAS.map((p) => (
        <Link key={p.href} href={mes ? `${p.href}?mes=${mes}` : p.href} aria-current={ruta === p.href ? "page" : undefined} className={clase(ruta === p.href)}>
          {p.texto}
        </Link>
      ))}
    </nav>
  );
}

/** Vistas dentro de una pestaña (?ver=…). */
export function Vistas({ vistas, actual }: { vistas: { clave: string; texto: string }[]; actual: string }) {
  const ruta = usePathname();
  const mes = useSearchParams().get("mes");
  return (
    <nav aria-label="Vista" className="flex flex-wrap gap-1">
      {vistas.map((v) => (
        <Link
          key={v.clave}
          href={`${ruta}?${new URLSearchParams({ ...(mes ? { mes } : {}), ver: v.clave })}`}
          aria-current={actual === v.clave ? "page" : undefined}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${actual === v.clave ? "bg-celeste/15 text-celeste" : "text-slate-500 hover:text-slate-900"}`}
        >
          {v.texto}
        </Link>
      ))}
    </nav>
  );
}

export function ElegirMes({ periodo, meses }: { periodo: string; meses: string[] }) {
  const ruta = usePathname();
  const router = useRouter();
  return (
    <label className="flex items-center gap-2 text-sm font-semibold">
      Mes
      <select className="input w-auto" value={periodo} onChange={(e) => router.push(`${ruta}?mes=${e.target.value}`)}>
        {meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
      </select>
    </label>
  );
}
