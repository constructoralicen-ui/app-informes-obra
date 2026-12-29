import Link from "next/link";
import { notFound } from "next/navigation";
import { puedeBackPresupuestos, requerirSector, requerirSesion } from "@/lib/auth";
import { puedeEditar } from "@/lib/permisos";
import { esCelular } from "@/lib/dispositivo";
import { listadoMateriales, nombrePresupuesto, obraDe } from "@/lib/presupuestos/calculo";
import { cargarConsumos, cargarPresupuesto } from "@/lib/presupuestos/datos";
import { datosPedido } from "@/lib/presupuestos/datosPedido";
import { enlacePedido, textoMateriales } from "@/lib/presupuestos/pedidoMateriales";
import { BotonDrive } from "@/components/drive/BotonDrive";
import { BotonInicio } from "@/components/BotonInicio";
import { driveActivo } from "@/lib/drive/conexion";
import { CompartirPdf } from "@/components/CompartirPdf";
import { EdicionBase } from "@/components/presupuestos/EditarBase";
import { ListaMateriales } from "@/components/presupuestos/ListaMateriales";
import { PedirMateriales } from "@/components/presupuestos/PedirMateriales";
import { SugerirPrecios } from "@/components/presupuestos/SugerirPrecio";
import { VistaPresupuesto } from "@/components/presupuestos/VistaPresupuesto";

export const maxDuration = 120; // guardar en Drive puede tardar

/** Presupuesto en modo lectura. Desde el celular es la única forma de abrirlo. */
export default async function VerPresupuestoPage({ params }: PageProps<"/presupuestos/[id]/ver">) {
  const { id } = await params;
  const { supabase } = await requerirSesion();
  const [{ perfil }, datos, { data: puede }, celular, drive] = await Promise.all([
    requerirSector("presupuestos"),
    cargarPresupuesto(supabase, id),
    supabase.rpc("pres_puede_editar", { p: id }),
    esCelular(),
    driveActivo("presupuesto"),
  ]);
  if (!datos) notFound();
  const { presupuesto: p, items } = datos;
  const soloMateriales = p.tipo === "materiales";
  const [consumos, pedido] = soloMateriales
    ? await Promise.all([
        cargarConsumos(supabase, [...new Set(items.map((i) => i.tarea_id).filter((x): x is string => !!x))]),
        datosPedido(supabase, { obra: obraDe(p), informe_id: p.informe_id, autor: p.profiles?.nombre ?? null }),
      ])
    : [[], null];
  const materiales = listadoMateriales(items, consumos);
  const consulta = soloMateriales ? "?solo=materiales" : "";

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <BotonInicio />
          <Link href="/presupuestos" className="text-sm text-slate-500 hover:text-slate-800">← Presupuestos</Link>
        </div>
        <h1 className="mt-3 break-words text-2xl font-bold">{nombrePresupuesto(p)}</h1>
        <p className="text-slate-500">
          {obraDe(p) ?? "Sin obra"} ·{" "}
          {new Date(p.updated_at).toLocaleDateString("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" })}
        </p>
      </div>
      <div className="no-print flex flex-wrap gap-2">
        {puede && !celular && puedeEditar(perfil, "presupuestos") && <Link href={`/presupuestos/${id}`} className="btn-primary">✏️ Editar</Link>}
        <CompartirPdf url={`/api/presupuestos/${id}/pdf${consulta}`} />
        <a href={`/api/presupuestos/${id}/excel${consulta}`} download className="btn-secondary">⬇ Descargar Excel</a>
        {drive && <BotonDrive tipo="presupuesto" id={id} />}
        {pedido && materiales.length > 0 && (
          <PedirMateriales enlace={enlacePedido(pedido, p.titulo ?? "", items, consumos)} listado={textoMateriales(materiales)} aviso={pedido.aviso} />
        )}
      </div>
      <SugerirPrecios sector="presupuesto" origen={[nombrePresupuesto(p), obraDe(p)].filter(Boolean).join(" · ")}>
      {soloMateriales ? (
        <EdicionBase permitida={puedeBackPresupuestos(perfil)}><div className="card"><ListaMateriales lineas={materiales} /></div></EdicionBase>
      ) : (
        <VistaPresupuesto items={items} iva={p.iva} />
      )}
      </SugerirPrecios>
    </div>
  );
}
