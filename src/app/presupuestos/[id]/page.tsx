import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import { cargarConsumos, cargarMadre, cargarPresupuesto } from "@/lib/presupuestos/datos";
import { obraDe } from "@/lib/presupuestos/calculo";
import { datosPedido } from "@/lib/presupuestos/datosPedido";
import { EditorPresupuesto } from "@/components/presupuestos/EditorPresupuesto";
import { BotonConfirmar } from "@/components/presupuestos/BotonConfirmar";
import { duplicarPresupuesto, eliminarPresupuesto } from "../acciones";

export default async function PresupuestoPage({ params }: PageProps<"/presupuestos/[id]">) {
  const { id } = await params;
  const { supabase, user, perfil } = await requerirUsuario();
  const datos = await cargarPresupuesto(supabase, id);
  if (!datos) notFound();
  const { presupuesto: p, items } = datos;

  const [rubros, consumos, { data: obras }, { data: otros }, { data: puede }, pedido] = await Promise.all([
    cargarMadre(supabase),
    cargarConsumos(supabase),
    supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.from("pres_presupuestos").select("obra_nombre").not("obra_nombre", "is", null),
    supabase.rpc("pres_puede_editar", { p: id }),
    datosPedido(supabase, { obra: obraDe(p), informe_id: p.informe_id, autor: p.profiles?.nombre ?? null }),
  ]);
  const obrasNuevas = [...new Set((otros ?? []).map((o) => o.obra_nombre as string))].sort();
  const puedeBorrar = p.autor_id === user.id || perfil.rol === "admin";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Link href="/presupuestos" className="text-slate-500 hover:text-slate-800">← Presupuestos</Link>
        <span className="text-slate-400">·</span>
        <span className="text-slate-500">Creado por {p.profiles?.nombre ?? p.profiles?.email ?? "—"}</span>
        {p.informe_id && <Link href={`/informes/${p.informe_id}?presupuesto=${id}#presupuestos`} className="text-celeste hover:underline">Ver el informe</Link>}
        <div className="ml-auto flex gap-2">
          <form action={duplicarPresupuesto}>
            <input type="hidden" name="id" value={id} />
            <button className="btn-secondary px-3 py-1.5 text-xs">Duplicar</button>
          </form>
          {puedeBorrar && (
            <form action={eliminarPresupuesto}>
              <input type="hidden" name="id" value={id} />
              <BotonConfirmar mensaje="¿Eliminar este presupuesto? No se puede deshacer." className="btn-secondary px-3 py-1.5 text-xs text-red-600">Eliminar</BotonConfirmar>
            </form>
          )}
        </div>
      </div>
      <EditorPresupuesto
        presupuesto={p}
        itemsIniciales={items}
        rubros={rubros}
        consumos={consumos}
        obras={obras ?? []}
        obrasNuevas={obrasNuevas}
        puedeEditar={!!puede}
        pedido={pedido}
      />
    </div>
  );
}
