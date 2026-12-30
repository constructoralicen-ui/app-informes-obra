import Link from "next/link";
import { redirect } from "next/navigation";
import { BotonInicio } from "@/components/BotonInicio";
import { EdicionBase } from "@/components/presupuestos/EditarBase";
import { ImportarPresupuesto } from "@/components/presupuestos/ImportarPresupuesto";
import { SugerirPrecios } from "@/components/presupuestos/SugerirPrecio";
import { puedeBackPresupuestos, requerirSector, requerirSesion } from "@/lib/auth";
import { esCelular } from "@/lib/dispositivo";
import { cargarConsumos, cargarMadre } from "@/lib/presupuestos/datos";

export const maxDuration = 300; // leer un PDF largo con la IA tarda

/** Importar un presupuesto hecho en Excel o PDF: se lee, se compara con la lista madre y se crea. */
export default async function ImportarPresupuestoPage() {
  if (await esCelular()) redirect("/presupuestos"); // los presupuestos se arman solo en la web
  const { supabase } = await requerirSesion();
  const [{ perfil }, rubros, consumos, { data: obras }] = await Promise.all([
    requerirSector("presupuestos", "edicion"),
    cargarMadre(supabase),
    cargarConsumos(supabase),
    supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre"),
  ]);
  return (
    <div className="relative left-1/2 w-[calc(100vw-2rem)] max-w-[80rem] -translate-x-1/2 space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <BotonInicio />
          <Link href="/presupuestos" className="text-sm text-slate-500 hover:text-slate-800">← Presupuestos</Link>
        </div>
        <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-celeste">Presupuestos</p>
        <h1 className="text-2xl font-bold">Importar un presupuesto</h1>
      </div>
      <EdicionBase permitida={puedeBackPresupuestos(perfil)}>
        <SugerirPrecios sector="presupuesto" origen="Presupuesto importado">
          <ImportarPresupuesto rubros={rubros} consumos={consumos} obras={obras ?? []} />
        </SugerirPrecios>
      </EdicionBase>
    </div>
  );
}
