import { requerirUsuario } from "@/lib/auth";
import { CapturaRapida } from "@/components/CapturaRapida";
import { InstalarApp } from "@/components/InstalarApp";

export const metadata = { title: "Carga rápida · Informes de obra" };

export default async function Captura() {
  const { supabase } = await requerirUsuario();
  const { data: obras } = await supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre");

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <InstalarApp />
      <div>
        <h1 className="text-2xl font-bold">Carga rápida</h1>
        <p className="text-slate-500">Sacá una foto y grabá un audio explicándola. Repetí las veces que quieras.</p>
      </div>
      <CapturaRapida obras={obras ?? []} />
    </div>
  );
}
