import { costoMateriales, type LineaMaterial } from "@/lib/presupuestos/calculo";
import { EditarBase } from "./EditarBase";
import { BotonSugerir } from "./SugerirPrecio";
import { pesos } from "@/lib/presupuestos/formato";

const cantidad = (n: number) => n.toLocaleString("es-AR", { maximumFractionDigits: 2 });

/** Listado de materiales de solo lectura, cómodo también en el celular. */
export function ListaMateriales({ lineas }: { lineas: LineaMaterial[] }) {
  if (!lineas.length)
    return <p className="text-sm text-slate-500">Ninguna tarea con cantidad tiene materiales cargados. Se cargan en el back, en &quot;Materiales por tarea&quot;.</p>;
  const costo = costoMateriales(lineas);
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs uppercase text-slate-500">
          <th className="py-1.5 pr-2">Material</th>
          <th className="px-2 py-1.5 text-right">A comprar</th>
          <th className="py-1.5 pl-2 text-right">Costo sin IVA</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        {lineas.map((l) => (
          <tr key={`${l.material}|${l.unidad}`}>
            <td className="py-1.5 pr-2">
              {l.material}
              {l.material_id && <BotonSugerir tipo="material" id={l.material_id} className="ml-2 text-xs text-celeste hover:underline">Sugerir precio</BotonSugerir>}
            </td>
            <td className="whitespace-nowrap px-2 py-1.5 text-right font-semibold">{cantidad(l.comprar)} {l.material_id ? <EditarBase tipo="material" id={l.material_id}>{l.unidad}</EditarBase> : l.unidad}</td>
            <td className="whitespace-nowrap py-1.5 pl-2 text-right text-slate-500">{l.subtotal == null ? "sin precio" : pesos(l.subtotal)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="border-t border-slate-300 font-semibold">
          <td className="py-2 pr-2" colSpan={2}>
            Costo estimado sin IVA
            {costo.sinPrecio > 0 && <span className="ml-2 text-xs font-normal text-amber-700">{costo.sinPrecio} sin precio</span>}
          </td>
          <td className="whitespace-nowrap py-2 pl-2 text-right text-celeste">{pesos(costo.total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
