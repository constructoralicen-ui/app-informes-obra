import { requerirAdmin } from "@/lib/auth";
import { BarrasConsumo } from "@/components/BarrasConsumo";

export default async function AdminConsumoPage() {
  const { supabase } = await requerirAdmin();
  return (
    <BarrasConsumo supabase={supabase} />
  );
}
