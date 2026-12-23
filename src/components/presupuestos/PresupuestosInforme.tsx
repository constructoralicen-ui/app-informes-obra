import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listadoMateriales, nombrePresupuesto, totales } from "@/lib/presupuestos/calculo";
import { puedeBackPresupuestos, sesionActual } from "@/lib/auth";
import { esCelular } from "@/lib/dispositivo";
import { cargarConsumos, itemDeFila, type FilaItem } from "@/lib/presupuestos/datos";
import { pesos } from "@/lib/presupuestos/formato";
import { datosPedido } from "@/lib/presupuestos/datosPedido";
import { enlacePedido, textoMateriales } from "@/lib/presupuestos/pedidoMateriales";
import { EdicionBase } from "./EditarBase";
import { ListaMateriales } from "./ListaMateriales";
import { PedirMateriales } from "./PedirMateriales";
import { SugerirPrecios } from "./SugerirPrecio";
import { VistaPresupuesto } from "./VistaPresupuesto";

interface Fila {
  id: string;
  titulo: string | null;
  tipo: "presupuesto" | "materiales";
  iva: number;
  updated_at: string;
  profiles: { nombre: string | null; email: string } | null;
  pres_items: FilaItem[];
}

/** Sección del informe: generar un presupuesto o un listado de materiales y ver los que ya se hicieron. */
export async function PresupuestosInforme({ supabase, informeId, obra, puedeEditar, abierto }: {
  supabase: SupabaseClient;
  informeId: string;
  obra: string;
  puedeEditar: boolean;
  /** Presupuesto que se muestra desplegado (el recién creado). */
  abierto?: string;
}) {
  const { data, error } = await supabase
    .from("pres_presupuestos")
    .select("id, titulo, tipo, iva, updated_at, profiles(nombre, email), pres_items(*)")
    .eq("informe_id", informeId)
    .order("created_at", { ascending: false })
    .returns<Fila[]>();
  const [celular, { perfil }] = await Promise.all([esCelular(), sesionActual()]);
  const lista = (data ?? []).map((p) => ({ ...p, items: p.pres_items.map(itemDeFila) }));
  if (!puedeEditar && !lista.length) return null;

  const tareas = [...new Set(lista.flatMap((p) => p.items.map((i) => i.tarea_id)).filter((x): x is string => !!x))];
  const [consumos, pedidos] = await Promise.all([
    tareas.length ? cargarConsumos(supabase, tareas) : [],
    Promise.all(lista.map((p) => datosPedido(supabase, { obra, informe_id: informeId, autor: p.profiles?.nombre ?? null }))),
  ]);

  return (
    <section id="presupuestos" className="card no-print scroll-mt-20 space-y-3">
      <h2 className="text-lg font-semibold">Presupuesto y materiales</h2>
      {error ? (
        <p className="text-sm text-amber-700">Falta ejecutar la migración 016 en Supabase para usar esta sección.</p>
      ) : (
        puedeEditar && (
          <div className="flex flex-wrap items-center gap-2">
            {!celular && <Link href={`/informes/${informeId}/presupuesto`} className="btn-primary">Generar presupuesto con materiales</Link>}
            <Link href={`/informes/${informeId}/presupuesto?tipo=materiales`} className="btn-secondary">Generar solo listado de materiales</Link>
            {celular && <p className="text-xs text-slate-500">Los presupuestos se arman desde la computadora.</p>}
          </div>
        )
      )}
      {lista.map((p, n) => {
        const materiales = listadoMateriales(p.items, consumos);
        const soloMateriales = p.tipo === "materiales";
        const exportar = (formato: string) => `/api/presupuestos/${p.id}/${formato}${soloMateriales ? "?solo=materiales" : ""}`;
        return (
          <details key={p.id} open={p.id === abierto} className="group rounded-xl border border-slate-200">
            <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
              <span className="text-celeste transition-transform group-open:rotate-90">▶</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{nombrePresupuesto(p)}</span>
                <span className="text-xs text-slate-500">
                  {soloMateriales ? "Listado de materiales" : "Presupuesto"} · {p.items.length} tareas · {materiales.length} materiales
                </span>
              </span>
              {!soloMateriales && <span className="font-semibold">{pesos(totales(p.items, "ambos", Number(p.iva)).total)} <span className="text-xs font-normal text-slate-500">con IVA</span></span>}
            </summary>
            <SugerirPrecios sector="presupuesto" origen={`${nombrePresupuesto(p)} (${obra})`}>
            <div className="space-y-4 border-t border-slate-200 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/presupuestos/${p.id}`} className="btn-secondary">{puedeEditar && !celular ? "✏️ Abrir y editar" : "Abrir"}</Link>
                <a href={exportar("pdf")} target="_blank" className="btn-secondary">⬇ PDF</a>
                <a href={exportar("excel")} className="btn-secondary">⬇ Excel</a>
                {materiales.length > 0 && <PedirMateriales enlace={enlacePedido(pedidos[n], p.titulo ?? "", p.items, consumos)} listado={textoMateriales(materiales)} aviso={pedidos[n].aviso} />}
              </div>
              {!soloMateriales && <VistaPresupuesto items={p.items} iva={Number(p.iva)} />}
              <div>
                {!soloMateriales && <h3 className="mb-1 font-semibold">Listado de materiales</h3>}
                <EdicionBase permitida={puedeBackPresupuestos(perfil)}><ListaMateriales lineas={materiales} /></EdicionBase>
              </div>
            </div>
            </SugerirPrecios>
          </details>
        );
      })}
    </section>
  );
}
