import Link from "next/link";
import { notFound } from "next/navigation";
import { requerirUsuario } from "@/lib/auth";
import { CargaInforme } from "@/components/CargaInforme";

export default async function NuevoInforme({ params }: PageProps<"/obras/[id]/nuevo">) {
  const { id } = await params;
  const { supabase } = await requerirUsuario();
  const { data: obra } = await supabase.from("obras").select("id, nombre").eq("id", id).single();
  if (!obra) notFound();
  return (
    <div className="space-y-4">
      <div>
        <Link href={`/obras/${id}`} className="text-sm text-slate-500 hover:underline">← {obra.nombre}</Link>
        <h1 className="text-2xl font-bold">Nuevo informe</h1>
        <p className="text-slate-500">Grabá o subí audios y sacá fotos. La IA arma el informe y las tareas.</p>
      </div>
      <CargaInforme obraId={obra.id} />
    </div>
  );
}
