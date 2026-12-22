import Link from "next/link";
import { nombrePresupuesto } from "@/lib/presupuestos/calculo";
import { pesos } from "@/lib/presupuestos/formato";
import { fechaCorta } from "@/lib/titulos";

export interface PresupuestoDeObra {
  id: string;
  titulo: string | null;
  iva: number;
  updated_at: string;
  tipo?: "presupuesto" | "materiales";
  profiles: { nombre: string | null; email: string } | null;
  pres_items: { cantidad: number | null; precio_material: number; precio_mano_obra: number }[];
}

/** Presupuestos de una obra: son los mismos que se ven y editan en la sección Presupuestos. */
export function PresupuestosObra({ lista }: { lista: PresupuestoDeObra[] }) {
  if (!lista.length)
    return <div className="card text-slate-600">Todavía no hay presupuestos en esta obra. Se generan desde un informe de visita o desde Presupuestos.</div>;
  return (
    <div className="space-y-2">
      {lista.map((p) => {
        const neto = p.pres_items.reduce((a, i) => a + Number(i.cantidad ?? 0) * (Number(i.precio_material) + Number(i.precio_mano_obra)), 0);
        return (
          <Link key={p.id} href={`/presupuestos/${p.id}`} className="card flex flex-wrap items-center gap-x-4 gap-y-1 py-3 hover:border-celeste">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{nombrePresupuesto(p)}</span>
              <span className="text-xs text-slate-500">
                {p.tipo === "materiales" ? "Listado de materiales" : "Presupuesto"} · {p.pres_items.length} tareas · {p.profiles?.nombre ?? p.profiles?.email ?? "—"} · {fechaCorta(p.updated_at)}
              </span>
            </span>
            {p.tipo !== "materiales" && <span className="font-semibold">{pesos(neto * (1 + Number(p.iva)))} <span className="text-xs font-normal text-slate-500">con IVA</span></span>}
          </Link>
        );
      })}
    </div>
  );
}
