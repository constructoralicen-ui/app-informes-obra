import Link from "next/link";
import { BotonDrive } from "@/components/drive/BotonDrive";
import { generalesDe, totalesDe, type Proveedor, type TareaComparada } from "@/lib/comparativas/calculo";
import { pesos } from "@/lib/presupuestos/formato";

export interface FilaComparativa {
  id: string;
  autor_id: string | null;
  obra_id: string | null;
  nombre: string;
  fecha: string;
  proveedores: Proveedor[];
  ganador_id: string | null;
  estado: "borrador" | "finalizada";
  clickup_task_id: string | null;
  obras: { nombre: string } | null;
  profiles: { nombre: string | null; email: string } | null;
  comp_tareas: Pick<TareaComparada, "id" | "nombre" | "rubro" | "cantidad" | "precios">[];
}

export const COLUMNAS_LISTA =
  "id, autor_id, obra_id, nombre, fecha, proveedores, ganador_id, estado, clickup_task_id, obras(nombre), profiles(nombre, email), comp_tareas(id, nombre, rubro, cantidad, precios)";

const VARIOS = "Varios rubros";
const SIN_RUBRO = "Sin rubro";

/** Rubro -> comparativas, en orden alfabético; al final las que tienen varios rubros o ninguno. */
function porRubro(lista: FilaComparativa[]) {
  const grupos = new Map<string, FilaComparativa[]>();
  for (const c of lista) {
    const rubros = generalesDe(c.comp_tareas as TareaComparada[], "rubro");
    const clave = rubros.length > 1 ? VARIOS : rubros[0]?.trim() || SIN_RUBRO;
    grupos.set(clave, [...(grupos.get(clave) ?? []), c]);
  }
  const puesto = (r: string) => (r === SIN_RUBRO ? 2 : r === VARIOS ? 1 : 0);
  return [...grupos.entries()].sort(([a], [b]) => puesto(a) - puesto(b) || a.localeCompare(b, "es", { numeric: true }));
}

/** Comparativas de una obra, agrupadas por rubro. */
export function ComparativasPorRubro({ lista, editable, drive }: { lista: FilaComparativa[]; editable: (c: FilaComparativa) => boolean; drive?: boolean }) {
  return (
    <div className="space-y-2">
      {porRubro(lista).map(([rubro, comparativas]) => (
        <details key={rubro} open className="group/rubro space-y-2">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 [&::-webkit-details-marker]:hidden">
            <span className="text-xs text-slate-500 transition-transform group-open/rubro:rotate-90">▶</span>
            <span className="min-w-0 flex-1 break-words font-semibold">{rubro}</span>
            <span className="shrink-0 text-xs text-slate-500">{comparativas.length} {comparativas.length === 1 ? "comparativa" : "comparativas"}</span>
          </summary>
          <div className="ml-2 sm:ml-4"><ListaComparativas lista={comparativas} editable={editable} drive={drive} /></div>
        </details>
      ))}
    </div>
  );
}

/** Comparativas guardadas. Abren para editar, o en modo lectura si el usuario no las edita. */
function ListaComparativas({ lista, editable, drive = false }: { lista: FilaComparativa[]; editable: (c: FilaComparativa) => boolean; drive?: boolean }) {
  return (
    <div className="space-y-2">
      {lista.map((c) => {
        const ganador = c.proveedores.find((p) => p.id === c.ganador_id);
        const n = c.proveedores.filter((p) => !p.licen && (p.nombre.trim() || c.comp_tareas.some((t) => t.precios[p.id]))).length;
        return (
          <div key={c.id} className="card relative flex flex-wrap items-center gap-x-4 gap-y-1 py-3 hover:border-celeste">
            <Link href={`/comparativas/${c.id}${editable(c) ? "" : "/ver"}`} className="min-w-0 flex-1 basis-60 after:absolute after:inset-0 after:rounded-2xl">
              <span className="block break-words font-semibold">
                {c.nombre}
                <span className={`ml-2 whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${c.estado === "finalizada" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                  {c.estado === "finalizada" ? "Finalizada" : "En curso"}
                </span>
              </span>
              <span className="text-xs text-slate-500">
                {c.comp_tareas.length} {c.comp_tareas.length === 1 ? "tarea" : "tareas"} · {n} {n === 1 ? "proveedor" : "proveedores"} · {c.profiles?.nombre ?? c.profiles?.email ?? "—"} · {c.fecha.split("-").reverse().join("/")}
                {c.clickup_task_id && <span className="text-emerald-700"> · ✓ en ClickUp</span>}
              </span>
            </Link>
            {ganador && (
              <span className="text-right text-sm">
                <span className="block text-emerald-700">🏆 {ganador.nombre || "Sin nombre"}</span>
                <span className="font-semibold">{pesos(totalesDe(c.comp_tareas as TareaComparada[], ganador).total)} <span className="text-xs font-normal text-slate-500">con IVA</span></span>
              </span>
            )}
            {drive && <span className="relative z-10"><BotonDrive tipo="comparativa" id={c.id} className="btn-secondary px-3 py-1.5 text-xs" /></span>}
          </div>
        );
      })}
    </div>
  );
}
