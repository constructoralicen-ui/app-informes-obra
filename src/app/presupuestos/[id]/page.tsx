import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { puedeBackPresupuestos, requerirSector, requerirSesion } from "@/lib/auth";
import { puedeEditar } from "@/lib/permisos";
import { esCelular } from "@/lib/dispositivo";
import { cargarConsumos, cargarMadre, cargarPresupuesto } from "@/lib/presupuestos/datos";
import { nombrePresupuesto, obraDe } from "@/lib/presupuestos/calculo";
import { ajustesGuia, datosPedido } from "@/lib/presupuestos/datosPedido";
import { BotonDrive } from "@/components/drive/BotonDrive";
import { driveActivo } from "@/lib/drive/conexion";
import { EdicionBase } from "@/components/presupuestos/EditarBase";
import { EditorPresupuesto } from "@/components/presupuestos/EditorPresupuesto";
import { SugerirPrecios } from "@/components/presupuestos/SugerirPrecio";
import { BotonInicio } from "@/components/BotonInicio";
import { BotonConfirmar } from "@/components/presupuestos/BotonConfirmar";
import { duplicarPresupuesto, eliminarPresupuesto } from "../acciones";

export const maxDuration = 120; // guardar en Drive puede tardar

export default async function PresupuestoPage({ params }: PageProps<"/presupuestos/[id]">) {
  const { id } = await params;
  if (await esCelular()) redirect(`/presupuestos/${id}/ver`); // los presupuestos se arman solo en la web
  const { supabase, user } = await requerirSesion();
  const [{ perfil }, datos, rubros, consumos, { data: obras }, { data: puede }, , drive] = await Promise.all([
    requerirSector("presupuestos"),
    cargarPresupuesto(supabase, id),
    cargarMadre(supabase),
    cargarConsumos(supabase),
    supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre"),
    supabase.rpc("pres_puede_editar", { p: id }),
    ajustesGuia(supabase), // la usa datosPedido
    driveActivo("presupuesto"),
  ]);
  if (!datos) notFound();
  const { presupuesto: p, items } = datos;
  const pedido = await datosPedido(supabase, { obra: obraDe(p), informe_id: p.informe_id, autor: p.profiles?.nombre ?? null });
  const arma = puedeEditar(perfil, "presupuestos");
  const puedeBorrar = arma && (p.autor_id === user.id || perfil.rol === "admin");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <BotonInicio />
        <Link href="/presupuestos" className="text-slate-500 hover:text-slate-800">← Presupuestos</Link>
        <span className="text-slate-400">·</span>
        <span className="text-slate-500">Creado por {p.profiles?.nombre ?? p.profiles?.email ?? "—"}</span>
        {p.informe_id && <Link href={`/informes/${p.informe_id}?presupuesto=${id}#presupuestos`} className="text-celeste hover:underline">Ver el informe</Link>}
        <div className="ml-auto flex gap-2">
          <Link href={`/presupuestos/${id}/ver`} className="btn-secondary px-3 py-1.5 text-xs">👁 Ver</Link>
          {drive && <BotonDrive tipo="presupuesto" id={id} className="btn-secondary px-3 py-1.5 text-xs" />}
          {arma && (
            <form action={duplicarPresupuesto}>
              <input type="hidden" name="id" value={id} />
              <button className="btn-secondary px-3 py-1.5 text-xs">Duplicar</button>
            </form>
          )}
          {puedeBorrar && (
            <form action={eliminarPresupuesto}>
              <input type="hidden" name="id" value={id} />
              <BotonConfirmar mensaje="¿Eliminar este presupuesto? No se puede deshacer." className="btn-secondary px-3 py-1.5 text-xs text-red-600">Eliminar</BotonConfirmar>
            </form>
          )}
        </div>
      </div>
      <EdicionBase permitida={puedeBackPresupuestos(perfil)}>
      <SugerirPrecios sector="presupuesto" origen={[nombrePresupuesto(p), obraDe(p)].filter(Boolean).join(" · ")}>
      <EditorPresupuesto
        presupuesto={p}
        itemsIniciales={items}
        rubros={rubros}
        consumos={consumos}
        obras={obras ?? []}
        puedeEditar={!!puede && arma}
        esAdmin={perfil.rol === "admin"}
        pedido={pedido}
      />
      </SugerirPrecios>
      </EdicionBase>
    </div>
  );
}
