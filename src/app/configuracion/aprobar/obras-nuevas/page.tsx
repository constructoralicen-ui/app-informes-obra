import { requerirAdmin } from "@/lib/auth";
import { obrasAlDia } from "@/lib/obrasNuevas";
import { ObrasNuevas } from "@/components/admin/ObrasNuevas";

export default async function ObrasNuevasPage() {
  const { supabase } = await requerirAdmin();
  const { leido, obras, nuevas, ignoradas } = await obrasAlDia(supabase);
  return (
    <section className="space-y-4">
      <p className="text-sm text-slate-500">
        Obras que están en ClickUp y todavía no en la app. Revisá el nombre y sumalas con un toque; si es una lista que no corresponde a una obra, tocá «No es una obra».
      </p>
      {leido.error && <p className="card text-sm text-amber-800">No se pudo leer ClickUp, así que esto puede estar desactualizado. {leido.error}</p>}
      <ObrasNuevas nuevas={nuevas} ignoradas={ignoradas} opciones={leido.opciones} sinLista={obras.filter((o) => !o.lista)} />
    </section>
  );
}
