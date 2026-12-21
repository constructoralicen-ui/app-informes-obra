import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import { esCelular } from "@/lib/dispositivo";
import { nombrePresupuesto, obraDe } from "@/lib/presupuestos/calculo";
import { cargarPresupuesto } from "@/lib/presupuestos/datos";
import { CompartirPdf } from "@/components/CompartirPdf";
import { VistaPresupuesto } from "@/components/presupuestos/VistaPresupuesto";

/** Presupuesto en modo lectura. Desde el celular es la única forma de abrirlo. */
export default async function VerPresupuestoPage({ params }: PageProps<"/presupuestos/[id]/ver">) {
  const { id } = await params;
  const { supabase } = await requerirUsuario();
  const [datos, { data: puede }, celular] = await Promise.all([
    cargarPresupuesto(supabase, id),
    supabase.rpc("pres_puede_editar", { p: id }),
    esCelular(),
  ]);
  if (!datos) notFound();
  const { presupuesto: p, items } = datos;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <Link href="/presupuestos" className="text-sm text-slate-500 hover:text-slate-800">← Presupuestos</Link>
        <h1 className="break-words text-2xl font-bold">{nombrePresupuesto(p)}</h1>
        <p className="text-slate-500">
          {obraDe(p) ?? "Sin obra"} ·{" "}
          {new Date(p.updated_at).toLocaleDateString("es-AR", { dateStyle: "medium", timeZone: "America/Argentina/Buenos_Aires" })}
        </p>
      </div>
      <div className="no-print flex flex-wrap gap-2">
        {puede && !celular && <Link href={`/presupuestos/${id}`} className="btn-primary">✏️ Editar</Link>}
        <CompartirPdf url={`/api/presupuestos/${id}/pdf`} />
      </div>
      <VistaPresupuesto items={items} iva={p.iva} />
    </div>
  );
}
