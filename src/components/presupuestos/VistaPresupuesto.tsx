import { agrupar, totales, totalItem, type Item } from "@/lib/presupuestos/calculo";
import { BotonSugerir } from "./SugerirPrecio";
import { pesos } from "@/lib/presupuestos/formato";

/** Presupuesto para leer: rubros plegables, tareas y costos, sin nada para editar. Cómodo en el celular. */
export function VistaPresupuesto({ items, iva }: { items: Item[]; iva: number }) {
  const { grupos } = agrupar(items, "ambos");
  const tot = totales(items, "ambos", iva);
  if (!items.length) return <p className="card text-sm text-slate-500">Este presupuesto todavía no tiene tareas.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500">Los importes de materiales y mano de obra están sin IVA. El IVA se suma al final.</p>
      {grupos.map((g) => (
        <details key={g.clave} open className="group/rubro card overflow-hidden p-0">
          <summary className="flex cursor-pointer list-none items-center gap-3 bg-slate-100 px-4 py-3 [&::-webkit-details-marker]:hidden">
            <span className="text-xs transition-transform group-open/rubro:rotate-90">▶</span>
            <span className="min-w-0 flex-1 font-semibold">
              <span className="mr-2 text-celeste">{g.codigo}</span>
              {g.nombre}
            </span>
            <span className="shrink-0 font-semibold">{pesos(g.subtotal)}</span>
          </summary>
          <ul className="divide-y divide-slate-200">
            {g.items.map((it) => (
              <li key={it.key} className="flex items-start gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words">{it.nombre}</p>
                  <p className="text-sm text-slate-500">
                    {it.cantidad == null ? "Sin cantidad" : `${it.cantidad.toLocaleString("es-AR", { maximumFractionDigits: 3 })} ${it.unidad}`}
                    {it.ubicacion && ` · ${it.ubicacion}`}
                  </p>
                  {it.tarea_id && !it.tarea_nueva_id && <BotonSugerir tipo="tarea" id={it.tarea_id} className="text-xs text-celeste hover:underline">Sugerir precio</BotonSugerir>}
                </div>
                <span className="shrink-0 font-medium">{it.cantidad == null ? "—" : pesos(totalItem(it, "ambos"))}</span>
              </li>
            ))}
          </ul>
        </details>
      ))}
      <div className="card space-y-1">
        <p className="flex justify-between"><span>Subtotal sin IVA</span><span>{pesos(tot.neto)}</span></p>
        <p className="flex justify-between text-slate-500">
          <span>IVA {(iva * 100).toLocaleString("es-AR", { maximumFractionDigits: 2 })} %</span>
          <span>{pesos(tot.iva)}</span>
        </p>
        <p className="flex justify-between border-t border-slate-200 pt-2 text-xl font-bold text-celeste"><span>Total con IVA</span><span>{pesos(tot.total)}</span></p>
      </div>
    </div>
  );
}
