import Link from "next/link";
import { requerirAdmin } from "@/lib/auth";
import { guardarIndicacionesGenerales } from "@/app/acciones";

export default async function AdminIaPage() {
  const { supabase } = await requerirAdmin();
  const { data: ajuste } = await supabase.from("ajustes").select("valor").eq("clave", "indicaciones_ia").maybeSingle();

  return (
    <section className="space-y-3">
      <form action={guardarIndicacionesGenerales} className="card space-y-3">
        <p className="text-sm text-slate-600">
          Escribí con tus palabras cómo se habla en obra y cómo querés que se carguen las tareas. Se usa en todos los informes.
        </p>
        <textarea
          name="valor"
          defaultValue={ajuste?.valor ?? ""}
          className="input min-h-48 font-mono text-xs"
          placeholder={"Ejemplos:\n- \"Durlock\" o \"placa\" = rubro Construcción en seco\n- \"Metros\" de pared o piso = unidad m2; \"metros\" de zócalo o caño = ml\n- \"El Tano\" es el encargado Juan Pérez\n- Si se habla de pérdidas de agua, prioridad urgente"}
        />
        <button className="btn-primary">Guardar indicaciones</button>
      </form>
      <p className="text-sm text-slate-500">
        La guía de lenguaje de obra y el glosario se cargan en{" "}
        <Link href="/configuracion/importar/guia" className="text-celeste hover:underline">Configuración &gt; Importar guía de lenguaje de obra</Link>.
      </p>
    </section>
  );
}
