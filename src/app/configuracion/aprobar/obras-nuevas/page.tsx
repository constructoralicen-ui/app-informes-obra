import { requerirAdmin } from "@/lib/auth";
import { obrasAlDia } from "@/lib/obrasNuevas";
import { ObrasNuevas } from "@/components/admin/ObrasNuevas";

export default async function ObrasNuevasPage() {
  const { supabase } = await requerirAdmin();
  const { leido, obras, porConfirmar, nuevas, ignoradas } = await obrasAlDia(supabase);
  return (
    <section className="space-y-4">
      <p className="text-sm text-slate-500">
        Cuando en ClickUp aparece una lista de obra o una opción nueva en el desplegable Obra, acá se sugiere cómo sumarla o vincularla. Si no corresponde a una obra, tocá «No es una obra».
      </p>
      {leido.error && <p className="card text-sm text-amber-800">No se pudo leer ClickUp, así que esto puede estar desactualizado. {leido.error}</p>}
      <ObrasNuevas porConfirmar={porConfirmar} nuevas={nuevas} ignoradas={ignoradas} opciones={leido.opciones} sinLista={obras.filter((o) => !o.lista)} />
    </section>
  );
}
