import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirSector, requerirSesion } from "@/lib/auth";
import { puedeEditar } from "@/lib/permisos";
import { esCelular } from "@/lib/dispositivo";
import { BotonInicio } from "@/components/BotonInicio";
import { driveActivo } from "@/lib/drive/conexion";
import { cargarComparativa } from "@/lib/comparativas/datos";
import { AccionesArchivo } from "@/components/comparativas/AccionesArchivo";
import { VistaComparativa } from "@/components/comparativas/VistaComparativa";

export const maxDuration = 120; // guardar en Drive puede tardar

/** Comparativa en modo lectura. Desde el celular es la única forma de abrirla. */
export default async function VerComparativaPage({ params }: PageProps<"/comparativas/[id]/ver">) {
  const { id } = await params;
  const { supabase } = await requerirSesion();
  const [{ perfil }, datos, { data: puede }, celular, drive] = await Promise.all([
    requerirSector("presupuestos"),
    cargarComparativa(supabase, id),
    supabase.rpc("comp_puede_editar", { c: id }),
    esCelular(),
    driveActivo("comparativa"),
  ]);
  if (!datos) notFound();
  const { comparativa: c, tareas } = datos;

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <BotonInicio />
          <Link href={c.obra_id ? `/obras/${c.obra_id}?ver=comparativas` : "/comparativas"} className="text-sm text-slate-500 hover:text-slate-800">← {c.obras?.nombre ?? "Comparativas"}</Link>
        </div>
        <h1 className="mt-3 break-words text-2xl font-bold">{c.nombre}</h1>
        <p className="text-slate-500">{c.obras?.nombre ?? "Sin obra"} · {c.fecha.split("-").reverse().join("/")} · {c.estado === "finalizada" ? "Finalizada" : "En curso"}</p>
      </div>
      <div className="no-print flex flex-wrap items-center gap-2">
        {puede && !celular && puedeEditar(perfil, "presupuestos") && <Link href={`/comparativas/${id}`} className="btn-primary">{c.estado === "finalizada" ? "Abrir" : "✏️ Editar"}</Link>}
        <AccionesArchivo id={id} drive={drive} />
        {c.clickup_url && <a href={c.clickup_url} target="_blank" rel="noreferrer" className="text-sm text-celeste hover:underline">Ver en ClickUp ↗</a>}
      </div>
      <VistaComparativa comparativa={c} tareas={tareas} />
    </div>
  );
}
