import { requerirAdmin } from "@/lib/auth";
import { BarrasConsumo } from "@/components/BarrasConsumo";

export default async function AdminConsumoPage() {
  const { supabase } = await requerirAdmin();
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Consumo y espacio</h2>
      <BarrasConsumo supabase={supabase} />
    </section>
  );
}
