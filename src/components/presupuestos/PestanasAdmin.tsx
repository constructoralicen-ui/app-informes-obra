"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PESTANAS = [
  { href: "/presupuestos/admin", texto: "Planilla madre" },
  { href: "/presupuestos/admin/materiales", texto: "Materiales por tarea" },
  { href: "/presupuestos/admin/preciario", texto: "Preciario de materiales" },
  { href: "/presupuestos/admin/tareas-nuevas", texto: "Tareas nuevas" },
  { href: "/presupuestos/admin/ajustes", texto: "Ajustes e indicadores" },
];

export function PestanasAdmin({ pendientes }: { pendientes: number }) {
  const ruta = usePathname();
  return (
    <nav className="no-print flex gap-1 overflow-x-auto border-b border-slate-200 text-sm">
      {PESTANAS.map((p) => {
        const activa = p.href === "/presupuestos/admin" ? ruta === p.href : ruta.startsWith(p.href);
        return (
          <Link
            key={p.href}
            href={p.href}
            className={`whitespace-nowrap border-b-2 px-3 py-2 ${
              activa ? "border-celeste font-semibold text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {p.texto}
            {p.href.endsWith("tareas-nuevas") && pendientes > 0 && (
              <span className="ml-2 rounded-full bg-coral px-2 py-0.5 text-xs font-bold text-white">{pendientes}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
