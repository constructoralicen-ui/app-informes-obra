import { requerirUsuario } from "@/lib/auth";
import { CapturaRapida } from "@/components/CapturaRapida";
import { tipoDe } from "@/lib/tipoInforme";

export const metadata = { title: "Carga rápida · Licen" };

export default async function Captura({ searchParams }: PageProps<"/captura">) {
  const tipo = tipoDe((await searchParams).tipo);
  const { supabase } = await requerirUsuario();
  const { data: obras } = await supabase.from("obras").select("id, nombre").eq("activa", true).order("nombre");

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Carga rápida</h1>
        <p className="text-slate-500">Sacá una foto y grabá un audio explicándola. Repetí con todas las fotos que quieras. Cada foto se vuelve un informe. Los informes de visita se mandan solos a ClickUp; los partes semanales quedan en la app para el PDF.</p>
      </div>
      <CapturaRapida key={tipo} obras={obras ?? []} tipoInicial={tipo} />
    </div>
  );
}
