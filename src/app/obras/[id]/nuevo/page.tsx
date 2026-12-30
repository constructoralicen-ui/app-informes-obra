import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { puedeEditarInforme, requerirSesion, requerirUsuario } from "@/lib/auth";
import { CargaInforme } from "@/components/CargaInforme";
import { TIPOS, tipoDe } from "@/lib/tipoInforme";

export const maxDuration = 120; // transcribir una duda grabada puede tardar

export default async function NuevoInforme({ params, searchParams }: PageProps<"/obras/[id]/nuevo">) {
  const { id } = await params;
  const tipo = tipoDe((await searchParams).tipo);
  const t = TIPOS[tipo];
  const { supabase } = await requerirSesion();
  const [, { data: obra }, puede] = await Promise.all([
    requerirUsuario(),
    supabase.from("obras").select("id, nombre").eq("id", id).single(),
    puedeEditarInforme({ obra_id: id, tipo }),
  ]);
  if (!obra) notFound();
  if (!puede) redirect(`/obras/${id}`);
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <Link href={`/obras/${id}`} className="text-sm text-slate-500 hover:underline">← {obra.nombre}</Link>
        <h1 className="text-2xl font-bold">
          Nuevo <span className={`rounded-lg px-2 ${t.chip}`}>{t.nombre.toLowerCase()}</span>
        </h1>
        <p className="text-slate-500">
          {tipo === "semanal"
            ? "Sacá fotos de los trabajos hechos en la semana y contá en cada una qué se hizo (texto o audio). Podés sumar varias fotos a la misma nota. La IA arma el parte semanal en PDF."
            : "Sacá fotos y en cada una contá qué hay que hacer (texto o audio). Podés sumar varias fotos a la misma nota. La IA arma el informe y las tareas para ClickUp."}
        </p>
      </div>
      <CargaInforme obraId={obra.id} tipo={tipo} />
    </div>
  );
}
